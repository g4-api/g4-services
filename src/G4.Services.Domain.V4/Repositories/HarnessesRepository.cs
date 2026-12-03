using G4.Services.Domain.V4.Harnesses;
using G4.Services.Domain.V4.Recordings;
using G4.Settings;

using Microsoft.Extensions.Configuration;

using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Repositories
{
    /// <summary>
    /// Keeps the configured harnesses and the running harness runs, and serves each run's recorder route.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Harnesses are read once from the <c>G4:Harnesses</c> settings; an entry that cannot run is skipped, so one bad
    /// line cannot stop the Hub from starting. Runs live in an in-memory table from their start until they end; a
    /// recorder serves one run at a time, because it holds one open recording.
    /// </para>
    /// <para>
    /// A run's recorder route forwards to the run's recorder through the recorder leg. It applies the run's recording
    /// settings to every start and keeps the flow of every stop, so the agent never handles the G4 credentials and the
    /// flows reach the run's result even though the Hub keeps nothing afterwards.
    /// </para>
    /// </remarks>
    /// <param name="recorders">The recorder registry and leg the run routes forward through.</param>
    /// <param name="configuration">The application configuration the harnesses are read from.</param>
    public sealed partial class HarnessesRepository(
        IRecordersRepository recorders,
        IConfiguration configuration
    )
        : IHarnessesRepository, IDisposable
    {
        #region *** Constants    ***

        // Names the configuration section that lists the harnesses.
        private const string ConfigurationSection = "G4:Harnesses";

        // Names the tool that starts a recording, as the recorder leg publishes it.
        private const string StartRecordingTool = "g4.StartRecording";

        // Names the tool that stops a recording, as the recorder leg publishes it.
        private const string StopRecordingTool = "g4.StopRecording";

        // Lists the harness types the Hub can run; an entry of another type is skipped.
        private static readonly HashSet<string> Types = new(comparer: StringComparer.Ordinal)
        {
            HarnessTypes.Claude,
            HarnessTypes.Codex,
            HarnessTypes.Hermes,
            HarnessTypes.OpenCode
        };

        #endregion

        #region *** Fields       ***

        // Forwards the run routes' calls to the run's recorder and resolves recorder names.
        private readonly IRecordersRepository _recorders = recorders;

        // Holds the configured harnesses by name, without regard to case; read once and never changed.
        private readonly Dictionary<string, HarnessDefinitionModel> _harnesses = NewHarnesses(configuration);

        // Holds the running runs by id; a run removes itself when it ends.
        private readonly Dictionary<string, HarnessRun> _runs = new(comparer: StringComparer.OrdinalIgnoreCase);

        // Guards the run table, so two runs cannot claim one recorder at once.
        private readonly object _syncRoot = new();

        #endregion

        #region *** Methods      ***

        /// <inheritdoc />
        public void Dispose()
        {
            // Stop every running run at Hub shutdown, so no harness process outlives the Hub.
            HarnessRun[] runs;
            lock (_syncRoot)
            {
                runs = [.. _runs.Values];
            }

            foreach (var run in runs)
            {
                run.Dispose();
            }
        }

        /// <inheritdoc />
        public IReadOnlyList<HarnessSummaryModel> GetHarnesses()
        {
            // Publish only the public part of each harness, ordered by name.
            return _harnesses.Values
                .OrderBy(
                    keySelector: harness => harness.Name,
                    comparer: StringComparer.OrdinalIgnoreCase
                )
                .Select(selector: harness => new HarnessSummaryModel
                {
                    Efforts = [.. harness.Efforts ?? []],
                    Models = [.. harness.Models ?? []],
                    Name = harness.Name,
                    Type = harness.Type
                })
                .ToArray();
        }

        /// <inheritdoc />
        public async Task<JsonNode> InvokeMcpAsync(
            HarnessRun run,
            JsonObject request,
            CancellationToken cancellationToken
        )
        {
            // Require both inputs before reading the method that decides what the Hub adds.
            ArgumentNullException.ThrowIfNull(argument: run);
            ArgumentNullException.ThrowIfNull(argument: request);

            // Report a session run as having no recorder; it was never given this route.
            if (run.Recorder is null)
            {
                var message = $"Run {run.Id} records nothing, so it has no recorder route.";
                throw new ArgumentException(message, paramName: nameof(run));
            }

            // Replace the agent's start settings with the run's, so the credentials never pass through the agent.
            var method = AutomationBuilder.ResolveText(value: request["method"]);
            var toolName = AutomationBuilder.ResolveText(value: request["params"]?["name"]);
            var isToolCall = method == "tools/call";
            var forwarded = isToolCall && toolName == StartRecordingTool
                ? NewStartRequest(run, request)
                : request;

            // Forward through the recorder leg, which runs the recording tools through the Hub's sessions.
            var response = await _recorders.InvokeAsync(
                recorder: run.Recorder,
                request: forwarded,
                cancellationToken
            )
                .ConfigureAwait(false);

            // Note a started recording, so the run can stop it when the agent does not.
            if (isToolCall && toolName == StartRecordingTool)
            {
                run.AddRecording(recordingId: ReadRecordingId(response));
            }

            // Keep the flow of a stopped recording for the run's result.
            if (isToolCall && toolName == StopRecordingTool)
            {
                AddStoppedFlow(run, request, response);
            }

            return response;
        }

        /// <inheritdoc />
        public HarnessRun StartRun(
            HarnessDefinitionModel harness,
            HarnessRunRequestModel request,
            string hubUrl
        )
        {
            // Validate the request and resolve its recorder before claiming anything.
            ArgumentNullException.ThrowIfNull(argument: harness);
            var recorder = ResolveRecorder(instance: this, request);

            // Claim the recorder and register the run in one step, so two runs cannot share a recorder.
            var run = new HarnessRun(harness, request, recorder);
            lock (_syncRoot)
            {
                var isBusy = recorder is not null && _runs.Values.Any(predicate: item =>
                    item.Recorder?.Name.Equals(
                        value: recorder.Name,
                        comparisonType: StringComparison.OrdinalIgnoreCase
                    ) == true);
                if (isBusy)
                {
                    var message = $"Recorder '{recorder.Name}' already serves another harness run; stop it or wait for it to end.";
                    throw new InvalidOperationException(message);
                }

                _runs[run.Id] = run;
            }

            // Remove the run from the table when it ends, whatever the outcome.
            _ = run.Completion.ContinueWith(
                continuationAction: _ => RemoveRun(instance: this, run),
                scheduler: TaskScheduler.Default
            );

            // Stop the recordings the agent leaves open, so their flows still reach the result.
            run.Closing = item => StopOpenRecordingsAsync(instance: this, run: item);

            // Give the agent the Hub's tools and, for a recording run, the run's own recorder route.
            var hubOrigin = hubUrl.TrimEnd(trimChar: '/');
            var toolServers = new Dictionary<string, string>
            {
                [HarnessCommandLine.HubServerName] = $"{hubOrigin}/api/v4/g4/mcp"
            };
            if (recorder is not null)
            {
                toolServers[HarnessCommandLine.RecorderServerName] = $"{hubOrigin}/api/v4/g4/harnesses/runs/{run.Id}/mcp";
            }

            run.Start(toolServers);

            return run;
        }

        /// <inheritdoc />
        public bool StopRun(string id)
        {
            // Report an id that names no running run, so the caller can tell a typo from a stop.
            if (!TryGetRun(id, run: out var run))
            {
                return false;
            }

            run.Stop(status: HarnessRunStatuses.Stopped);

            return true;
        }

        /// <inheritdoc />
        public bool TryGetHarness(string name, out HarnessDefinitionModel harness)
        {
            // Report a blank name as not configured without consulting the table.
            harness = null;
            if (string.IsNullOrWhiteSpace(name))
            {
                return false;
            }

            return _harnesses.TryGetValue(key: name, value: out harness);
        }

        /// <inheritdoc />
        public bool TryGetRun(string id, out HarnessRun run)
        {
            // Report a blank id as not running without consulting the table.
            run = null;
            if (string.IsNullOrWhiteSpace(id))
            {
                return false;
            }

            lock (_syncRoot)
            {
                return _runs.TryGetValue(key: id, value: out run);
            }
        }

        // Keeps the flow a successful stop returned. A stop that failed, such as an unknown id, keeps nothing.
        private static void AddStoppedFlow(HarnessRun run, JsonObject request, JsonNode response)
        {
            var result = response?["result"];
            var isError = result?["isError"] is JsonValue flag && flag.TryGetValue<bool>(out var value) && value;
            if (result is null || isError)
            {
                return;
            }

            // Prefer the structured flow; an empty recording returns the text "null" and no structured content.
            var flow = result["structuredContent"] ?? ReadTextContent(result);
            var recordingId = AutomationBuilder.ResolveText(value: request["params"]?["arguments"]?["id"]);
            run.AddFlow(recordingId, flow);
        }

        // Reads the harnesses listed in configuration into a table. An entry without a valid name, a known type, or
        // an executable is skipped, and a repeated name keeps its first entry.
        private static Dictionary<string, HarnessDefinitionModel> NewHarnesses(IConfiguration configuration)
        {
            var harnesses = new Dictionary<string, HarnessDefinitionModel>(comparer: StringComparer.OrdinalIgnoreCase);
            var configured = configuration?.GetSection(key: ConfigurationSection).Get<HarnessDefinitionModel[]>() ?? [];

            foreach (var harness in configured)
            {
                // Normalize the type, then keep only an entry that can run.
                harness.Type = harness.Type?.Trim().ToLowerInvariant() ?? string.Empty;
                var isValid = NamePattern().IsMatch(input: harness.Name ?? string.Empty)
                    && Types.Contains(item: harness.Type)
                    && !string.IsNullOrWhiteSpace(harness.Executable);
                if (isValid)
                {
                    harnesses.TryAdd(key: harness.Name, value: harness);
                }
            }

            return harnesses;
        }

        // Builds the forwarded start request: the agent's request with its settings replaced by the run's recording
        // settings. The caller's request object is not changed.
        private static JsonObject NewStartRequest(HarnessRun run, JsonObject request)
        {
            var settings = JsonSerializer.SerializeToNode(
                value: run.Request.Recording,
                options: AppSettings.JsonOptions
            );
            var forwarded = request.DeepClone().AsObject();
            var parameters = forwarded["params"] as JsonObject ?? [];
            parameters["arguments"] = new JsonObject { ["settings"] = settings };
            forwarded["params"] = parameters;

            return forwarded;
        }

        // Reads the recording id of a successful start; empty when the start failed or returned none.
        private static string ReadRecordingId(JsonNode response)
        {
            var content = response?["result"]?["structuredContent"] as JsonObject;
            var id = content?["id"] ?? content?["Id"];

            return AutomationBuilder.ResolveText(value: id);
        }

        // Reads the JSON text content of a tool result; null for the text "null" or content that is not JSON.
        private static JsonNode ReadTextContent(JsonNode result)
        {
            var text = AutomationBuilder.ResolveText(value: result?["content"]?[0]?["text"]);
            try
            {
                return text.Length > 0
                    ? JsonNode.Parse(json: text)
                    : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        // Removes an ended run from the table, which frees its recorder for the next run.
        private static void RemoveRun(HarnessesRepository instance, HarnessRun run)
        {
            lock (instance._syncRoot)
            {
                instance._runs.Remove(key: run.Id);
            }
        }

        // Validates the run request and resolves its recorder: the prompt is required, a named recorder must be
        // registered, and a recording run needs recording settings with authentication. Returns null for a session
        // that records nothing; throws ArgumentException against the request otherwise.
        private static RecorderEndpointModel ResolveRecorder(
            HarnessesRepository instance,
            HarnessRunRequestModel request
        )
        {
            ArgumentNullException.ThrowIfNull(argument: request);

            // Require a prompt; an empty brief gives the agent nothing to do.
            if (string.IsNullOrWhiteSpace(request.Prompt))
            {
                var message = "A harness run needs a prompt.";
                throw new ArgumentException(message, paramName: nameof(request));
            }

            // A session without a recorder needs nothing else.
            if (string.IsNullOrWhiteSpace(request.Recorder))
            {
                return null;
            }

            // Require a registered recorder, so the run route never aims at an unknown address.
            var isRegistered = instance._recorders.TryGetRecorder(
                name: request.Recorder,
                recorder: out var recorder
            );
            if (!isRegistered)
            {
                var message = $"Recorder '{request.Recorder}' is not registered.";
                throw new ArgumentException(message, paramName: nameof(request));
            }

            // Require the authentication every recording start needs, before the agent spends any time.
            if (request.Recording?.Authentication is null)
            {
                var message = "A recording run needs recording settings with the G4 authentication.";
                throw new ArgumentException(message, paramName: nameof(request));
            }

            return recorder;
        }

        // Stops every recording the agent left open through the run's recorder route, so the flows still reach the
        // result. A stop that fails is skipped; the recordings repository reports it.
        private static async Task StopOpenRecordingsAsync(
            HarnessesRepository instance,
            HarnessRun run
        )
        {
            foreach (var recordingId in run.GetOpenRecordings())
            {
                // Stop through the same route the agent uses, so the flow is kept like any other.
                var request = new JsonObject
                {
                    ["jsonrpc"] = "2.0",
                    ["id"] = $"close-{recordingId}",
                    ["method"] = "tools/call",
                    ["params"] = new JsonObject
                    {
                        ["name"] = StopRecordingTool,
                        ["arguments"] = new JsonObject { ["id"] = recordingId }
                    }
                };
                await instance.InvokeMcpAsync(
                    run,
                    request,
                    cancellationToken: CancellationToken.None
                ).ConfigureAwait(false);
            }
        }

        // Accepts the harness names that are safe as one route segment.
        [GeneratedRegex(pattern: "^[A-Za-z0-9_.-]{1,64}$")]
        private static partial Regex NamePattern();

        #endregion
    }
}
