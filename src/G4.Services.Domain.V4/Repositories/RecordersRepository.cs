using G4.Services.Domain.V4.Recordings;
using G4.Settings;

using Microsoft.Extensions.Configuration;

using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Repositories
{
    /// <summary>
    /// Keeps the Hub's recorder registry and serves the recorder leg: one MCP endpoint per registered recorder.
    /// </summary>
    /// <remarks>
    /// <para>
    /// The registry starts from the <c>G4:Recorders</c> configuration section and changes through registration at
    /// runtime; it lives in memory, so runtime entries last until the Hub restarts. It is the allow-list of the
    /// leg: nothing is forwarded to an address that is not registered.
    /// </para>
    /// <para>
    /// Requests are forwarded to the recorder's own MCP endpoint unchanged, so the Hub holds no copy of the
    /// recorder's tools and cannot drift from the recorder's version. The three recording tools are the exception
    /// for a family the Hub can build a flow for, which is every family the leg routes to today: they run through
    /// the Hub's shared recording sessions, so stop returns a finished flow and the session is visible to the REST
    /// and MCP recording routes as well.
    /// </para>
    /// </remarks>
    /// <param name="clientFactory">Creates the HTTP client used to forward requests to recorders.</param>
    /// <param name="recordings">The shared recording session owner; recordings started here appear there.</param>
    /// <param name="configuration">The application configuration the initial registry is read from.</param>
    public sealed class RecordersRepository(
        IHttpClientFactory clientFactory,
        IRecordingsRepository recordings,
        IConfiguration configuration) : IRecordersRepository
    {
        #region *** Constants    ***

        // Names the configuration section that lists the recorders registered at startup.
        private const string ConfigurationSection = "G4:Recorders";

        // Marks a JSON-RPC failure that is the server's, not the caller's: the recorder did not answer.
        private const int ServerErrorCode = -32000;

        // Bounds one forwarded request; a screenshot of several monitors is large, so the bound is generous.
        private const int ForwardTimeoutSeconds = 60;

        // Names the tool that reads a recording's status, as both the recorders and the Hub publish it.
        private const string GetRecordingStatusTool = "g4.GetRecordingStatus";

        // Names the tool that starts a recording, as both the recorders and the Hub publish it.
        private const string StartRecordingTool = "g4.StartRecording";

        // Names the tool that stops a recording, as both the recorders and the Hub publish it.
        private const string StopRecordingTool = "g4.StopRecording";

        // Lists the recording tools, which the Hub runs itself for a family it can build a flow for.
        private static readonly HashSet<string> RecordingTools = new(StringComparer.Ordinal)
        {
            GetRecordingStatusTool,
            StartRecordingTool,
            StopRecordingTool
        };

        // Maps each family to the driver that replays its flows. The driver is the default of a start call that
        // names none, and the only driver such a recorder records for.
        private static readonly Dictionary<string, string> Drivers = new(comparer: StringComparer.Ordinal)
        {
            [RecorderKinds.Android] = "AndroidDriver",
            [RecorderKinds.Chromium] = "ChromeDriver",
            [RecorderKinds.Sap] = "SapDriver",
            [RecorderKinds.Swing] = "SwingDriver",
            [RecorderKinds.Uia] = "UiaDriver"
        };

        // Lists the families the leg routes to; a recorder of another family cannot be registered.
        private static readonly HashSet<string> Kinds = new(StringComparer.Ordinal)
        {
            RecorderKinds.Android,
            RecorderKinds.Chromium,
            RecorderKinds.Sap,
            RecorderKinds.Swing,
            RecorderKinds.Uia
        };

        // Accepts the names that are safe as one route segment.
        private static readonly Regex NamePattern = new(pattern: "^[A-Za-z0-9_-]{1,64}$", RegexOptions.Compiled);

        #endregion

        #region *** Fields       ***

        // Creates the client for forwarded requests; the factory owns handler pooling and lifetime.
        private readonly IHttpClientFactory _clientFactory = clientFactory;

        // Runs the recordings the leg starts, so they share one session table with the other recording routes.
        private readonly IRecordingsRepository _recordings = recordings;

        // Holds the registry by name, without regard to case; seeded once from configuration.
        private readonly Dictionary<string, RecorderEndpointModel> _recorders = NewRegistry(configuration);

        // Guards the registry against concurrent registration and lookup.
        private readonly object _syncRoot = new();

        #endregion

        #region *** Methods      ***

        /// <inheritdoc />
        public IReadOnlyList<RecorderEndpointModel> GetRecorders()
        {
            // Copy under the lock so a caller never observes a registration in progress or mutates an entry.
            lock (_syncRoot)
            {
                return _recorders.Values
                    .OrderBy(keySelector: recorder => recorder.Name, comparer: StringComparer.OrdinalIgnoreCase)
                    .Select(selector: Copy)
                    .ToArray();
            }
        }

        /// <inheritdoc />
        public async Task<JsonNode> InvokeAsync(RecorderEndpointModel recorder, JsonObject request, CancellationToken cancellationToken)
        {
            // Require both inputs before reading the method that decides the route.
            ArgumentNullException.ThrowIfNull(argument: recorder);
            ArgumentNullException.ThrowIfNull(argument: request);

            // A notification carries no id and expects no response; the recorder keeps no session to notify.
            var method = AutomationBuilder.ResolveText(value: request["method"]);
            var isNotification = method.StartsWith(value: "notifications/", comparisonType: StringComparison.Ordinal);
            if (isNotification)
            {
                return null;
            }

            // Run a recording tool through the Hub's own sessions when the Hub can build this family's flow.
            var toolName = AutomationBuilder.ResolveText(value: request["params"]?["name"]);
            var isHubRecording = method == "tools/call"
                && RecordingTools.Contains(item: toolName)
                && TestFlowSupport(recorder);
            if (isHubRecording)
            {
                var arguments = request["params"]?["arguments"] as JsonObject;
                var result = await InvokeRecordingToolAsync(instance: this, recorder, toolName, arguments, cancellationToken)
                    .ConfigureAwait(false);

                return NewResponse(id: request["id"], result);
            }

            // Forward everything else unchanged; the recorder owns its tools, their schemas, and their results.
            var response = await SendAsync(instance: this, recorder, request, cancellationToken).ConfigureAwait(false);

            // Publish the Hub's recording tools in the listing, so the client reads the contract it will get.
            var isListing = method == "tools/list" && TestFlowSupport(recorder);
            if (isListing)
            {
                SetRecordingTools(response);
            }

            return response;
        }

        /// <inheritdoc />
        public bool RemoveRecorder(string name)
        {
            // A blank name names nothing; answer as for any name that is not registered.
            if (string.IsNullOrWhiteSpace(name))
            {
                return false;
            }

            lock (_syncRoot)
            {
                return _recorders.Remove(key: name);
            }
        }

        /// <inheritdoc />
        public RecorderEndpointModel SetRecorder(RecorderEndpointModel recorder)
        {
            // Validate and normalize before touching the registry, so a rejected entry changes nothing.
            var entry = NewEntry(recorder);

            lock (_syncRoot)
            {
                _recorders[entry.Name] = entry;
            }

            return Copy(recorder: entry);
        }

        /// <inheritdoc />
        public bool TryGetRecorder(string name, out RecorderEndpointModel recorder)
        {
            // Report a blank name as not registered without consulting the registry.
            recorder = null;
            if (string.IsNullOrWhiteSpace(name))
            {
                return false;
            }

            // Hand out a copy, so the caller holds a stable entry even when it is replaced concurrently.
            lock (_syncRoot)
            {
                var isRegistered = _recorders.TryGetValue(key: name, value: out var entry);
                recorder = isRegistered
                    ? Copy(recorder: entry)
                    : null;

                return isRegistered;
            }
        }

        // Copies an entry so registry state never leaves the lock by reference.
        private static RecorderEndpointModel Copy(RecorderEndpointModel recorder)
        {
            return new RecorderEndpointModel
            {
                BaseUrl = recorder.BaseUrl,
                Kind = recorder.Kind,
                Name = recorder.Name
            };
        }

        // Runs one recording tool through the Hub's shared recording sessions and encodes the outcome as an MCP
        // tool result. Expected failures (bad settings, a busy recorder, an unknown session, a recorder that did
        // not start) become tool errors with the domain message, so the caller can correct the call.
        private static async Task<JsonObject> InvokeRecordingToolAsync(
            RecordersRepository instance,
            RecorderEndpointModel recorder,
            string toolName,
            JsonObject arguments,
            CancellationToken cancellationToken)
        {
            try
            {
                // Start a session on the routed recorder; the client never supplies the recorder address.
                if (toolName == StartRecordingTool)
                {
                    var settings = NewRecordingSettings(recorder, settings: arguments?["settings"]);
                    var status = await instance._recordings.StartAsync(settings, cancellationToken).ConfigureAwait(false);

                    return NewToolResult(value: status);
                }

                // Status and stop address one session; an identifier that is not a GUID names no session.
                var idText = AutomationBuilder.ResolveText(value: arguments?["id"]);
                if (!Guid.TryParse(input: idText, result: out var id))
                {
                    return NewToolError(message: $"Recording '{idText}' was not found.");
                }

                // Stop returns the finished flow, or null for an empty recording; status returns diagnostics.
                object value = toolName == StopRecordingTool
                    ? await instance._recordings.StopAsync(id).ConfigureAwait(false)
                    : instance._recordings.GetStatus(id);

                return NewToolResult(value);
            }
            catch (Exception exception) when (exception is ArgumentException or JsonException or KeyNotFoundException
                or InvalidOperationException or HttpRequestException)
            {
                // Report the domain failure as tool content rather than as a JSON-RPC protocol error.
                return NewToolError(message: exception.Message);
            }
        }

        // Validates one registration and returns its canonical entry. Throws ArgumentException against the
        // recorder parameter for a missing or invalid name, family, or address; mutates nothing.
        private static RecorderEndpointModel NewEntry(RecorderEndpointModel recorder)
        {
            // Require the envelope before reading its members.
            ArgumentNullException.ThrowIfNull(argument: recorder);

            // Accept only a name that is safe as one route segment.
            var name = recorder.Name?.Trim() ?? "";
            if (!NamePattern.IsMatch(input: name))
            {
                var message = "Recorder name must be 1 to 64 letters, digits, dashes, or underscores.";
                throw new ArgumentException(message, paramName: nameof(recorder));
            }

            // Accept only a family whose routes the leg knows.
            var kind = recorder.Kind?.Trim().ToLowerInvariant() ?? "";
            if (!Kinds.Contains(item: kind))
            {
                var message = $"Recorder kind must be one of: {string.Join(separator: ", ", values: Kinds.Order())}.";
                throw new ArgumentException(message, paramName: nameof(recorder));
            }

            // Accept only a bare HTTP(S) origin, so a registration cannot aim the leg at another route.
            var isAbsolute = Uri.TryCreate(uriString: recorder.BaseUrl, uriKind: UriKind.Absolute, result: out var uri);
            var isOrigin = isAbsolute
                && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
                && uri.AbsolutePath == "/"
                && uri.Query.Length == 0
                && uri.Fragment.Length == 0;
            if (!isOrigin)
            {
                var message = "Recorder baseUrl must be an absolute HTTP(S) origin, for example http://machine:9955.";
                throw new ArgumentException(message, paramName: nameof(recorder));
            }

            return new RecorderEndpointModel
            {
                BaseUrl = uri.GetLeftPart(part: UriPartial.Authority).TrimEnd(trimChar: '/'),
                Kind = kind,
                Name = name
            };
        }

        // Builds the start settings of a recording on the routed recorder from the client's settings. The client
        // sends the REST start body; its first recorder entry supplies the capture options, and the address always
        // comes from the registry. A missing driver defaults to the family's own, so a minimal call still records.
        // A driver of another family is refused with ArgumentException, because the recorder's events could not
        // become rules for it.
        private static RecordingSettingsModel NewRecordingSettings(RecorderEndpointModel recorder, JsonNode settings)
        {
            // Read the client's settings with the application JSON contract; absent settings fail authentication
            // validation in the recordings repository with its own message.
            var model = settings is JsonObject
                ? settings.Deserialize<RecordingSettingsModel>(options: AppSettings.JsonOptions)
                : new RecordingSettingsModel();

            // Take the capture options from the client's first recorder entry, when it sent one.
            var entry = model.Recorders?.FirstOrDefault(predicate: item => item is not null) ?? new RecorderModel();
            entry.DriverParameters ??= [];
            var driver = Drivers[recorder.Kind];
            if (entry.DriverName.Length == 0)
            {
                entry.DriverParameters["driver"] = driver;
            }

            // Refuse a driver the recorder's family cannot record for, before any connection is opened.
            if (!entry.DriverName.Equals(value: driver, comparisonType: StringComparison.OrdinalIgnoreCase))
            {
                var message = $"Recorder '{recorder.Name}' is a {recorder.Kind} recorder and records for {driver} only.";
                throw new ArgumentException(message, paramName: nameof(settings));
            }

            // Aim the session at the registered address, whatever the client's entry carried.
            entry.BaseUrl = recorder.BaseUrl;
            entry.Enabled = true;
            model.Recorders = [entry];

            return model;
        }

        // Reads the recorders listed in configuration into a registry. An entry that fails validation is skipped,
        // so one bad line cannot stop the Hub from starting.
        private static Dictionary<string, RecorderEndpointModel> NewRegistry(IConfiguration configuration)
        {
            var registry = new Dictionary<string, RecorderEndpointModel>(comparer: StringComparer.OrdinalIgnoreCase);
            var configured = configuration?.GetSection(key: ConfigurationSection).Get<RecorderEndpointModel[]>() ?? [];

            foreach (var recorder in configured)
            {
                try
                {
                    var entry = NewEntry(recorder);
                    registry[entry.Name] = entry;
                }
                catch (ArgumentException)
                {
                    // Skip the entry; registration through the API reports the same problem to its caller.
                }
            }

            return registry;
        }

        // Builds a JSON-RPC error response for a request the Hub could not complete.
        private static JsonObject NewErrorResponse(JsonNode id, string message)
        {
            return new JsonObject
            {
                ["jsonrpc"] = "2.0",
                ["id"] = id?.DeepClone(),
                ["error"] = new JsonObject
                {
                    ["code"] = ServerErrorCode,
                    ["message"] = message
                }
            };
        }

        // Builds a JSON-RPC success response around a result the Hub produced itself.
        private static JsonObject NewResponse(JsonNode id, JsonObject result)
        {
            return new JsonObject
            {
                ["jsonrpc"] = "2.0",
                ["id"] = id?.DeepClone(),
                ["result"] = result
            };
        }

        // Builds a tool result that reports an expected failure as text, flagged so the client reads it as one.
        private static JsonObject NewToolError(string message)
        {
            return new JsonObject
            {
                ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = message }),
                ["isError"] = true
            };
        }

        // Builds a tool result from a domain value: JSON text for every client, plus structured content when
        // the value is an object. A null value, an empty recording, is the JSON text "null".
        private static JsonObject NewToolResult(object value)
        {
            // Serialize once with the application contract, so the text and structured forms cannot diverge.
            var node = JsonSerializer.SerializeToNode(value, options: AppSettings.JsonOptions);
            var text = node?.ToJsonString(options: AppSettings.JsonOptions) ?? "null";
            var result = new JsonObject
            {
                ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = text })
            };

            if (node is JsonObject)
            {
                result["structuredContent"] = node;
            }

            return result;
        }

        // Forwards one JSON-RPC request to the recorder's own MCP endpoint and returns its response. A recorder
        // that is unreachable, slow, or answers with something other than JSON is reported as a JSON-RPC error
        // that names it, so the client can tell a recorder problem from a Hub problem. Client cancellation is
        // passed through unchanged.
        private static async Task<JsonNode> SendAsync(
            RecordersRepository instance,
            RecorderEndpointModel recorder,
            JsonObject request,
            CancellationToken cancellationToken)
        {
            var url = $"{recorder.BaseUrl}/api/v4/g4/recorders/{recorder.Kind}/mcp";

            // Bound the call, so one unresponsive recorder cannot hold a Hub request open.
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token: cancellationToken);
            timeout.CancelAfter(delay: TimeSpan.FromSeconds(seconds: ForwardTimeoutSeconds));

            try
            {
                // Send the request as it arrived; the client is created per call and owns no pooled state.
                using var client = instance._clientFactory.CreateClient();
                using var content = JsonContent.Create(inputValue: request);
                using var response = await client
                    .PostAsync(requestUri: url, content, cancellationToken: timeout.Token)
                    .ConfigureAwait(false);

                // Read the body whatever the status; a recorder reports a bad method as JSON too.
                var body = await response.Content.ReadAsStringAsync(cancellationToken: timeout.Token).ConfigureAwait(false);
                var node = body.Length > 0
                    ? JsonNode.Parse(json: body)
                    : null;

                // Pass a JSON-RPC response through; anything else is the recorder failing the request.
                var isRpcResponse = node is JsonObject payload && (payload["result"] is not null || payload["error"] is not null);
                if (isRpcResponse)
                {
                    return node;
                }

                var message = $"Recorder '{recorder.Name}' at {recorder.BaseUrl} answered {(int)response.StatusCode} without a JSON-RPC response.";
                return NewErrorResponse(id: request["id"], message);
            }
            catch (Exception exception) when (exception is HttpRequestException or JsonException
                || (exception is OperationCanceledException && !cancellationToken.IsCancellationRequested))
            {
                // Name the recorder and the reason; a timeout surfaces here as a canceled operation.
                var message = $"Recorder '{recorder.Name}' at {recorder.BaseUrl} did not answer: {exception.Message}";
                return NewErrorResponse(id: request["id"], message);
            }
        }

        // Replaces the recorder's recording tools in a tools/list response with the Hub's definitions, because on
        // this leg they run through Hub sessions: start takes the REST start body and stop returns a flow. A
        // response without a tool list, such as an error, is left unchanged.
        private static void SetRecordingTools(JsonNode response)
        {
            if (response?["result"]?["tools"] is not JsonArray tools)
            {
                return;
            }

            // Drop the recorder's own definitions, then add the Hub's, so each name is listed once.
            var recorderDefinitions = tools
                .Where(predicate: tool => RecordingTools.Contains(item: AutomationBuilder.ResolveText(value: tool?["name"])))
                .ToArray();
            foreach (var definition in recorderDefinitions)
            {
                tools.Remove(item: definition);
            }

            var idSchema = new JsonObject
            {
                ["type"] = "object",
                ["properties"] = new JsonObject
                {
                    ["id"] = new JsonObject { ["type"] = "string", ["description"] = "The recording id g4.StartRecording returned." }
                },
                ["required"] = new JsonArray("id"),
                ["additionalProperties"] = false
            };

            tools.Add(value: new JsonObject
            {
                ["name"] = StartRecordingTool,
                ["title"] = "Start Recording",
                ["description"] = "Starts a recording on this recorder through the Hub and returns the session id and " +
                    "diagnostics. settings is the REST recordings start body: authentication is required; the first " +
                    "entry of recorders, when given, supplies the capture options (driverParameters, mode, options), " +
                    "and its address is ignored because the Hub routes to this recorder.",
                ["inputSchema"] = new JsonObject
                {
                    ["type"] = "object",
                    ["properties"] = new JsonObject
                    {
                        ["settings"] = new JsonObject
                        {
                            ["type"] = "object",
                            ["description"] = "REST start body: authentication and, optionally, one recorders entry.",
                            ["additionalProperties"] = true
                        }
                    },
                    ["required"] = new JsonArray("settings"),
                    ["additionalProperties"] = false
                }
            });
            tools.Add(value: new JsonObject
            {
                ["name"] = StopRecordingTool,
                ["title"] = "Stop Recording",
                ["description"] = "Stops the recording and returns the finished automation flow. Repeated stop returns " +
                    "the same flow; an empty recording returns JSON null; an unknown id returns a tool error.",
                ["inputSchema"] = idSchema.DeepClone()
            });
            tools.Add(value: new JsonObject
            {
                ["name"] = GetRecordingStatusTool,
                ["title"] = "Get Recording Status",
                ["description"] = "Returns the recording state, the recorder connection, the event count, and errors. " +
                    "An unknown id returns a tool error.",
                ["inputSchema"] = idSchema
            });
        }

        // Tests whether the Hub can build a flow from this recorder family's events. For such a family the
        // recording tools run through Hub sessions; for any other they are forwarded and return raw events.
        private static bool TestFlowSupport(RecorderEndpointModel recorder)
        {
            return Drivers.ContainsKey(key: recorder.Kind);
        }

        #endregion
    }
}
