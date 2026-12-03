using G4.Services.Domain.V4.Recordings;

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Harnesses
{
    /// <summary>
    /// Owns one harness run: its temporary folders, its process, its events, and its result.
    /// </summary>
    /// <remarks>
    /// <para>
    /// A run lives only as long as the request that started it. It writes its files into a fresh folder under the
    /// system temporary folder, starts the harness with the brief on standard input, reads each output line into
    /// events, and ends with one <see cref="HarnessEventKinds.Completed"/> event that carries the result. Then it
    /// deletes its folders: the Hub keeps nothing, so the result is the only copy of the recorded flows.
    /// </para>
    /// <para>
    /// A stop (the stop route or the client disconnecting) and the time limit kill the whole process tree. A Hermes
    /// run also stops the background gateway Hermes starts for its home, which a process-tree kill does not reach.
    /// </para>
    /// </remarks>
    public sealed class HarnessRun : IDisposable
    {
        #region *** Constants    ***

        // Names the folder, under the system temporary folder, that holds one subfolder per running harness.
        private const string RunsFolderName = "g4-harness-runs";

        // Names the run subfolder the agent works in; the harness starts there and writes its files there.
        private const string WorkFolderName = "work";

        // Names the run subfolder that is a Hermes run's own home, kept beside the work folder so the agent does
        // not browse the copied provider keys.
        private const string HermesFolderName = "hermes";

        // Bounds the wait for a cleanup command, such as stopping the Hermes gateway, so cleanup never hangs a run.
        private const int CleanupTimeoutSeconds = 30;

        // Bounds the standard-error text kept for the result of a failed run.
        private const int ErrorTextLimit = 2000;

        // Bounds the attempts to delete the run folder while a just-ended process still holds a file.
        private const int RemoveAttempts = 5;

        // Writes and reads every harness stream and file as UTF-8 without a byte-order mark.
        private static readonly UTF8Encoding Utf8 = new(encoderShouldEmitUTF8Identifier: false);

        #endregion

        #region *** Fields       ***

        // Carries the run's events to the one reader that streams or collects them; unbounded, so the process
        // reader never waits on a slow client.
        private readonly Channel<HarnessRunEventModel> _events = Channel.CreateUnbounded<HarnessRunEventModel>();

        // Holds the flows of the recordings the agent stopped, in stop order; guarded by _syncRoot.
        private readonly List<HarnessFlowModel> _flows = [];

        // Holds the errors reported during the run, in order; guarded by _syncRoot.
        private readonly List<string> _errors = [];

        // Holds the recordings the agent started and has not stopped, by recording id with the recorder name; guarded
        // by _syncRoot. The closing hook stops them, so an interrupted run leaves no recording session open on the Hub.
        private readonly Dictionary<string, string> _openRecordings = new(comparer: StringComparer.OrdinalIgnoreCase);

        // Guards the flows, the errors, and the stop status against the process reader and the route threads.
        private readonly object _syncRoot = new();

        // Signals a stop; the output reader kills the process tree when it fires.
        private readonly CancellationTokenSource _stop = new();

        // Measures the run from its start to its result.
        private readonly Stopwatch _clock = new();

        // Holds the result once the run ended; the completion task reads it.
        private readonly TaskCompletionSource<HarnessRunResultModel> _result = new(
            creationOptions: TaskCreationOptions.RunContinuationsAsynchronously
        );

        // Holds why the run was stopped, or null while it runs on its own; one of the HarnessRunStatuses values.
        private string _stopStatus;

        #endregion

        #region *** Constructors ***

        /// <summary>
        /// Prepares a run; nothing is written or started until <see cref="Start"/>.
        /// </summary>
        /// <param name="request">The run request: harness, prompt, recorders, recording settings, and time limit.</param>
        /// <param name="recorders">The registered recorders the agent records with; empty for a session.</param>
        /// <param name="executable">The harness executable, resolved to a full path.</param>
        public HarnessRun(
            HarnessRunRequestModel request,
            IReadOnlyList<RecorderEndpointModel> recorders,
            string executable
        )
        {
            Request = request;
            Recorders = recorders ?? [];
            Executable = executable;
            Id = Guid.NewGuid().ToString(format: "N");
            RootFolder = Path.Combine(
                Path.GetTempPath(),
                RunsFolderName,
                Id
            );
        }

        #endregion

        #region *** Properties   ***

        /// <summary>
        /// Gets or sets the hook the run calls once the harness ended and before the result is built.
        /// </summary>
        /// <remarks>
        /// The repository uses it to stop the recordings the agent left open, so their flows still reach the result.
        /// A hook that throws is reported as a run error and does not stop the cleanup.
        /// </remarks>
        public Func<HarnessRun, Task> Closing { get; set; }

        /// <summary>
        /// Gets the completion of the run: its result, set once the process ended and the folders were removed.
        /// </summary>
        public Task<HarnessRunResultModel> Completion => _result.Task;

        /// <summary>
        /// Gets the run's events, ending with the completed event; the channel completes after it.
        /// </summary>
        public ChannelReader<HarnessRunEventModel> Events => _events.Reader;

        /// <summary>
        /// Gets the harness executable, resolved to a full path when the run was accepted.
        /// </summary>
        public string Executable { get; }

        /// <summary>
        /// Gets the harness the run starts, as the request carried it.
        /// </summary>
        public HarnessDefinitionModel Harness => Request.Harness;

        /// <summary>
        /// Gets the run id, which the stop route and the run's recorder route take.
        /// </summary>
        public string Id { get; }

        /// <summary>
        /// Gets the registered recorders the agent records with, each with its own route; empty for a session that
        /// records nothing.
        /// </summary>
        public IReadOnlyList<RecorderEndpointModel> Recorders { get; }

        /// <summary>
        /// Gets the run request.
        /// </summary>
        public HarnessRunRequestModel Request { get; }

        /// <summary>
        /// Gets the folder that holds every file of the run; deleted when the run ends.
        /// </summary>
        public string RootFolder { get; }

        #endregion

        #region *** Methods      ***

        /// <summary>
        /// Keeps the flow of a recording the agent stopped and reports it as a flow event.
        /// </summary>
        /// <param name="recorder">The name of the recorder the recording ran on.</param>
        /// <param name="recordingId">The recording id.</param>
        /// <param name="flow">The flow stopping the recording returned; null for an empty recording.</param>
        public void AddFlow(string recorder, string recordingId, JsonNode flow)
        {
            // Keep the flow for the result before reporting it, so the completed event always includes it; the
            // recording is no longer open.
            var flowModel = new HarnessFlowModel
            {
                Flow = flow?.DeepClone(),
                Name = string.Empty,
                Note = string.Empty,
                Recorder = recorder,
                RecordingId = recordingId,
                Result = string.Empty
            };
            lock (_syncRoot)
            {
                _flows.Add(item: flowModel);
                _openRecordings.Remove(key: recordingId ?? string.Empty);
            }

            // Report the stop, so a client sees the recording end while the agent works on.
            var text = flow is null
                ? $"Recording {recordingId} stopped; it captured nothing."
                : $"Recording {recordingId} stopped; its flow is kept for the result.";
            Publish(instance: this, kind: HarnessEventKinds.Flow, text);
        }

        /// <summary>
        /// Notes a recording the agent started, so the run can stop it when the agent does not.
        /// </summary>
        /// <param name="recorder">The name of the recorder the recording runs on.</param>
        /// <param name="recordingId">The recording id the start returned.</param>
        public void AddRecording(string recorder, string recordingId)
        {
            // Ignore a start that returned no id; there is nothing to stop later.
            if (string.IsNullOrWhiteSpace(recordingId))
            {
                return;
            }

            lock (_syncRoot)
            {
                _openRecordings[recordingId] = recorder;
            }
        }

        /// <inheritdoc />
        public void Dispose()
        {
            // Stop a run that is still going, so disposing the owner never leaves a harness process behind.
            Stop(status: HarnessRunStatuses.Stopped);
        }

        /// <summary>
        /// Lists the recordings the agent started and has not stopped.
        /// </summary>
        /// <returns>A copy of the open recordings: each recording id with the name of its recorder.</returns>
        public IReadOnlyList<(string Recorder, string RecordingId)> GetOpenRecordings()
        {
            lock (_syncRoot)
            {
                return [.. _openRecordings.Select(selector: item => (item.Value, item.Key))];
            }
        }

        /// <summary>
        /// Looks up one of the run's recorders by name, without regard to case.
        /// </summary>
        /// <param name="name">The recorder name.</param>
        /// <param name="recorder">The recorder; null when the run does not record with it.</param>
        /// <returns>True when the run records with the recorder.</returns>
        public bool TryGetRecorder(string name, out RecorderEndpointModel recorder)
        {
            recorder = Recorders.FirstOrDefault(predicate: item => string.Equals(
                a: item.Name,
                b: name,
                comparisonType: StringComparison.OrdinalIgnoreCase
            ));

            return recorder is not null;
        }

        /// <summary>
        /// Starts the run in the background and returns at once.
        /// </summary>
        /// <param name="toolServers">The tool servers the agent gets, by name, each with its MCP URL.</param>
        public void Start(Dictionary<string, string> toolServers)
        {
            // Run the whole lifecycle off the caller's thread; its outcome arrives through the events and the result.
            _ = Task.Run(function: () => InvokeAsync(instance: this, toolServers));
        }

        /// <summary>
        /// Stops the run: the process tree is killed and the run ends with the given status.
        /// </summary>
        /// <remarks>
        /// The first stop decides the status, so a client disconnecting after a time-out does not change how the run
        /// ended. Stopping an ended run changes nothing.
        /// </remarks>
        /// <param name="status">Why the run stops; <see cref="HarnessRunStatuses.Stopped"/> or
        /// <see cref="HarnessRunStatuses.TimedOut"/>.</param>
        public void Stop(string status)
        {
            // Keep the first reason, unless the run already ended on its own.
            lock (_syncRoot)
            {
                if (Completion.IsCompleted)
                {
                    return;
                }

                _stopStatus ??= status;
            }

            // Fire the stop signal; the output reader kills the process tree. A run that ended between the check above
            // and this call has already released its signal, and there is nothing left to stop.
            try
            {
                _stop.Cancel();
            }
            catch (ObjectDisposedException)
            {
                return;
            }
        }

        // Records an error for the result and reports it as an error event.
        private static void AddError(HarnessRun instance, string message)
        {
            lock (instance._syncRoot)
            {
                instance._errors.Add(item: message);
            }

            Publish(instance, kind: HarnessEventKinds.Error, text: message);
        }

        // Applies one event the reader produced: errors are kept for the result, and the result event sets the final
        // answer and the failure flag. Every event is then published as it arrived.
        private static void Apply(
            HarnessRun instance,
            HarnessOutputEvent outputEvent,
            RunState state
        )
        {
            // Keep the agent's errors for the result.
            if (outputEvent.Kind == HarnessEventKinds.Error)
            {
                lock (instance._syncRoot)
                {
                    instance._errors.Add(item: outputEvent.Text);
                }
            }

            // Take the final answer and the failure flag from the result event.
            if (outputEvent.Kind == HarnessEventKinds.Result)
            {
                state.IsResultError = outputEvent.IsError;
                if (outputEvent.FullText.Length > 0)
                {
                    state.FinalMessage = outputEvent.FullText;
                }
            }

            // Remember the latest text, the answer of a harness whose result carries none.
            if (outputEvent.Kind == HarnessEventKinds.Text)
            {
                state.LastText = outputEvent.Text;
            }

            Publish(instance, kind: outputEvent.Kind, text: outputEvent.Text);
        }

        // Builds the run's result, publishes it as the completed event, and closes the event stream; the waiters on
        // the completion task are released last, so a collected result always follows the streamed events.
        private static void Complete(HarnessRun instance, RunState state)
        {
            instance._clock.Stop();

            // Snapshot the shared lists under the lock, so a late flow or error cannot change a published result.
            HarnessRunResultModel result;
            lock (instance._syncRoot)
            {
                result = new HarnessRunResultModel
                {
                    DurationMilliseconds = instance._clock.ElapsedMilliseconds,
                    Errors = [.. instance._errors],
                    ExitCode = state.ExitCode,
                    FinalMessage = state.FinalMessage ?? string.Empty,
                    Flows = [.. instance._flows],
                    Harness = instance.Harness.Type,
                    RunId = instance.Id,
                    Status = ResolveStatus(stopStatus: instance._stopStatus, state)
                };
            }

            // Add standard error to a failed run, where it often names the cause.
            var isFailedWithOutput = result.Status == HarnessRunStatuses.Failed && state.ErrorText.Length > 0;
            if (isFailedWithOutput)
            {
                result.Errors.Add(item: state.ErrorText.ToString().Trim());
            }

            // Publish the result as the last event, then close the stream and release the waiters.
            instance._events.Writer.TryWrite(item: new HarnessRunEventModel
            {
                Kind = HarnessEventKinds.Completed,
                Result = result,
                RunId = instance.Id,
                Text = $"Run {instance.Id} ended: {result.Status}."
            });
            instance._events.Writer.TryComplete();
            instance._result.TrySetResult(result);
        }

        // Runs the whole lifecycle: prepare the folders, start the process, read its output until it ends or is
        // stopped, clean up, and publish the result. Never throws: every failure ends the run as failed.
        private static async Task InvokeAsync(
            HarnessRun instance,
            Dictionary<string,
            string> toolServers
        )
        {
            instance._clock.Start();
            var startText = $"Run {instance.Id} started with harness '{instance.Harness.Type}'.";
            Publish(instance, kind: HarnessEventKinds.Run, text: startText);

            var state = new RunState();
            try
            {
                // Prepare the folders and the launch, then start the harness with the brief on standard input.
                using var process = StartProcess(instance, toolServers, state);

                // Read standard error in the background, kept short, for the result of a failed run.
                var errorReading = ReadErrorAsync(process, state);

                // Stop the run at its time limit; a limit of 0 or less means none.
                using var timeout = NewTimeout(instance);

                // Read the output line by line until the process ends or the run is stopped.
                await ReadOutputAsync(instance, process, state).ConfigureAwait(false);
                await errorReading.ConfigureAwait(false);
                await process.WaitForExitAsync().ConfigureAwait(false);

                // A killed process has no exit code worth reporting; the stop status says how the run ended.
                state.ExitCode = instance._stop.IsCancellationRequested
                    ? null
                    : process.ExitCode;
            }
            catch (Exception e)
            {
                // A run that could not start, or failed while reading, ends as failed with the reason.
                AddError(instance, message: $"The harness failed: {e.GetBaseException().Message}");
            }
            finally
            {
                // Let the owner stop what the agent left open, so those flows still reach the result.
                await InvokeClosingAsync(instance).ConfigureAwait(false);

                // Read a final answer the harness wrote to a file before cleanup deletes the run's folders.
                ResolveFinalMessage(state);

                // Clean up whatever the run left behind, then publish the result as the final event.
                await RemoveRunAsync(instance).ConfigureAwait(false);
                Complete(instance, state);
                instance._stop.Dispose();
            }
        }

        // Starts a short cleanup command, such as stopping the Hermes gateway, and waits for it within a bound.
        // Failures are ignored: cleanup is best effort and never changes how the run ended.
        private static async Task InvokeCleanupAsync(
            string executable,
            string[] arguments,
            Dictionary<string,
            string> environment
        )
        {
            try
            {
                // Start the command without a window, with its own environment values over the Hub's.
                var startInfo = new ProcessStartInfo(fileName: executable)
                {
                    CreateNoWindow = true,
                    RedirectStandardError = true,
                    RedirectStandardOutput = true,
                    UseShellExecute = false
                };
                foreach (var argument in arguments)
                {
                    startInfo.ArgumentList.Add(item: argument);
                }

                foreach (var (name, value) in environment)
                {
                    startInfo.Environment[name] = value;
                }

                // Wait within the bound, then give up on the command and kill it.
                using var process = Process.Start(startInfo);
                using var timeout = new CancellationTokenSource(delay: TimeSpan.FromSeconds(seconds: CleanupTimeoutSeconds));
                try
                {
                    await process.WaitForExitAsync(cancellationToken: timeout.Token).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    process.Kill(entireProcessTree: true);
                }
            }
            catch (Exception)
            {
                // Best effort: a cleanup command that cannot run leaves at most an idle background process.
            }
        }

        // Calls the owner's closing hook once the harness ended. A failing hook is reported as a run error, so the
        // cleanup and the result still follow.
        private static async Task InvokeClosingAsync(HarnessRun instance)
        {
            if (instance.Closing is null)
            {
                return;
            }

            try
            {
                await instance.Closing(instance).ConfigureAwait(false);
            }
            catch (Exception e)
            {
                AddError(
                    instance,
                    message: $"Closing the run failed: {e.GetBaseException().Message}"
                );
            }
        }

        // Starts the run's time limit from the request. When the limit passes the run stops as timed out; disposing
        // the returned timer before that cancels it.
        private static CancellationTokenSource NewTimeout(HarnessRun instance)
        {
            var minutes = instance.Request.TimeoutMinutes;

            // A limit of 0 or less means none: return a timer that never fires.
            if (minutes <= 0)
            {
                return new CancellationTokenSource();
            }

            var timer = new CancellationTokenSource(delay: TimeSpan.FromMinutes(minutes));
            timer.Token.Register(callback: () => instance.Stop(status: HarnessRunStatuses.TimedOut));

            return timer;
        }

        // Writes one event to the stream; a closed stream drops it, which happens only after the run ended.
        private static void Publish(HarnessRun instance, string kind, string text)
        {
            var runEvent = new HarnessRunEventModel
            {
                Kind = kind,
                RunId = instance.Id,
                Text = text
            };
            instance._events.Writer.TryWrite(item: runEvent);
        }

        // Reads standard error into a short buffer, so a failed run can report what the harness printed.
        private static async Task ReadErrorAsync(Process process, RunState state)
        {
            string line;
            while ((line = await process.StandardError.ReadLineAsync().ConfigureAwait(false)) is not null)
            {
                if (state.ErrorText.Length < ErrorTextLimit)
                {
                    state.ErrorText.AppendLine(value: line);
                }
            }
        }

        // Copies the Hermes base home's key file into the run's home and returns the base configuration text, which
        // the launch extends with the run's tool servers. A base home without a configuration yields an empty one.
        private static string ReadHermesBase(string baseHome, string hermesHome)
        {
            Directory.CreateDirectory(path: hermesHome);

            // Copy the keys, so the run's provider reads the same credentials as the base home.
            var keysPath = Path.Combine(baseHome, ".env");
            if (File.Exists(path: keysPath))
            {
                File.Copy(
                    sourceFileName: keysPath,
                    destFileName: Path.Combine(hermesHome, ".env"),
                    overwrite: true
                );
            }

            // Return the base configuration for the launch to extend.
            var configurationPath = Path.Combine(baseHome, "config.yaml");

            return File.Exists(path: configurationPath)
                ? File.ReadAllText(path: configurationPath)
                : string.Empty;
        }

        // Reads standard output line by line into events until the process closes it. A stop kills the process tree,
        // which closes the output and ends the loop.
        private static async Task ReadOutputAsync(
            HarnessRun instance,
            Process process,
            RunState state
        )
        {
            // Kill the whole tree on a stop, so wrapper launchers and their children end too.
            using var registration = instance._stop.Token.Register(callback: () =>
            {
                try
                {
                    process.Kill(entireProcessTree: true);
                }
                catch (Exception)
                {
                    // The process already exited; the read loop ends on its own.
                }
            });

            // Turn every line into events; plain diagnostics yield none.
            string line;
            while ((line = await process.StandardOutput.ReadLineAsync().ConfigureAwait(false)) is not null)
            {
                var outputEvents = HarnessOutputReader.ConvertFromOutputLine(
                    type: instance.Harness.Type,
                    line
                );
                foreach (var outputEvent in outputEvents)
                {
                    Apply(instance, outputEvent, state);
                }
            }
        }

        // Cleans up after the run: stops a Hermes gateway and deletes the run's folders. Best effort throughout, so
        // cleanup never hides the run's own outcome.
        private static async Task RemoveRunAsync(HarnessRun instance)
        {
            // Stop the background gateway Hermes started for the run's home; a process-tree kill does not reach it.
            var hermesHome = Path.Combine(instance.RootFolder, HermesFolderName);
            var isHermes = instance.Harness.Type == HarnessTypes.Hermes && Directory.Exists(path: hermesHome);
            if (isHermes)
            {
                var environment = new Dictionary<string, string>(instance.Harness.Environment ?? [])
                {
                    ["HERMES_HOME"] = hermesHome
                };
                await InvokeCleanupAsync(
                    executable: instance.Executable,
                    arguments: ["gateway", "stop"],
                    environment
                )
                    .ConfigureAwait(false);
            }

            // Delete every file of the run; a file a just-ended process still holds is retried, then left behind.
            for (var attempt = 1; attempt <= RemoveAttempts && Directory.Exists(path: instance.RootFolder); attempt++)
            {
                try
                {
                    Directory.Delete(path: instance.RootFolder, recursive: true);
                }
                catch (Exception) when (attempt < RemoveAttempts)
                {
                    await Task.Delay(millisecondsDelay: 500).ConfigureAwait(false);
                }
                catch (Exception)
                {
                    // Give up quietly; the folder sits under the system temporary folder.
                }
            }
        }

        // Settles the final answer before cleanup: the answer the result event carried, else the file a harness such
        // as Codex wrote, else the last text the agent wrote.
        private static void ResolveFinalMessage(RunState state)
        {
            if (!string.IsNullOrEmpty(state.FinalMessage))
            {
                return;
            }

            // Read the final-answer file while the run folder still exists.
            var isFileWritten = state.FinalMessagePath is not null && File.Exists(path: state.FinalMessagePath);
            state.FinalMessage = isFileWritten
                ? File.ReadAllText(path: state.FinalMessagePath)
                : state.LastText ?? string.Empty;
        }

        // Decides how the run ended: a stop or time-out wins, then a failing result or exit code, then success.
        private static string ResolveStatus(string stopStatus, RunState state)
        {
            if (stopStatus is not null)
            {
                return stopStatus;
            }

            var isFailed = state.ExitCode is null || state.ExitCode != 0 || state.IsResultError;

            return isFailed
                ? HarnessRunStatuses.Failed
                : HarnessRunStatuses.Completed;
        }

        // Resolves the Hermes base home: the harness environment's HERMES_HOME, else the Hub's own, else the default
        // Hermes home of the account the Hub runs under.
        private static string ResolveHermesBaseHome(HarnessDefinitionModel harness)
        {
            var requested = harness.Environment?.GetValueOrDefault(key: "HERMES_HOME");
            if (!string.IsNullOrWhiteSpace(requested))
            {
                return requested;
            }

            var hubHome = System.Environment.GetEnvironmentVariable(variable: "HERMES_HOME");
            if (!string.IsNullOrWhiteSpace(hubHome))
            {
                return hubHome;
            }

            var profile = System.Environment.GetFolderPath(folder: System.Environment.SpecialFolder.UserProfile);

            return Path.Combine(profile, ".hermes");
        }

        // Prepares the run folders and the launch, writes the launch files, and starts the harness with the brief on
        // standard input, which is closed at once so the harness reads one prompt and works on it. Throws when the
        // launch is invalid or the executable cannot be started; the caller ends the run as failed.
        private static Process StartProcess(
            HarnessRun instance,
            Dictionary<string,
            string> toolServers,
            RunState state
        )
        {
            // Create the work folder the agent uses and, for Hermes, the run's own home beside it.
            var workFolder = Path.Combine(instance.RootFolder, WorkFolderName);
            var hermesHome = Path.Combine(instance.RootFolder, HermesFolderName);
            Directory.CreateDirectory(path: workFolder);
            state.FinalMessagePath = Path.Combine(
                workFolder,
                HarnessCommandLine.FinalMessageFileName
            );

            // Copy the Hermes base home's keys into the run's home; its configuration is merged by the launch.
            var isHermes = instance.Harness.Type == HarnessTypes.Hermes;
            var baseHome = isHermes
                ? ResolveHermesBaseHome(harness: instance.Harness)
                : string.Empty;
            var baseConfiguration = isHermes
                ? ReadHermesBase(baseHome, hermesHome)
                : string.Empty;

            // Build the launch and write its files, so the tool-server configuration exists before the process starts.
            var launch = HarnessCommandLine.NewLaunch(options: new HarnessLaunchOptions
            {
                Harness = instance.Harness,
                HermesBaseConfiguration = baseConfiguration,
                HermesBaseHome = baseHome,
                HermesHome = hermesHome,
                RunFolder = workFolder,
                ToolServers = toolServers
            });
            foreach (var (path, text) in launch.Files)
            {
                Directory.CreateDirectory(path: Path.GetDirectoryName(path));
                File.WriteAllText(path, contents: text, encoding: Utf8);
            }

            // Start the harness in its work folder with redirected streams and the launch environment.
            var startInfo = new ProcessStartInfo(fileName: instance.Executable)
            {
                CreateNoWindow = true,
                RedirectStandardError = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                StandardErrorEncoding = Utf8,
                StandardInputEncoding = Utf8,
                StandardOutputEncoding = Utf8,
                UseShellExecute = false,
                WorkingDirectory = workFolder
            };
            foreach (var argument in launch.Arguments)
            {
                startInfo.ArgumentList.Add(item: argument);
            }

            foreach (var (name, value) in launch.Environment)
            {
                startInfo.Environment[name] = value;
            }

            var process = Process.Start(startInfo);

            // Hand the brief over and close the input, so the harness starts working at once.
            var recorderNames = instance.Recorders.Select(selector: recorder => recorder.Name).ToArray();
            var brief = HarnessBrief.GetBriefText(
                prompt: instance.Request.Prompt,
                recorders: recorderNames,
                runFolder: workFolder
            );
            process.StandardInput.Write(value: brief);
            process.StandardInput.Close();

            return process;
        }

        #endregion

        #region *** Nested Types ***

        // Holds what the run loop learns while the process runs: the exit code, the final answer, and the failure
        // signals the status is decided from. Owned by one run loop, so it needs no locking.
        private sealed class RunState
        {
            // The standard-error text kept for a failed run, bounded by the error text limit.
            public StringBuilder ErrorText { get; } = new();

            // The exit code, or null when the process never started or was stopped before it ended on its own.
            public int? ExitCode { get; set; }

            // The agent's final answer: from the result event, the final-answer file, or the last text.
            public string FinalMessage { get; set; }

            // Where Codex writes its final answer; set once the work folder exists.
            public string FinalMessagePath { get; set; }

            // Whether the result event reported a failure.
            public bool IsResultError { get; set; }

            // The last text line the agent wrote, used as the answer when nothing better arrived.
            public string LastText { get; set; }
        }

        #endregion
    }
}
