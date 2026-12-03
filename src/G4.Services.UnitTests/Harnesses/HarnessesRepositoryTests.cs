using G4.Services.Domain.V4.Harnesses;
using G4.Services.Domain.V4.Recordings;
using G4.Services.Domain.V4.Repositories;

using Microsoft.VisualStudio.TestTools.UnitTesting;

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.UnitTests.Harnesses
{
    [TestClass]
    [TestCategory("Harnesses")]
    [TestCategory("UnitTest")]
    public sealed class HarnessesRepositoryTests
    {
        // A fake Claude harness that reads the brief and answers at once with an init and a successful result whose
        // answer is the G4_TEST_ANSWER environment value, so a test sees the request environment reach the process.
        private const string AnsweringScript =
            "@echo off\r\n" +
            "findstr \"^\" >nul\r\n" +
            "echo {\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"s-1\",\"tools\":[],\"skills\":[],\"mcp_servers\":[]}\r\n" +
            "echo {\"type\":\"result\",\"result\":\"%G4_TEST_ANSWER%\",\"is_error\":false}\r\n";

        // A fake Claude harness that reads the brief and then waits about a minute, long enough to be stopped.
        private const string WaitingScript =
            "@echo off\r\n" +
            "findstr \"^\" >nul\r\n" +
            "ping -n 60 127.0.0.1 >nul\r\n";

        // Bounds every wait on a run in these tests, so a broken run fails the test instead of hanging it.
        private static readonly TimeSpan RunTimeout = TimeSpan.FromSeconds(seconds: 30);

        [TestMethod(DisplayName = "Verify that the harness types are listed in name order.")]
        public void GetHarnessTypesTest()
        {
            // Act: list the types.
            var types = new HarnessesRepository(recorders: new FakeRecorders()).GetHarnessTypes();

            // Assert: all four types, in name order.
            CollectionAssert.AreEqual(
                expected: new[] { "claude", "codex", "hermes", "opencode" },
                actual: types.ToArray()
            );
        }

        [TestMethod(DisplayName = "Verify that a run with an unknown harness type, without a prompt, with an unknown or " +
            "repeated recorder, recording without authentication, or with an executable that cannot be found is refused " +
            "before anything starts.")]
        #region *** Data Set ***
        [DataRow("copilot", "Record the login.", "", false, "")]
        [DataRow("claude", "", "", false, "")]
        [DataRow("claude", "Record the login.", "ghost", true, "")]
        [DataRow("claude", "Record the login.", "desk", false, "")]
        [DataRow("claude", "Record the login.", "desk,DESK", true, "")]
        [DataRow("claude", "Record the login.", "", false, @"C:\g4-missing\claude.exe")]
        [DataRow("claude", "Record the login.", "", false, "g4-no-such-harness")]
        #endregion
        public void StartRunRejectsInvalidRequestTest(
            string type,
            string prompt,
            string recorders,
            bool hasAuthentication,
            string executable
        )
        {
            // Arrange: a repository with the desk and lab recorders registered.
            var subject = new HarnessesRepository(recorders: new FakeRecorders());
            var request = NewRequest(
                executable,
                prompt,
                recorders,
                hasAuthentication
            );
            request.Harness.Type = type;

            // Act and assert: the request is refused with an argument error.
            Assert.ThrowsExactly<ArgumentException>(action: () => subject.StartRun(
                request,
                hubUrl: "http://localhost:1"
            ));
        }

        [TestMethod(DisplayName = "Verify that a run streams the harness events, passes the request environment to the " +
            "process, ends with a completed result, and removes its folder and its table entry.")]
        public async Task CompletedRunTestAsync()
        {
            // Arrange: a fake harness that answers at once with the value of its environment.
            var scriptFolder = NewScriptFolder();
            try
            {
                var scriptPath = WriteScript(
                    scriptFolder,
                    fileName: "harness.cmd",
                    text: AnsweringScript
                );
                var subject = new HarnessesRepository(recorders: new FakeRecorders());
                var request = NewRequest(
                    executable: scriptPath,
                    prompt: "Say done.",
                    recorders: "",
                    hasAuthentication: false
                );
                request.Harness.Environment = new Dictionary<string, string> { ["G4_TEST_ANSWER"] = "done" };

                // Act: start a session run and collect every event until the stream closes.
                using var run = subject.StartRun(request, hubUrl: "http://localhost:1");
                var kinds = await ReadEventKindsAsync(run);
                var result = await run.Completion.WaitAsync(timeout: RunTimeout);

                // Assert: the events run from the start to the completed event, which comes last.
                CollectionAssert.AreEqual(
                    expected: new[] { "run", "session", "ready", "result", "completed" },
                    actual: kinds
                );

                // Assert: the result reports success with the answer the environment carried, and names the type.
                Assert.AreEqual(expected: HarnessRunStatuses.Completed, actual: result.Status);
                Assert.AreEqual(expected: "done", actual: result.FinalMessage);
                Assert.AreEqual(expected: 0, actual: result.ExitCode);
                Assert.AreEqual(expected: HarnessTypes.Claude, actual: result.Harness);

                // Assert: nothing is kept after the run: no folder and no table entry.
                Assert.IsFalse(condition: Directory.Exists(path: run.RootFolder));
                Assert.IsTrue(condition: await WaitForRemovalAsync(subject, runId: run.Id));
            }
            finally
            {
                // Cleanup: remove the fake harness script.
                Directory.Delete(path: scriptFolder, recursive: true);
            }
        }

        [TestMethod(DisplayName = "Verify that a harness without an executable runs the type's own command from the " +
            "PATH.")]
        public async Task PathExecutableTestAsync()
        {
            // Arrange: a fake claude command in a folder placed first on the PATH, and a request without an executable.
            var scriptFolder = NewScriptFolder();
            var path = Environment.GetEnvironmentVariable(variable: "PATH");
            try
            {
                var scriptPath = WriteScript(
                    scriptFolder,
                    fileName: "claude.cmd",
                    text: AnsweringScript
                );
                Environment.SetEnvironmentVariable(
                    variable: "PATH",
                    value: scriptFolder + Path.PathSeparator + path
                );
                var subject = new HarnessesRepository(recorders: new FakeRecorders());
                var request = NewRequest(
                    executable: "",
                    prompt: "Say done.",
                    recorders: "",
                    hasAuthentication: false
                );

                // Act: start the run and wait for its result.
                using var run = subject.StartRun(request, hubUrl: "http://localhost:1");
                var result = await run.Completion.WaitAsync(timeout: RunTimeout);

                // Assert: the run started the command found on the PATH and completed.
                Assert.AreEqual(
                    expected: Path.GetFullPath(path: scriptPath),
                    actual: Path.GetFullPath(path: run.Executable),
                    ignoreCase: true
                );
                Assert.AreEqual(expected: HarnessRunStatuses.Completed, actual: result.Status);
            }
            finally
            {
                // Cleanup: restore the PATH and remove the fake command.
                Environment.SetEnvironmentVariable(variable: "PATH", value: path);
                Directory.Delete(path: scriptFolder, recursive: true);
            }
        }

        [TestMethod(DisplayName = "Verify that a run with two recorders routes each recorder by name, applies its own " +
            "recording settings, keeps both recorders busy, and stops and keeps an open recording when stopped.")]
        public async Task StoppedRecordingRunTestAsync()
        {
            // Arrange: a fake harness that waits, and a fake recorder leg that answers starts and stops.
            var scriptFolder = NewScriptFolder();
            try
            {
                var scriptPath = WriteScript(
                    scriptFolder,
                    fileName: "harness.cmd",
                    text: WaitingScript
                );
                var recorders = new FakeRecorders();
                var subject = new HarnessesRepository(recorders);
                using var run = subject.StartRun(
                    request: NewRequest(
                        executable: scriptPath,
                        prompt: "Record the login.",
                        recorders: "desk,lab",
                        hasAuthentication: true
                    ),
                    hubUrl: "http://localhost:1"
                );

                // Act: start a recording on the lab route with settings the agent made up.
                var startRequest = NewToolCall(toolName: "g4.StartRecording", arguments: new JsonObject
                {
                    ["settings"] = new JsonObject { ["authentication"] = new JsonObject { ["token"] = "made-up" } }
                });
                await subject.InvokeMcpAsync(
                    run,
                    recorder: "lab",
                    request: startRequest,
                    cancellationToken: CancellationToken.None
                );

                // Assert: the lab recorder received the run's token, never the agent's.
                var forwardedToken = recorders.Calls[0].Request["params"]["arguments"]["settings"]["authentication"]["token"];
                Assert.AreEqual(expected: "lab", actual: recorders.Calls[0].Recorder);
                Assert.AreEqual(expected: "run-token", actual: forwardedToken.GetValue<string>());

                // Assert: a recorder the run does not record with has no route.
                await Assert.ThrowsExactlyAsync<ArgumentException>(action: () => subject.InvokeMcpAsync(
                    run,
                    recorder: "ghost",
                    request: startRequest,
                    cancellationToken: CancellationToken.None
                ));

                // Assert: each recorder serves one run at a time.
                Assert.ThrowsExactly<InvalidOperationException>(action: () => subject.StartRun(
                    request: NewRequest(
                        executable: scriptPath,
                        prompt: "Record again.",
                        recorders: "desk",
                        hasAuthentication: true
                    ),
                    hubUrl: "http://localhost:1"
                ));

                // Act: stop the run and wait for its result.
                var isStopped = subject.StopRun(id: run.Id);
                var result = await run.Completion.WaitAsync(timeout: RunTimeout);

                // Assert: the run ended as stopped, and the open recording was stopped on its recorder and kept.
                Assert.IsTrue(condition: isStopped);
                Assert.AreEqual(expected: HarnessRunStatuses.Stopped, actual: result.Status);
                Assert.IsNull(value: result.ExitCode);
                Assert.HasCount(expected: 1, collection: result.Flows);
                Assert.AreEqual(expected: "rec-1", actual: result.Flows[0].RecordingId);
                Assert.AreEqual(expected: "lab", actual: result.Flows[0].Recorder);
                Assert.AreEqual(
                    expected: "flow-of-rec-1",
                    actual: result.Flows[0].Flow["name"].GetValue<string>()
                );
                Assert.AreEqual(expected: "lab", actual: recorders.Calls[^1].Recorder);
                Assert.AreEqual(
                    expected: "g4.StopRecording",
                    actual: recorders.Calls[^1].Request["params"]["name"].GetValue<string>()
                );
            }
            finally
            {
                // Cleanup: remove the fake harness script.
                Directory.Delete(path: scriptFolder, recursive: true);
            }
        }

        // Builds a Claude run request; the recorders are comma separated, and a recording request carries the run's
        // own token.
        private static HarnessRunRequestModel NewRequest(
            string executable,
            string prompt,
            string recorders,
            bool hasAuthentication
        )
        {
            var authentication = hasAuthentication
                ? new RecordingAuthenticationModel { Token = "run-token" }
                : null;
            var splitOptions = StringSplitOptions.RemoveEmptyEntries;

            return new HarnessRunRequestModel
            {
                Harness = new HarnessDefinitionModel { Executable = executable, Type = HarnessTypes.Claude },
                Prompt = prompt,
                Recorders = recorders.Split(separator: ',', options: splitOptions),
                Recording = new RecordingSettingsModel { Authentication = authentication }
            };
        }

        // Creates an empty folder for the fake harness script of one test.
        private static string NewScriptFolder()
        {
            var folder = Path.Combine(
                Path.GetTempPath(),
                "g4-harness-tests",
                Guid.NewGuid().ToString(format: "N")
            );
            Directory.CreateDirectory(path: folder);

            return folder;
        }

        // Builds a JSON-RPC tool call as a harness sends it.
        private static JsonObject NewToolCall(string toolName, JsonObject arguments)
        {
            return new JsonObject
            {
                ["jsonrpc"] = "2.0",
                ["id"] = 1,
                ["method"] = "tools/call",
                ["params"] = new JsonObject { ["name"] = toolName, ["arguments"] = arguments }
            };
        }

        // Reads every event kind of a run until its stream closes.
        private static async Task<string[]> ReadEventKindsAsync(HarnessRun run)
        {
            using var timeout = new CancellationTokenSource(delay: RunTimeout);
            var kinds = new List<string>();
            await foreach (var runEvent in run.Events.ReadAllAsync(cancellationToken: timeout.Token))
            {
                kinds.Add(item: runEvent.Kind);
            }

            return [.. kinds];
        }

        // Waits until the repository dropped an ended run from its table; the removal runs right after completion.
        private static async Task<bool> WaitForRemovalAsync(
            HarnessesRepository subject,
            string runId
        )
        {
            for (var attempt = 0; attempt < 50; attempt++)
            {
                if (!subject.TryGetRun(id: runId, run: out _))
                {
                    return true;
                }

                await Task.Delay(millisecondsDelay: 100);
            }

            return false;
        }

        // Writes a fake harness script into its folder and returns its path.
        private static string WriteScript(
            string scriptFolder,
            string fileName,
            string text
        )
        {
            var scriptPath = Path.Combine(scriptFolder, fileName);
            File.WriteAllText(path: scriptPath, contents: text);

            return scriptPath;
        }

        // Stands in for the recorder leg: the desk and lab recorders are registered, a start returns recording rec-1,
        // and a stop returns a small flow. Every forwarded request is kept in call order with its recorder name.
        private sealed class FakeRecorders : IRecordersRepository
        {
            // The names the fake registry knows.
            private static readonly string[] Names = ["desk", "lab"];

            // The requests forwarded to the recorders, in call order.
            public List<(string Recorder, JsonObject Request)> Calls { get; } = [];

            public IReadOnlyList<RecorderEndpointModel> GetRecorders()
            {
                return [.. Names.Select(selector: NewRecorder)];
            }

            public Task<JsonNode> InvokeAsync(
                RecorderEndpointModel recorder,
                JsonObject request,
                CancellationToken cancellationToken
            )
            {
                // Keep the request, then answer like the leg: a start returns its id, a stop returns the flow.
                lock (Calls)
                {
                    Calls.Add(item: (recorder.Name, request.DeepClone().AsObject()));
                }

                var toolName = request["params"]?["name"]?.GetValue<string>();
                var content = toolName == "g4.StartRecording"
                    ? new JsonObject { ["id"] = "rec-1" }
                    : new JsonObject { ["name"] = "flow-of-rec-1" };
                JsonNode response = new JsonObject
                {
                    ["jsonrpc"] = "2.0",
                    ["id"] = request["id"]?.DeepClone(),
                    ["result"] = new JsonObject { ["structuredContent"] = content }
                };

                return Task.FromResult(result: response);
            }

            public bool RemoveRecorder(string name)
            {
                return false;
            }

            public RecorderEndpointModel SetRecorder(RecorderEndpointModel recorder)
            {
                return recorder;
            }

            public bool TryGetRecorder(string name, out RecorderEndpointModel recorder)
            {
                // Only the desk and lab recorders are registered, without regard to case.
                var match = Names.FirstOrDefault(predicate: item => string.Equals(
                    a: item,
                    b: name,
                    comparisonType: StringComparison.OrdinalIgnoreCase
                ));
                recorder = match is null
                    ? null
                    : NewRecorder(name: match);

                return recorder is not null;
            }

            // Builds a registry entry for one fake recorder.
            private static RecorderEndpointModel NewRecorder(string name)
            {
                return new RecorderEndpointModel { BaseUrl = $"http://{name}:9955", Kind = "uia", Name = name };
            }
        }
    }
}
