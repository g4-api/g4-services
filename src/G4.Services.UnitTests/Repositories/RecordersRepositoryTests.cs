using G4.Services.Domain.V4.Recordings;
using G4.Services.Domain.V4.Repositories;

using Microsoft.Extensions.Configuration;
using Microsoft.VisualStudio.TestTools.UnitTesting;

using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.UnitTests.Repositories
{
    [TestClass]
    [TestCategory("RecordersRepository")]
    [TestCategory("UnitTest")]
    public sealed class RecordersRepositoryTests
    {
        [TestMethod(DisplayName = "Verify that recorders listed in configuration are registered and an invalid entry is skipped.")]
        public void ConfiguredRecordersAreRegisteredTest()
        {
            // Arrange: list one valid recorder and one whose family the leg does not route to.
            var configuration = NewConfiguration(
                ("G4:Recorders:0:Name", "desk"),
                ("G4:Recorders:0:Kind", "uia"),
                ("G4:Recorders:0:BaseUrl", "http://machine-b:9955"),
                ("G4:Recorders:1:Name", "browser"),
                ("G4:Recorders:1:Kind", "firefox"),
                ("G4:Recorders:1:BaseUrl", "http://machine-b:9956"));

            // Act: build the repository, which seeds the registry once.
            var subject = new RecordersRepository(clientFactory: new FakeClientFactory(), recordings: new FakeRecordings(), configuration);

            // Assert: the valid entry is registered and the invalid one did not stop the Hub from starting.
            var recorders = subject.GetRecorders();
            Assert.HasCount(expected: 1, collection: recorders);
            Assert.AreEqual(expected: "desk", actual: recorders[0].Name);
            Assert.AreEqual(expected: "http://machine-b:9955", actual: recorders[0].BaseUrl);
        }

        [TestMethod(DisplayName = "Verify that registration stores a canonical entry and lookups ignore the case of the name.")]
        public void SetRecorderCanonicalEntryTest()
        {
            // Arrange: register with a mixed-case family and a trailing slash on the address.
            var subject = NewSubject(clientFactory: new FakeClientFactory(), recordings: new FakeRecordings());
            var recorder = new RecorderEndpointModel { BaseUrl = "http://Machine-B:9955/", Kind = "UIA", Name = "Desk" };

            // Act: register, then look the recorder up by a differently cased name and remove it.
            var stored = subject.SetRecorder(recorder);
            var isFound = subject.TryGetRecorder(name: "desk", recorder: out var found);
            var isRemoved = subject.RemoveRecorder(name: "DESK");
            var isRemovedAgain = subject.RemoveRecorder(name: "desk");

            // Assert: the family is lower case and the address is a bare origin.
            Assert.AreEqual(expected: "uia", actual: stored.Kind);
            Assert.AreEqual(expected: "http://machine-b:9955", actual: stored.BaseUrl);

            // Assert: names resolve without regard to case, and a second removal reports nothing to remove.
            Assert.IsTrue(condition: isFound);
            Assert.AreEqual(expected: "Desk", actual: found.Name);
            Assert.IsTrue(condition: isRemoved);
            Assert.IsFalse(condition: isRemovedAgain);
            Assert.IsFalse(condition: subject.TryGetRecorder(name: "desk", recorder: out _));
        }

        [TestMethod(DisplayName = "Verify that registration rejects an unsafe name, an unknown family, and an address that is not a bare origin.")]
        #region *** Data Set ***
        [DataRow("two words", "uia", "http://machine-b:9955")]
        [DataRow("desk", "firefox", "http://machine-b:9955")]
        [DataRow("desk", "uia", "http://machine-b:9955/api")]
        [DataRow("desk", "uia", "ftp://machine-b")]
        [DataRow("desk", "uia", "machine-b:9955")]
        #endregion
        public void SetRecorderRejectsInvalidEntryTest(string name, string kind, string baseUrl)
        {
            // Arrange: start from an empty registry so a rejected entry is observable as "nothing registered".
            var subject = NewSubject(clientFactory: new FakeClientFactory(), recordings: new FakeRecordings());
            var recorder = new RecorderEndpointModel { BaseUrl = baseUrl, Kind = kind, Name = name };

            // Act and Assert: the registration is refused as caller input and changes nothing.
            Assert.ThrowsExactly<ArgumentException>(action: () => subject.SetRecorder(recorder));
            Assert.IsEmpty(collection: subject.GetRecorders());
        }

        [TestMethod(DisplayName = "Verify that a screen tool call is forwarded unchanged to the recorder's own MCP endpoint.")]
        public async Task InvokeForwardsScreenToolTestAsync()
        {
            // Arrange: answer the forwarded call as a recorder does, and keep what the Hub sent.
            var clientFactory = new FakeClientFactory { ResponseBody = "{ \"jsonrpc\": \"2.0\", \"id\": 7, \"result\": { \"ok\": true } }" };
            var recordings = new FakeRecordings();
            var subject = NewSubject(clientFactory, recordings);
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" });
            var request = NewRequest(method: "tools/call", toolName: "g4.GetScreenshot", argumentsJson: "{ \"metricsOnly\": true }");

            // Act: route a screen tool call through the leg.
            var response = await subject.InvokeAsync(recorder, request, cancellationToken: CancellationToken.None);

            // Assert: the request reached the recorder family's MCP route with its body intact.
            Assert.AreEqual(expected: "http://machine-b:9955/api/v4/g4/recorders/uia/mcp", actual: clientFactory.RequestUrl);
            var sent = JsonNode.Parse(json: clientFactory.RequestBody);
            Assert.AreEqual(expected: "g4.GetScreenshot", actual: sent["params"]["name"].GetValue<string>());
            Assert.IsTrue(condition: sent["params"]["arguments"]["metricsOnly"].GetValue<bool>());

            // Assert: the recorder's response came back unchanged and no Hub recording was touched.
            Assert.IsTrue(condition: response["result"]["ok"].GetValue<bool>());
            Assert.IsEmpty(collection: recordings.Calls);
        }

        [TestMethod(DisplayName = "Verify that a notification is acknowledged without a response and without calling the recorder.")]
        public async Task InvokeNotificationTestAsync()
        {
            // Arrange: register a recorder and build the notification an MCP client sends after initialize.
            var clientFactory = new FakeClientFactory();
            var subject = NewSubject(clientFactory, recordings: new FakeRecordings());
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" });
            var request = new JsonObject { ["jsonrpc"] = "2.0", ["method"] = "notifications/initialized" };

            // Act: route the notification through the leg.
            var response = await subject.InvokeAsync(recorder, request, cancellationToken: CancellationToken.None);

            // Assert: a notification has no response, and the recorder keeps no session to notify.
            Assert.IsNull(value: response);
            Assert.IsNull(value: clientFactory.RequestUrl);
        }

        [TestMethod(DisplayName = "Verify that the recording tools of a UIA recorder run through the Hub's sessions on the registered address.")]
        public async Task InvokeUiaRecordingToolsTestAsync()
        {
            // Arrange: register a UIA recorder; the client's own recorder entry aims at another address on purpose.
            var clientFactory = new FakeClientFactory();
            var recordings = new FakeRecordings();
            var subject = NewSubject(clientFactory, recordings);
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" });
            var settingsJson =
                "{\n" +
                "    \"settings\": {\n" +
                "        \"authentication\": { \"token\": \"t\" },\n" +
                "        \"recorders\": [ { \"baseUrl\": \"http://elsewhere:1\", \"mode\": \"user32\" } ]\n" +
                "    }\n" +
                "}";
            var idJson = $"{{ \"id\": \"{FakeRecordings.SessionId}\" }}";

            // Act: start, read the status of, and stop a recording through the leg.
            var started = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StartRecording", settingsJson), CancellationToken.None);
            var status = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.GetRecordingStatus", idJson), CancellationToken.None);
            var stopped = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StopRecording", idJson), CancellationToken.None);

            // Assert: the session was started on the registered address with the client's capture options and a
            // default driver, never on the address the client sent.
            var entry = recordings.StartSettings.Recorders.Single();
            Assert.AreEqual(expected: "http://machine-b:9955", actual: entry.BaseUrl);
            Assert.IsTrue(condition: entry.Enabled);
            Assert.AreEqual(expected: "user32", actual: entry.Mode);
            Assert.AreEqual(expected: "UiaDriver", actual: entry.DriverParameters["driver"].ToString());

            // Assert: start and status return the session, and stop returns the flow, as structured tool results.
            Assert.AreEqual(expected: FakeRecordings.SessionId.ToString(), actual: started["result"]["structuredContent"]["id"].GetValue<string>());
            Assert.AreEqual(expected: FakeRecordings.SessionId.ToString(), actual: status["result"]["structuredContent"]["id"].GetValue<string>());
            Assert.AreEqual(expected: "recorded", actual: stopped["result"]["structuredContent"]["name"].GetValue<string>());
            Assert.AreEqual(expected: 7, actual: stopped["id"].GetValue<int>());

            // Assert: nothing was forwarded; the Hub ran all three tools itself.
            Assert.IsNull(value: clientFactory.RequestUrl);
            string[] expectedCalls = ["Start", "GetStatus", "Stop"];
            Assert.AreSequenceEqual(expected: expectedCalls, actual: recordings.Calls.ToArray());
        }

        [TestMethod(DisplayName = "Verify that expected recording failures come back as tool errors, not as protocol errors.")]
        public async Task InvokeUiaRecordingFailuresTestAsync()
        {
            // Arrange: refuse the start as a busy recorder does.
            var recordings = new FakeRecordings { StartFailure = new InvalidOperationException("A requested recorder endpoint is already recording.") };
            var subject = NewSubject(clientFactory: new FakeClientFactory(), recordings);
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" });

            // Act: start on the busy recorder, and stop an identifier that is not a session identifier.
            var started = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StartRecording", "{ \"settings\": {} }"), CancellationToken.None);
            var stopped = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StopRecording", "{ \"id\": \"nope\" }"), CancellationToken.None);

            // Assert: both are tool results flagged as errors, with the message the caller can act on.
            Assert.IsTrue(condition: started["result"]["isError"].GetValue<bool>());
            Assert.Contains(substring: "already recording", value: started["result"]["content"][0]["text"].GetValue<string>());
            Assert.IsTrue(condition: stopped["result"]["isError"].GetValue<bool>());
            Assert.Contains(substring: "'nope' was not found", value: stopped["result"]["content"][0]["text"].GetValue<string>());
            Assert.IsNull(value: stopped["error"]);
        }

        [TestMethod(DisplayName = "Verify that the recording tools of a SAP recorder run through the Hub's sessions with the SAP driver by default.")]
        public async Task InvokeSapRecordingToolsTestAsync()
        {
            // Arrange: register a SAP recorder; the client sends authentication and names no driver.
            var clientFactory = new FakeClientFactory();
            var recordings = new FakeRecordings();
            var subject = NewSubject(clientFactory, recordings);
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9957", Kind = "sap", Name = "sap" });
            var settingsJson = "{ \"settings\": { \"authentication\": { \"token\": \"t\" } } }";
            var idJson = $"{{ \"id\": \"{FakeRecordings.SessionId}\" }}";

            // Act: start and stop a recording through the leg.
            var started = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StartRecording", settingsJson), CancellationToken.None);
            var stopped = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StopRecording", idJson), CancellationToken.None);

            // Assert: the session was started on the registered address for the SAP driver, in standard mode.
            var entry = recordings.StartSettings.Recorders.Single();
            Assert.AreEqual(expected: "http://machine-b:9957", actual: entry.BaseUrl);
            Assert.AreEqual(expected: "SapDriver", actual: entry.DriverParameters["driver"].ToString());
            Assert.AreEqual(expected: "standard", actual: entry.Mode);

            // Assert: the Hub ran both tools itself, and stop returned the flow.
            Assert.AreEqual(expected: FakeRecordings.SessionId.ToString(), actual: started["result"]["structuredContent"]["id"].GetValue<string>());
            Assert.AreEqual(expected: "recorded", actual: stopped["result"]["structuredContent"]["name"].GetValue<string>());
            Assert.IsNull(value: clientFactory.RequestUrl);
        }

        [TestMethod(DisplayName = "Verify that every recorder family is registered and records for its own driver by default.")]
        [DataRow("android", "AndroidDriver")]
        [DataRow("chromium", "ChromeDriver")]
        [DataRow("sap", "SapDriver")]
        [DataRow("swing", "SwingDriver")]
        [DataRow("uia", "UiaDriver")]
        public async Task InvokeRecordingFamilyDriverTestAsync(string kind, string expectedDriver)
        {
            // Arrange: register a recorder of the family; the client names no driver.
            var clientFactory = new FakeClientFactory();
            var recordings = new FakeRecordings();
            var subject = NewSubject(clientFactory, recordings);
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9950", Kind = kind, Name = "any" });
            var settingsJson = "{ \"settings\": { \"authentication\": { \"token\": \"t\" } } }";

            // Act: start a recording through the leg.
            var started = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StartRecording", settingsJson), CancellationToken.None);

            // Assert: the Hub ran the session itself, for the driver of the recorder's family.
            Assert.AreEqual(expected: kind, actual: recorder.Kind);
            Assert.AreEqual(expected: expectedDriver, actual: recordings.StartSettings.Recorders.Single().DriverParameters["driver"].ToString());
            Assert.AreEqual(expected: FakeRecordings.SessionId.ToString(), actual: started["result"]["structuredContent"]["id"].GetValue<string>());
            Assert.IsNull(value: clientFactory.RequestUrl);
        }

        [TestMethod(DisplayName = "Verify that a start for the driver of another recorder family is refused as a tool error before a session starts.")]
        [DataRow("sap", "UiaDriver", "SapDriver")]
        [DataRow("uia", "SapDriver", "UiaDriver")]
        public async Task InvokeRecordingDriverMismatchTestAsync(string kind, string requestedDriver, string expectedDriver)
        {
            // Arrange: register a recorder and ask it to record for the driver of the other family.
            var recordings = new FakeRecordings();
            var subject = NewSubject(clientFactory: new FakeClientFactory(), recordings);
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9957", Kind = kind, Name = "desk" });
            var settingsJson =
                "{ \"settings\": { \"authentication\": { \"token\": \"t\" }, " +
                "\"recorders\": [ { \"driverParameters\": { \"driver\": \"" + requestedDriver + "\" } } ] } }";

            // Act: start through the leg.
            var started = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.StartRecording", settingsJson), CancellationToken.None);

            // Assert: the caller reads which driver the recorder records for, and no session was started.
            Assert.IsTrue(condition: started["result"]["isError"].GetValue<bool>());
            Assert.Contains(substring: $"records for {expectedDriver} only", value: started["result"]["content"][0]["text"].GetValue<string>());
            Assert.IsEmpty(collection: recordings.Calls);
        }

        [TestMethod(DisplayName = "Verify that the tool listing of a UIA recorder carries the Hub's recording tools once each.")]
        public async Task InvokeUiaToolsListTestAsync()
        {
            // Arrange: answer the listing as a recorder does, with a screen tool and its own start tool.
            var listing =
                "{\n" +
                "    \"jsonrpc\": \"2.0\",\n" +
                "    \"id\": 7,\n" +
                "    \"result\": {\n" +
                "        \"tools\": [\n" +
                "            { \"name\": \"g4.GetScreenshot\", \"description\": \"recorder screenshot\" },\n" +
                "            { \"name\": \"g4.StartRecording\", \"description\": \"recorder start\" }\n" +
                "        ]\n" +
                "    }\n" +
                "}";
            var subject = NewSubject(clientFactory: new FakeClientFactory { ResponseBody = listing }, recordings: new FakeRecordings());
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" });

            // Act: list the tools through the leg.
            var response = await subject.InvokeAsync(recorder, NewRequest(method: "tools/list", toolName: null, argumentsJson: null), CancellationToken.None);
            var tools = response["result"]["tools"].AsArray();
            var names = tools.Select(selector: tool => tool["name"].GetValue<string>()).ToArray();

            // Assert: the screen tool is the recorder's own, and each recording tool is listed once, in the Hub's wording.
            Assert.AreEqual(expected: "recorder screenshot", actual: tools.Single(tool => tool["name"].GetValue<string>() == "g4.GetScreenshot")["description"].GetValue<string>());
            Assert.ContainsSingle(predicate: name => name == "g4.StartRecording", collection: names);
            Assert.ContainsSingle(predicate: name => name == "g4.StopRecording", collection: names);
            Assert.ContainsSingle(predicate: name => name == "g4.GetRecordingStatus", collection: names);
            Assert.Contains(
                substring: "through the Hub",
                value: tools.Single(tool => tool["name"].GetValue<string>() == "g4.StartRecording")["description"].GetValue<string>());
        }

        [TestMethod(DisplayName = "Verify that a recorder that does not answer is reported as a JSON-RPC error that names it.")]
        public async Task InvokeUnreachableRecorderTestAsync()
        {
            // Arrange: fail the forwarded call the way a refused connection does.
            var clientFactory = new FakeClientFactory { Failure = new HttpRequestException("connection refused") };
            var subject = NewSubject(clientFactory, recordings: new FakeRecordings());
            var recorder = subject.SetRecorder(recorder: new RecorderEndpointModel { BaseUrl = "http://machine-b:9955", Kind = "uia", Name = "desk" });

            // Act: route a screen tool call to the unreachable recorder.
            var response = await subject.InvokeAsync(recorder, NewRequest("tools/call", "g4.GetScreenshot", "{}"), CancellationToken.None);

            // Assert: the client gets a response it can read, with the request id and the recorder's name and address.
            Assert.AreEqual(expected: 7, actual: response["id"].GetValue<int>());
            Assert.AreEqual(expected: -32000, actual: response["error"]["code"].GetValue<int>());
            var message = response["error"]["message"].GetValue<string>();
            Assert.Contains(substring: "'desk'", value: message);
            Assert.Contains(substring: "http://machine-b:9955", value: message);
            Assert.Contains(substring: "connection refused", value: message);
        }

        // Builds configuration from key and value pairs, as the settings file supplies them.
        private static IConfiguration NewConfiguration(params (string Key, string Value)[] values)
        {
            var pairs = values.Select(selector: value => new KeyValuePair<string, string>(value.Key, value.Value));

            return new ConfigurationBuilder()
                .AddInMemoryCollection(initialData: pairs)
                .Build();
        }

        // Builds a JSON-RPC request with a fixed id; a tool name adds tools/call parameters.
        private static JsonObject NewRequest(string method, string toolName, string argumentsJson)
        {
            var request = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = 7, ["method"] = method };

            // A listing has no parameters; a tool call carries the tool name and its arguments.
            if (toolName is not null)
            {
                request["params"] = new JsonObject
                {
                    ["name"] = toolName,
                    ["arguments"] = JsonNode.Parse(json: argumentsJson)
                };
            }

            return request;
        }

        // Builds the repository over fakes and an empty configuration, so each test registers what it needs.
        private static RecordersRepository NewSubject(FakeClientFactory clientFactory, FakeRecordings recordings)
        {
            return new RecordersRepository(clientFactory, recordings, configuration: NewConfiguration());
        }

        // Stands in for the HTTP client factory: it records the one request the Hub forwards and answers it with
        // a fixed body, or fails it. No network is touched.
        private sealed class FakeClientFactory : IHttpClientFactory
        {
            // Gets or sets the failure every forwarded request throws; null answers with the response body.
            public Exception Failure { get; set; }

            // Gets the body of the last forwarded request; null when nothing was forwarded.
            public string RequestBody { get; private set; }

            // Gets the address of the last forwarded request; null when nothing was forwarded.
            public string RequestUrl { get; private set; }

            // Gets or sets the body every forwarded request is answered with.
            public string ResponseBody { get; set; } = "{ \"jsonrpc\": \"2.0\", \"id\": 7, \"result\": {} }";

            public HttpClient CreateClient(string name)
            {
                return new HttpClient(handler: new Handler(owner: this));
            }

            // Captures the request and produces the configured outcome.
            private sealed class Handler(FakeClientFactory owner) : HttpMessageHandler
            {
                protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
                {
                    // Keep what the Hub sent before deciding the outcome, so a failed call is still observable.
                    owner.RequestUrl = request.RequestUri.ToString();
                    owner.RequestBody = await request.Content.ReadAsStringAsync(cancellationToken);

                    if (owner.Failure is not null)
                    {
                        throw owner.Failure;
                    }

                    return new HttpResponseMessage(HttpStatusCode.OK)
                    {
                        Content = new StringContent(owner.ResponseBody, Encoding.UTF8, mediaType: "application/json")
                    };
                }
            }
        }

        // Stands in for the shared recording sessions: it records the calls and answers with one fixed session.
        private sealed class FakeRecordings : IRecordingsRepository
        {
            // Identifies the one session this fake knows.
            public static readonly Guid SessionId = Guid.Parse(input: "0c884d9d-48cc-4376-a8c9-321f54e1b414");

            // Gets the calls received, in order.
            public List<string> Calls { get; } = [];

            // Gets or sets the failure a start throws; null starts the session.
            public Exception StartFailure { get; set; }

            // Gets the settings the last start received.
            public RecordingSettingsModel StartSettings { get; private set; }

            public JsonObject GetAutomation(Guid id) => throw new NotSupportedException();

            public RecordingStatusModel GetStatus(Guid id)
            {
                Calls.Add(item: "GetStatus");

                return new RecordingStatusModel { Id = id };
            }

            public RecordingStatusModel ResumeRecorder(Guid id, string baseUrl) => throw new NotSupportedException();

            public Task<RecordingStatusModel> StartAsync(RecordingSettingsModel settings, CancellationToken cancellationToken)
            {
                // Fail before recording the call, as the real repository rejects a busy endpoint.
                if (StartFailure is not null)
                {
                    throw StartFailure;
                }

                Calls.Add(item: "Start");
                StartSettings = settings;

                return Task.FromResult(result: new RecordingStatusModel { Id = SessionId });
            }

            public Task<JsonObject> StopAsync(Guid id)
            {
                Calls.Add(item: "Stop");

                return Task.FromResult(result: new JsonObject { ["name"] = "recorded" });
            }

            public RecordingStatusModel SuspendRecorder(Guid id, string baseUrl) => throw new NotSupportedException();
        }
    }
}
