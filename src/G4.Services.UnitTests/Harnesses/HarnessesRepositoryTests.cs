using G4.Services.Domain.V4.Harnesses;
using G4.Services.Domain.V4.Recordings;
using G4.Services.Domain.V4.Repositories;

using Microsoft.Extensions.Configuration;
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
        // A fake Claude harness that reads the brief and answers at once with an init and a successful result.
        private const string AnsweringScript =
            "@echo off\r\n" +
            "findstr \"^\" >nul\r\n" +
            "echo {\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"s-1\",\"tools\":[],\"skills\":[],\"mcp_servers\":[]}\r\n" +
            "echo {\"type\":\"result\",\"result\":\"done\",\"is_error\":false}\r\n";

        // A fake Claude harness that reads the brief and then waits about a minute, long enough to be stopped.
        private const string WaitingScript =
            "@echo off\r\n" +
            "findstr \"^\" >nul\r\n" +
            "ping -n 60 127.0.0.1 >nul\r\n";

        // Bounds every wait on a run in these tests, so a broken run fails the test instead of hanging it.
        private static readonly TimeSpan RunTimeout = TimeSpan.FromSeconds(seconds: 30);

        [TestMethod(DisplayName = "Verify that only harnesses with a valid name, a known type, and an executable are " +
            "configured, and that names resolve without regard to case.")]
        public void ConfiguredHarnessesTest()
        {
            // Arrange: one valid harness, one of an unknown type, one without an executable, and a repeated name.
            var configuration = NewConfiguration(
                ("G4:Harnesses:0:Name", "claude-main"),
                ("G4:Harnesses:0:Type", "Claude"),
                ("G4:Harnesses:0:Executable", "claude.exe"),
                ("G4:Harnesses:0:Models:0", "opus"),
                ("G4:Harnesses:1:Name", "copilot"),
                ("G4:Harnesses:1:Type", "copilot"),
                ("G4:Harnesses:1:Executable", "copilot.exe"),
                ("G4:Harnesses:2:Name", "hermes"),
                ("G4:Harnesses:2:Type", "hermes"),
                ("G4:Harnesses:3:Name", "CLAUDE-MAIN"),
                ("G4:Harnesses:3:Type", "codex"),
                ("G4:Harnesses:3:Executable", "codex.exe")
            );

            // Act: build the repository, which reads the harnesses once.
            var subject = new HarnessesRepository(recorders: new FakeRecorders(), configuration);
            var harnesses = subject.GetHarnesses();

            // Assert: only the first valid entry is configured, with its type normalized and its models listed.
            Assert.HasCount(expected: 1, collection: harnesses);
            Assert.AreEqual(expected: "claude", actual: harnesses[0].Type);
            CollectionAssert.AreEqual(expected: new[] { "opus" }, actual: harnesses[0].Models);

            // Assert: the name resolves without regard to case.
            Assert.IsTrue(
                condition: subject.TryGetHarness(name: "Claude-Main", harness: out var harness)
            );
            Assert.AreEqual(expected: "claude.exe", actual: harness.Executable);
        }

        [TestMethod(DisplayName = "Verify that a run without a prompt, with an unknown recorder, or recording without " +
            "authentication is refused before anything starts.")]
        #region *** Data Set ***
        [DataRow("", "", false)]
        [DataRow("Record the login.", "ghost", true)]
        [DataRow("Record the login.", "desk", false)]
        #endregion
        public void StartRunRejectsInvalidRequestTest(
            string prompt,
            string recorder,
            bool hasAuthentication
        )
        {
            // Arrange: a repository with the desk recorder registered.
            var subject = new HarnessesRepository(
                recorders: new FakeRecorders(),
                configuration: NewConfiguration()
            );
            var request = NewRequest(prompt, recorder, hasAuthentication);

            // Act and assert: the request is refused with an argument error.
            Assert.ThrowsExactly<ArgumentException>(action: () => subject.StartRun(
                harness: NewHarness(scriptPath: "unused.cmd"),
                request,
                hubUrl: "http://localhost:1"
            ));
        }

        [TestMethod(DisplayName = "Verify that a run streams the harness events, ends with a completed result, and " +
            "removes its folder and its table entry.")]
        public async Task CompletedRunTestAsync()
        {
            // Arrange: a fake harness that answers at once.
            var scriptFolder = NewScriptFolder();
            try
            {
                var scriptPath = WriteScript(scriptFolder, text: AnsweringScript);
                var subject = new HarnessesRepository(
                    recorders: new FakeRecorders(),
                    configuration: NewConfiguration()
                );

                // Act: start a session run and collect every event until the stream closes.
                using var run = subject.StartRun(
                    harness: NewHarness(scriptPath),
                    request: NewRequest(
                        prompt: "Say done.",
                        recorder: "",
                        hasAuthentication: false
                    ),
                    hubUrl: "http://localhost:1"
                );
                var kinds = await ReadEventKindsAsync(run);
                var result = await run.Completion.WaitAsync(timeout: RunTimeout);

                // Assert: the events run from the start to the completed event, which comes last.
                CollectionAssert.AreEqual(
                    expected: new[] { "run", "session", "ready", "result", "completed" },
                    actual: kinds
                );

                // Assert: the result reports success with the agent's answer.
                Assert.AreEqual(expected: HarnessRunStatuses.Completed, actual: result.Status);
                Assert.AreEqual(expected: "done", actual: result.FinalMessage);
                Assert.AreEqual(expected: 0, actual: result.ExitCode);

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

        [TestMethod(DisplayName = "Verify that a recording run applies its own recording settings, keeps the recorder " +
            "busy, and stops and keeps an open recording when the run is stopped.")]
        public async Task StoppedRecordingRunTestAsync()
        {
            // Arrange: a fake harness that waits, and a fake recorder leg that answers starts and stops.
            var scriptFolder = NewScriptFolder();
            try
            {
                var scriptPath = WriteScript(scriptFolder, text: WaitingScript);
                var recorders = new FakeRecorders();
                var subject = new HarnessesRepository(recorders, configuration: NewConfiguration());
                using var run = subject.StartRun(
                    harness: NewHarness(scriptPath),
                    request: NewRequest(
                        prompt: "Record the login.",
                        recorder: "desk",
                        hasAuthentication: true
                    ),
                    hubUrl: "http://localhost:1"
                );

                // Act: start a recording through the run's route with settings the agent made up.
                var startRequest = NewToolCall(toolName: "g4.StartRecording", arguments: new JsonObject
                {
                    ["settings"] = new JsonObject { ["authentication"] = new JsonObject { ["token"] = "made-up" } }
                });
                await subject.InvokeMcpAsync(
                    run,
                    request: startRequest,
                    cancellationToken: CancellationToken.None
                );

                // Assert: the recorder received the run's token, never the agent's.
                var forwardedToken = recorders.Calls[0]["params"]["arguments"]["settings"]["authentication"]["token"];
                Assert.AreEqual(expected: "run-token", actual: forwardedToken.GetValue<string>());

                // Assert: the recorder serves one run at a time.
                Assert.ThrowsExactly<InvalidOperationException>(action: () => subject.StartRun(
                    harness: NewHarness(scriptPath),
                    request: NewRequest(
                        prompt: "Record again.",
                        recorder: "desk",
                        hasAuthentication: true
                    ),
                    hubUrl: "http://localhost:1"
                ));

                // Act: stop the run and wait for its result.
                var isStopped = subject.StopRun(id: run.Id);
                var result = await run.Completion.WaitAsync(timeout: RunTimeout);

                // Assert: the run ended as stopped, and the open recording was stopped and kept.
                Assert.IsTrue(condition: isStopped);
                Assert.AreEqual(expected: HarnessRunStatuses.Stopped, actual: result.Status);
                Assert.IsNull(value: result.ExitCode);
                Assert.HasCount(expected: 1, collection: result.Flows);
                Assert.AreEqual(expected: "rec-1", actual: result.Flows[0].RecordingId);
                Assert.AreEqual(
                    expected: "flow-of-rec-1",
                    actual: result.Flows[0].Flow["name"].GetValue<string>()
                );
                Assert.AreEqual(
                    expected: "g4.StopRecording",
                    actual: recorders.Calls[^1]["params"]["name"].GetValue<string>()
                );
            }
            finally
            {
                // Cleanup: remove the fake harness script.
                Directory.Delete(path: scriptFolder, recursive: true);
            }
        }

        // Builds a configuration from key-value pairs.
        private static IConfiguration NewConfiguration(params (string Key, string Value)[] values)
        {
            var data = values.Select(selector: item => KeyValuePair.Create(item.Key, item.Value));

            return new ConfigurationBuilder()
                .AddInMemoryCollection(initialData: data)
                .Build();
        }

        // Builds a Claude harness that runs a fake script.
        private static HarnessDefinitionModel NewHarness(string scriptPath)
        {
            return new HarnessDefinitionModel { Executable = scriptPath, Name = "fake", Type = HarnessTypes.Claude };
        }

        // Builds a run request; a recording request carries the run's own token.
        private static HarnessRunRequestModel NewRequest(
            string prompt,
            string recorder,
            bool hasAuthentication
        )
        {
            var authentication = hasAuthentication
                ? new RecordingAuthenticationModel { Token = "run-token" }
                : null;

            return new HarnessRunRequestModel
            {
                Prompt = prompt,
                Recorder = recorder,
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

        // Writes the fake harness script into its folder and returns its path.
        private static string WriteScript(string scriptFolder, string text)
        {
            var scriptPath = Path.Combine(scriptFolder, "harness.cmd");
            File.WriteAllText(path: scriptPath, contents: text);

            return scriptPath;
        }

        // Stands in for the recorder leg: the desk recorder is registered, a start returns recording rec-1, and a stop
        // returns a small flow. Every forwarded request is kept in call order.
        private sealed class FakeRecorders : IRecordersRepository
        {
            // The requests forwarded to the recorder, in call order.
            public List<JsonObject> Calls { get; } = [];

            public IReadOnlyList<RecorderEndpointModel> GetRecorders()
            {
                return [NewDesk()];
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
                    Calls.Add(item: request.DeepClone().AsObject());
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
                // Only the desk recorder is registered.
                var isDesk = string.Equals(
                    a: name,
                    b: "desk",
                    comparisonType: StringComparison.OrdinalIgnoreCase
                );
                recorder = isDesk
                    ? NewDesk()
                    : null;

                return isDesk;
            }

            // Builds the desk recorder entry.
            private static RecorderEndpointModel NewDesk()
            {
                return new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" };
            }
        }
    }
}
