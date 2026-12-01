using G4.Services.Domain.V4.Recordings;

using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.VisualStudio.TestTools.UnitTesting;

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace G4.Services.UnitTests.Recordings
{
    [TestClass]
    [TestCategory("SapRecording")]
    [TestCategory("UnitTest")]
    public sealed class SapRecordingTests
    {
        // Provides the locator the SAP recorder sends for the control of an event, in the SAP driver's XPath form.
        private const string ControlLocator = "//GuiTextField[@id='/app/con[0]/ses[0]/wnd[0]/usr/txtMATNR']";

        /// <summary>
        /// Gets or sets the runner context whose cancellation token bounds the transport calls.
        /// </summary>
        public TestContext TestContext { get; set; }

        [TestMethod(DisplayName = "Verify each nativeSap event becomes one rule named after the event, on the SAP " +
            "control, with the argument its plugin reads.")]
        public void NativeSapRulesTest()
        {
            // Arrange: one event of every kind the SAP recorder emits, in the order SAP GUI reported them.
            var methodValue = new JsonObject { ["method"] = "setCurrentCell", ["arguments"] = new JsonArray(1, "MATNR") };
            var propertyValue = new JsonObject { ["name"] = "selectedRows", ["value"] = "0" };
            JsonObject[] events =
            [
                NewEvent(eventName: "SendKeys", timestamp: 1, value: new JsonObject { ["text"] = "100-200" }),
                NewEvent(eventName: "InvokeClick", timestamp: 2, value: []),
                NewEvent(eventName: "SendSapVirtualKey", timestamp: 3, value: new JsonObject { ["key"] = 0 }),
                NewEvent(eventName: "InvokeSapMethod", timestamp: 4, value: methodValue),
                NewEvent(eventName: "SetSapProperty", timestamp: 5, value: propertyValue)
            ];

            // Act: convert the capture of one SAP recorder.
            var automation = NewSapAutomation(events);
            var rules = automation["stages"][0]["jobs"][0]["rules"].AsArray();
            var plugins = rules.Select(selector: rule => rule["pluginName"].GetValue<string>()).ToArray();

            // Assert: one rule per event in order, then the closing rule every recorded job ends with.
            string[] expectedPlugins =
            [
                "SendKeys",
                "InvokeClick",
                "SendSapVirtualKey",
                "InvokeSapMethod",
                "SetSapProperty",
                "CloseBrowser"
            ];
            Assert.AreSequenceEqual(expected: expectedPlugins, actual: plugins);

            // Assert: every SAP rule targets the control and names it, and the flow replays on the SAP driver.
            Assert.AreEqual(expected: "SapDriver", actual: automation["driverParameters"]["driver"].GetValue<string>());
            Assert.IsTrue(condition: rules.Take(count: 5).All(rule => rule["onElement"].GetValue<string>() == ControlLocator));
            Assert.AreEqual(expected: "Material", actual: rules[0]["capabilities"]["elementName"].GetValue<string>());

            // Assert: each argument follows its plugin contract, and a click carries none.
            Assert.AreEqual(expected: "{{$ --Keys:100-200}}", actual: rules[0]["argument"].GetValue<string>());
            Assert.IsNull(value: rules[1]["argument"]);
            Assert.AreEqual(expected: "{{$ --Key:0}}", actual: rules[2]["argument"].GetValue<string>());
            Assert.AreEqual(
                expected: "{{$ --Method:setCurrentCell --Arguments:[1,\"MATNR\"]}}",
                actual: rules[3]["argument"].GetValue<string>());
            Assert.AreEqual(expected: "{{$ --Name:selectedRows --Value:\"0\"}}", actual: rules[4]["argument"].GetValue<string>());
        }

        [TestMethod(DisplayName = "Verify the value shapes at the edges: no method arguments, typed and absent " +
            "property values, an emptied field, a redacted password, and an unknown event.")]
        public void NativeSapRuleEdgesTest()
        {
            // Arrange: events whose values sit at the edges of each argument contract.
            JsonObject[] events =
            [
                NewEvent(eventName: "InvokeSapMethod", timestamp: 1, value: new JsonObject { ["method"] = "clearSelection", ["arguments"] = new JsonArray() }),
                NewEvent(eventName: "SetSapProperty", timestamp: 2, value: new JsonObject { ["name"] = "selected", ["value"] = true }),
                NewEvent(eventName: "SetSapProperty", timestamp: 3, value: new JsonObject { ["name"] = "key" }),
                NewEvent(eventName: "SendKeys", timestamp: 4, value: new JsonObject { ["text"] = "" }),
                NewEvent(eventName: "SendKeys", timestamp: 5, value: new JsonObject { ["text"] = "***", ["isRedacted"] = true }, name: ""),
                NewEvent(eventName: "InvokeSapFuture", timestamp: 6, value: new JsonObject { ["anything"] = 1 }),
                NewEvent(eventName: "", timestamp: 7, value: [])
            ];

            // Act: convert the capture.
            var rules = NewSapAutomation(events)["stages"][0]["jobs"][0]["rules"].AsArray();

            // Assert: a method without arguments carries its name only, and property values keep their JSON type.
            Assert.AreEqual(expected: "{{$ --Method:clearSelection}}", actual: rules[0]["argument"].GetValue<string>());
            Assert.AreEqual(expected: "{{$ --Name:selected --Value:true}}", actual: rules[1]["argument"].GetValue<string>());
            Assert.AreEqual(expected: "{{$ --Name:key --Value:null}}", actual: rules[2]["argument"].GetValue<string>());

            // Assert: an emptied field is an empty argument, and a redacted value stays redacted.
            Assert.AreEqual(expected: "", actual: rules[3]["argument"].GetValue<string>());
            Assert.AreEqual(expected: "{{$ --Keys:***}}", actual: rules[4]["argument"].GetValue<string>());

            // Assert: a rule on an unnamed control carries no element name, never the name of its window.
            Assert.IsNull(value: rules[4]["capabilities"]);
            Assert.AreEqual(expected: "Material", actual: rules[3]["capabilities"]["elementName"].GetValue<string>());

            // Assert: an unknown event passes through as an element action, and an unnamed event is dropped.
            Assert.AreEqual(expected: "InvokeSapFuture", actual: rules[5]["pluginName"].GetValue<string>());
            Assert.AreEqual(expected: ControlLocator, actual: rules[5]["onElement"].GetValue<string>());
            Assert.IsNull(value: rules[5]["argument"]);
            Assert.AreEqual(expected: "CloseBrowser", actual: rules[6]["pluginName"].GetValue<string>());
        }

        [TestMethod(DisplayName = "Verify a value the rule argument cannot carry as it is travels as Base64 with " +
            "the switch, and decodes to the same JSON.")]
        public void NativeSapBase64ArgumentTest()
        {
            // Arrange: a method argument and a property value that hold whitespace followed by an argument name.
            var methodValue = new JsonObject { ["method"] = "setText", ["arguments"] = new JsonArray("keep --Force:this") };
            var propertyValue = new JsonObject { ["name"] = "text", ["value"] = "{{$ --Nested}}" };
            JsonObject[] events =
            [
                NewEvent(eventName: "InvokeSapMethod", timestamp: 1, value: methodValue),
                NewEvent(eventName: "SetSapProperty", timestamp: 2, value: propertyValue)
            ];

            // Act: convert the capture and decode both values.
            var rules = NewSapAutomation(events)["stages"][0]["jobs"][0]["rules"].AsArray();
            var methodArgument = rules[0]["argument"].GetValue<string>();
            var propertyArgument = rules[1]["argument"].GetValue<string>();
            var methodJson = ConvertFromBase64(argument: methodArgument, valueName: "Arguments");
            var propertyJson = ConvertFromBase64(argument: propertyArgument, valueName: "Value");

            // Assert: both rules carry the switch, keep their name parameter, and decode to the recorded JSON.
            Assert.StartsWith(expectedPrefix: "{{$ --Method:setText --Arguments:", value: methodArgument);
            Assert.EndsWith(expectedSuffix: " --Base64}}", value: methodArgument);
            Assert.AreEqual(expected: "[\"keep --Force:this\"]", actual: methodJson);
            Assert.StartsWith(expectedPrefix: "{{$ --Name:text --Value:", value: propertyArgument);
            Assert.EndsWith(expectedSuffix: " --Base64}}", value: propertyArgument);
            Assert.AreEqual(expected: "\"{{$ --Nested}}\"", actual: propertyJson);
        }

        [TestMethod(DisplayName = "Verify the SAP start values carry the client's own values, select the nativeSap " +
            "stream, and leave the client's object unchanged.")]
        public void NewSapParametersTest()
        {
            // Arrange: a client that sent a SAP Logon connection and asked for another stream.
            var options = new JsonObject
            {
                ["sapLogon"] = new JsonObject { ["connection"] = "ERP" },
                ["streams"] = new JsonArray("user32")
            };

            // Act: build the start values with and without client values.
            var parameters = RecorderConnection.NewSapParameters(options);
            var defaults = RecorderConnection.NewSapParameters(options: null);

            // Assert: the stream is always the SAP GUI stream, the other values survive, and the input is untouched.
            Assert.AreEqual(expected: "[\"nativeSap\"]", actual: parameters["streams"].ToJsonString());
            Assert.AreEqual(expected: "ERP", actual: parameters["sapLogon"]["connection"].GetValue<string>());
            Assert.AreEqual(expected: "[\"user32\"]", actual: options["streams"].ToJsonString());
            Assert.AreEqual(expected: "{\"streams\":[\"nativeSap\"]}", actual: defaults.ToJsonString());
        }

        [TestMethod(DisplayName = "Verify a SAP session starts the recorder with its values, buffers only the " +
            "nativeSap slot of each message, and closes a SAP Logon the recorder launched.")]
        public async Task SapConnectionLifecycleTestAsync()
        {
            // Arrange: a SAP recorder that launches SAP Logon, and a client that names a connection.
            await using var recorder = await TestSapRecorderServer.NewAsync(isLaunched: true);
            var options = NewSapOptions(baseUrl: recorder.BaseUrl);
            options.Options = new JsonObject { ["sapLogon"] = new JsonObject { ["connection"] = "ERP" } };
            var connection = new RecorderConnection(options);

            // Act: start, then deliver a message with both slots, one with the input slot only, and one SAP action.
            await connection.StartAsync(cancellationToken: TestContext.CancellationToken);
            var click = NewEvent(eventName: "InvokeClick", timestamp: 1, value: []);
            var input = NewEvent(eventName: "Left Up", timestamp: 1, value: []);
            var key = NewEvent(eventName: "SendSapVirtualKey", timestamp: 3, value: new JsonObject { ["key"] = 0 });
            await recorder.SendAsync(message: new JsonObject { ["user32"] = input.DeepClone(), ["nativeSap"] = click });
            await recorder.SendAsync(message: new JsonObject { ["user32"] = input.DeepClone(), ["nativeSap"] = null });
            await recorder.SendAsync(message: new JsonObject { ["nativeSap"] = key });
            await WaitForEventsAsync(connection, expected: 2);
            var status = connection.GetStatus();
            var events = connection.StopBuffer();
            await connection.DisposeAsync();

            // Assert: the recorder was started once with the client's values and the SAP GUI stream only.
            Assert.AreEqual(expected: 1, actual: recorder.State.StartCount);
            Assert.AreEqual(expected: "[\"nativeSap\"]", actual: recorder.State.Parameters["streams"].ToJsonString());
            Assert.AreEqual(expected: "ERP", actual: recorder.State.Parameters["sapLogon"]["connection"].GetValue<string>());

            // Assert: only SAP actions were buffered, in order, and the session owned the launched process.
            string[] expectedEvents = ["InvokeClick", "SendSapVirtualKey"];
            var eventNames = events.Select(selector: model => model["event"].GetValue<string>()).ToArray();
            Assert.IsNull(value: status.Error);
            Assert.AreEqual(expected: 4321, actual: status.BrowserProcessId);
            Assert.AreSequenceEqual(expected: expectedEvents, actual: eventNames);

            // Assert: disposal closed the SAP Logon this session opened.
            Assert.AreEqual(expected: 4321, actual: recorder.State.StoppedProcessId);
        }

        [TestMethod(DisplayName = "Verify a SAP Logon the user already had open is never closed by the session.")]
        public async Task SapConnectionKeepsRunningLogonTestAsync()
        {
            // Arrange: a SAP recorder that found SAP GUI running and launched nothing.
            await using var recorder = await TestSapRecorderServer.NewAsync(isLaunched: false);
            var connection = new RecorderConnection(NewSapOptions(baseUrl: recorder.BaseUrl));

            // Act: start and release the session.
            await connection.StartAsync(cancellationToken: TestContext.CancellationToken);
            var status = connection.GetStatus();
            await connection.DisposeAsync();

            // Assert: the session connected, owned no process, and asked the recorder to stop nothing.
            Assert.IsTrue(condition: status.Connected);
            Assert.IsNull(value: status.BrowserProcessId);
            Assert.IsNull(value: recorder.State.StoppedProcessId);
        }

        // Reads the Base64 value of one parameter out of a rule argument and returns the text it encodes.
        private static string ConvertFromBase64(string argument, string valueName)
        {
            // Arrange: the value sits between its parameter name and the switch that follows it.
            var prefix = "--" + valueName + ":";
            var start = argument.IndexOf(value: prefix, comparisonType: StringComparison.Ordinal) + prefix.Length;
            var end = argument.IndexOf(value: " --Base64", comparisonType: StringComparison.Ordinal);

            return Encoding.UTF8.GetString(bytes: Convert.FromBase64String(s: argument[start..end]));
        }

        // Builds one nativeSap event on a text field inside the main window, as the SAP recorder sends it: a
        // root-first path whose last node is the flagged trigger.
        private static JsonObject NewEvent(string eventName, long timestamp, JsonObject value)
        {
            return NewEvent(eventName, timestamp, value, name: "Material");
        }

        // Builds one nativeSap event whose trigger control carries the given name; a password field carries none.
        private static JsonObject NewEvent(string eventName, long timestamp, JsonObject value, string name)
        {
            return new JsonObject
            {
                ["chain"] = new JsonObject
                {
                    ["locator"] = ControlLocator,
                    ["path"] = new JsonArray(
                        new JsonObject { ["name"] = "SAP Easy Access", ["controlType"] = "GuiMainWindow" },
                        new JsonObject { ["name"] = name, ["controlType"] = "GuiTextField", ["isTriggerElement"] = true })
                },
                ["event"] = eventName,
                ["machineName"] = "sap-box",
                ["timestamp"] = timestamp,
                ["type"] = "Keyboard",
                ["value"] = value
            };
        }

        // Converts the events of one SAP recorder into a flow, without a transport.
        private static JsonObject NewSapAutomation(JsonObject[] events)
        {
            return AutomationBuilder.NewAutomation(
                authentication: new RecordingAuthenticationModel { Token = "" },
                captures: [new RecorderCapture(Options: NewSapOptions(baseUrl: "http://localhost:9957"), Events: events)]);
        }

        // Builds the recorder entry of a SAP recording on the given address.
        private static RecorderModel NewSapOptions(string baseUrl)
        {
            return new RecorderModel
            {
                BaseUrl = baseUrl,
                DriverParameters = new Dictionary<string, object> { ["driver"] = "SapDriver" }
            };
        }

        // Waits until the connection buffered the expected number of events, bounded so a lost event fails the test
        // instead of hanging it.
        private static async Task WaitForEventsAsync(RecorderConnection connection, int expected)
        {
            // Act: poll the status snapshot, which reads the buffer under the connection's own lock.
            var clock = Stopwatch.StartNew();
            while (connection.GetStatus().EventCount < expected && clock.ElapsedMilliseconds < 5000)
            {
                await Task.Delay(millisecondsDelay: 25);
            }

            // Leave the transport time to deliver a message the connection must not buffer.
            await Task.Delay(millisecondsDelay: 150);
        }

        // Serves the SAP recorder's hub contract on a real SignalR socket: StartRecorder takes the start values and
        // answers with what the recorder resolved and launched, and StopRecorder closes a launched SAP Logon.
        private sealed class TestSapRecorderServer(WebApplication application) : IAsyncDisposable
        {
            // Retains the app so each test releases its listener and connected clients deterministically.
            private readonly WebApplication _application = application;

            // The operating system assigns a free port, keeping concurrent test hosts isolated.
            internal string BaseUrl => _application.Services
                .GetRequiredService<IServer>()
                .Features
                .Get<IServerAddressesFeature>()
                .Addresses
                .Single();

            // The hub records its calls so tests can prove what the session sent and what it closed.
            internal TestSapRecorderState State => _application.Services.GetRequiredService<TestSapRecorderState>();

            /// <inheritdoc />
            public async ValueTask DisposeAsync()
            {
                // Cleanup: close real sockets even when an assertion fails.
                await _application.DisposeAsync().ConfigureAwait(false);
            }

            // Creates the fixture on loopback; the flag decides whether the recorder reports a launched SAP Logon.
            internal static async Task<TestSapRecorderServer> NewAsync(bool isLaunched)
            {
                // Arrange: use loopback and an OS-assigned port rather than a shared hard-coded endpoint.
                var builder = WebApplication.CreateBuilder();
                builder.Configuration.Sources.Clear();
                builder.WebHost.ConfigureKestrel(options: options => options.Listen(address: IPAddress.Loopback, port: 0));
                builder.Logging.ClearProviders();
                builder.Services.AddSignalR();
                builder.Services.AddSingleton(implementationInstance: new TestSapRecorderState { IsLaunched = isLaunched });

                // Arrange: map the production hub route and start before returning.
                var application = builder.Build();
                application.MapHub<TestSapRecorderHub>(pattern: "/hub/v4/g4/peek");
                await application.StartAsync().ConfigureAwait(false);

                return new TestSapRecorderServer(application);
            }

            // Sends one SAP recorder message, with a slot per stream, in the recorder's envelope.
            internal async Task SendAsync(JsonObject message)
            {
                // Act: publish to every recorder consumer, reproducing backend broadcast semantics.
                var hub = _application.Services.GetRequiredService<IHubContext<TestSapRecorderHub>>();
                await hub.Clients.All.SendAsync(method: "ReceiveRecordingEvent", arg1: new { value = message }).ConfigureAwait(false);
            }
        }

        // Records the SAP recorder calls of one fixture.
        private sealed class TestSapRecorderState
        {
            // Counts flush requests the session sent before freezing its buffer.
            internal int FlushCount { get; set; }

            // Decides whether the fixture reports that it launched SAP Logon.
            internal bool IsLaunched { get; init; }

            // Retains the start values the session sent.
            internal JsonObject Parameters { get; set; }

            // Counts start requests to detect duplicate lifecycle operations.
            internal int StartCount { get; set; }

            // Retains the process the session asked the recorder to stop, or null when it asked for none.
            internal int? StoppedProcessId { get; set; }
        }

        // Implements the SAP recorder hub methods the Hub consumes, with no SAP GUI behind them.
        private sealed class TestSapRecorderHub(TestSapRecorderState state) : Hub
        {
            /// <summary>
            /// Acknowledges a drained capture queue.
            /// </summary>
            /// <returns>True for a drained queue.</returns>
            public bool FlushRecorder()
            {
                // Arrange: count the request, as a recorder that drained its queue is asked once per stop.
                state.FlushCount++;
                return true;
            }

            /// <summary>
            /// Captures the start values and answers as the SAP recorder does.
            /// </summary>
            /// <param name="parameters">The start values sent by the client.</param>
            /// <returns>The launch result: whether SAP Logon was launched, the resolved values, and the process.</returns>
            public JsonObject StartRecorder(JsonObject parameters)
            {
                // Arrange: retain the payload and count the call for lifecycle assertions outside the hub call.
                state.Parameters = parameters;
                state.StartCount++;

                return new JsonObject
                {
                    ["isLaunched"] = state.IsLaunched,
                    ["options"] = parameters?.DeepClone(),
                    ["processId"] = 4321
                };
            }

            /// <summary>
            /// Records the SAP Logon shutdown request and acknowledges it.
            /// </summary>
            /// <param name="processId">The process the session asks the recorder to stop.</param>
            /// <returns>True for an accepted stop request.</returns>
            public bool StopRecorder(int processId)
            {
                // Arrange: retain the identifier so tests can tie the stop to the launch result.
                state.StoppedProcessId = processId;
                return true;
            }
        }
    }
}
