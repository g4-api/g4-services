using G4.Services.Domain.V4.Harnesses;
using G4.Services.Domain.V4.Recordings;
using G4.Settings;

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Repositories
{
    /// <summary>
    /// Keeps the running harness runs and serves each run's recorder routes.
    /// </summary>
    /// <remarks>
    /// <para>
    /// The Hub keeps no harness settings: every run request carries its harness, which is checked once when the run
    /// starts. Runs live in an in-memory table from their start until they end; a recorder serves one run at a time,
    /// because it holds one open recording.
    /// </para>
    /// <para>
    /// Each recorder of a run has its own route, which forwards to that recorder through the recorder leg. The route
    /// applies the run's recording settings to every start and keeps the flow of every stop, so the agent never handles
    /// the G4 credentials and the flows reach the run's result even though the Hub keeps nothing afterwards.
    /// </para>
    /// </remarks>
    /// <param name="recorders">The recorder registry and leg the run routes forward through.</param>
    public sealed class HarnessesRepository(IRecordersRepository recorders) : IHarnessesRepository, IDisposable
    {
        #region *** Constants    ***

        // Names the tool that starts a recording, as the recorder leg publishes it.
        private const string StartRecordingTool = "g4.StartRecording";

        // Names the tool that stops a recording, as the recorder leg publishes it.
        private const string StopRecordingTool = "g4.StopRecording";

        // Lists the extensions a bare executable name is tried with on Windows when PATHEXT is not set.
        private const string DefaultPathExtensions = ".COM;.EXE;.BAT;.CMD";

        #endregion

        #region *** Fields       ***

        // Forwards the run routes' calls to the run's recorders and resolves recorder names.
        private readonly IRecordersRepository _recorders = recorders;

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
        public IReadOnlyList<string> GetHarnessTypes()
        {
            return [.. HarnessTypes.All];
        }

        /// <inheritdoc />
        public async Task<JsonNode> InvokeMcpAsync(
            HarnessRun run,
            string recorder,
            JsonObject request,
            CancellationToken cancellationToken
        )
        {
            // Require both inputs before reading the method that decides what the Hub adds.
            ArgumentNullException.ThrowIfNull(argument: run);
            ArgumentNullException.ThrowIfNull(argument: request);

            // Report a recorder the run does not record with; the run was never given its route.
            if (!run.TryGetRecorder(name: recorder, recorder: out var endpoint))
            {
                var message = $"Run {run.Id} does not record with recorder '{recorder}'.";
                throw new ArgumentException(message, paramName: nameof(recorder));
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
                recorder: endpoint,
                request: forwarded,
                cancellationToken
            )
                .ConfigureAwait(false);

            // Note a started recording, so the run can stop it when the agent does not.
            if (isToolCall && toolName == StartRecordingTool)
            {
                run.AddRecording(recorder: endpoint.Name, recordingId: ReadRecordingId(response));
            }

            // Keep the flow of a stopped recording for the run's result.
            if (isToolCall && toolName == StopRecordingTool)
            {
                AddStoppedFlow(
                    run,
                    recorder: endpoint.Name,
                    request,
                    response
                );
            }

            return response;
        }

        /// <inheritdoc />
        public HarnessRun StartRun(HarnessRunRequestModel request, string hubUrl)
        {
            // Validate the request, resolve its executable and recorders before claiming anything.
            var executable = ResolveRequest(
                instance: this,
                request,
                recorders: out var runRecorders
            );

            // Claim the recorders and register the run in one step, so two runs cannot share a recorder.
            var run = new HarnessRun(request, recorders: runRecorders, executable);
            lock (_syncRoot)
            {
                var busy = runRecorders.FirstOrDefault(predicate: recorder => _runs.Values.Any(
                    predicate: item => item.TryGetRecorder(name: recorder.Name, recorder: out _)
                ));
                if (busy is not null)
                {
                    var message = $"Recorder '{busy.Name}' already serves another harness run; stop it or wait for it " +
                        "to end.";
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

            // Give the agent the Hub's tools and one route per recorder.
            var hubOrigin = hubUrl.TrimEnd(trimChar: '/');
            var toolServers = new Dictionary<string, string>
            {
                [HarnessCommandLine.HubServerName] = $"{hubOrigin}/api/v4/g4/mcp"
            };
            foreach (var recorder in runRecorders)
            {
                var serverName = HarnessCommandLine.GetRecorderServerName(recorder: recorder.Name);
                var route = $"/api/v4/g4/harnesses/runs/{run.Id}/recorders/{recorder.Name}/mcp";
                toolServers[serverName] = hubOrigin + route;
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
        private static void AddStoppedFlow(
            HarnessRun run,
            string recorder,
            JsonObject request,
            JsonNode response
        )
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
            run.AddFlow(recorder, recordingId, flow);
        }

        // Lists the files a bare executable name can stand for in one folder: the name itself when it has an extension
        // or the Hub is not on Windows, and the name with each executable extension on Windows.
        private static IEnumerable<string> GetCandidates(string folder, string name)
        {
            var hasExtension = Path.HasExtension(path: name);
            if (hasExtension || !OperatingSystem.IsWindows())
            {
                yield return Path.Combine(folder, name);
            }

            if (!OperatingSystem.IsWindows())
            {
                yield break;
            }

            // Try each Windows executable extension, so `claude` finds `claude.cmd` or `claude.exe`.
            var extensions = Environment.GetEnvironmentVariable(variable: "PATHEXT") ?? DefaultPathExtensions;
            var splitOptions = StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries;
            foreach (var extension in extensions.Split(separator: ';', options: splitOptions))
            {
                yield return Path.Combine(folder, name + extension);
            }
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

        // Removes an ended run from the table, which frees its recorders for the next run.
        private static void RemoveRun(HarnessesRepository instance, HarnessRun run)
        {
            lock (instance._syncRoot)
            {
                instance._runs.Remove(key: run.Id);
            }
        }

        // Resolves the harness executable to a full path: the given path when it names a file, else the name (or the
        // type's own command when none is given) looked up on the Hub's PATH. Throws ArgumentException against the
        // request when no file is found, so the run is refused before anything starts.
        private static string ResolveExecutable(HarnessDefinitionModel harness)
        {
            var name = string.IsNullOrWhiteSpace(harness.Executable)
                ? harness.Type
                : harness.Executable.Trim();

            // A path with a folder names one file: it exists, or the run is refused.
            var hasFolder = name.Contains(value: Path.DirectorySeparatorChar)
                || name.Contains(value: Path.AltDirectorySeparatorChar);
            if (hasFolder)
            {
                if (File.Exists(path: name))
                {
                    return Path.GetFullPath(path: name);
                }

                var message = $"The harness executable '{name}' was not found on the Hub machine.";
                throw new ArgumentException(message, paramName: "request");
            }

            // A bare name is looked up on the PATH, in PATH order.
            var folders = (Environment.GetEnvironmentVariable(variable: "PATH") ?? string.Empty)
                .Split(
                    separator: Path.PathSeparator,
                    options: StringSplitOptions.RemoveEmptyEntries
                )
                .Select(selector: folder => folder.Trim().Trim(trimChar: '"'));
            var match = folders
                .SelectMany(selector: folder => GetCandidates(folder, name))
                .FirstOrDefault(predicate: File.Exists);
            if (match is null)
            {
                var message = $"The harness executable '{name}' was not found on the Hub's PATH; set the executable " +
                    "path in the request.";
                throw new ArgumentException(message, paramName: "request");
            }

            return match;
        }

        // Validates the run request and resolves its executable and recorders: the harness and its type, the prompt,
        // every recorder registered and named once, and recording settings with authentication for a recording run.
        // Returns the executable path; throws ArgumentException against the request otherwise.
        private static string ResolveRequest(
            HarnessesRepository instance,
            HarnessRunRequestModel request,
            out IReadOnlyList<RecorderEndpointModel> recorders
        )
        {
            ArgumentNullException.ThrowIfNull(argument: request);

            // Require a harness of a known type; the type selects the command line and the output reader.
            var type = request.Harness?.Type?.Trim().ToLowerInvariant() ?? string.Empty;
            if (!HarnessTypes.All.Contains(value: type))
            {
                var types = string.Join(separator: ", ", value: HarnessTypes.All);
                var message = $"A harness run needs a harness type: {types}.";
                throw new ArgumentException(message, paramName: nameof(request));
            }

            request.Harness.Type = type;

            // Require a prompt; an empty brief gives the agent nothing to do.
            if (string.IsNullOrWhiteSpace(request.Prompt))
            {
                var message = "A harness run needs a prompt.";
                throw new ArgumentException(message, paramName: nameof(request));
            }

            // Resolve every recorder once, so each route aims at a registered address.
            var names = request.Recorders?.Where(predicate: name => !string.IsNullOrWhiteSpace(name)).ToArray() ?? [];
            var resolved = new List<RecorderEndpointModel>();
            foreach (var name in names)
            {
                var isRepeated = resolved.Any(predicate: item => item.Name.Equals(
                    value: name,
                    comparisonType: StringComparison.OrdinalIgnoreCase
                ));
                if (isRepeated)
                {
                    var message = $"Recorder '{name}' is named more than once.";
                    throw new ArgumentException(message, paramName: nameof(request));
                }

                if (!instance._recorders.TryGetRecorder(name, recorder: out var recorder))
                {
                    var message = $"Recorder '{name}' is not registered.";
                    throw new ArgumentException(message, paramName: nameof(request));
                }

                resolved.Add(item: recorder);
            }

            // Require the authentication every recording start needs, before the agent spends any time.
            if (resolved.Count > 0 && request.Recording?.Authentication is null)
            {
                var message = "A recording run needs recording settings with the G4 authentication.";
                throw new ArgumentException(message, paramName: nameof(request));
            }

            recorders = resolved;

            return ResolveExecutable(harness: request.Harness);
        }

        // Stops every recording the agent left open through its recorder route, so the flows still reach the result.
        // A stop that fails is skipped; the recordings repository reports it.
        private static async Task StopOpenRecordingsAsync(
            HarnessesRepository instance,
            HarnessRun run
        )
        {
            foreach (var (recorder, recordingId) in run.GetOpenRecordings())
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
                    recorder,
                    request,
                    cancellationToken: CancellationToken.None
                ).ConfigureAwait(false);
            }
        }

        #endregion
    }
}
