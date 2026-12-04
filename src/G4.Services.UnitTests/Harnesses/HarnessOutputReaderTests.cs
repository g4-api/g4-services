using G4.Services.Domain.V4.Harnesses;

using Microsoft.VisualStudio.TestTools.UnitTesting;

using System.Linq;

namespace G4.Services.UnitTests.Harnesses
{
    [TestClass]
    [TestCategory("Harnesses")]
    [TestCategory("UnitTest")]
    public sealed class HarnessOutputReaderTests
    {
        [TestMethod(DisplayName = "Verify that the Hermes stream-json events of a real run become ready, tool, text, and " +
            "result events.")]
        public void HermesStreamTest()
        {
            // Arrange: lines a real Hermes 0.23.6 one-shot run printed, shortened to the fields the reader uses.
            string[] lines =
            [
                "{\"type\": \"system\", \"subtype\": \"init\", \"model\": \"nemotron\", \"session_id\": \"\"}",
                "{\"type\": \"tool_use\", \"name\": \"write_file\", \"input\": {\"path\": \"hello.txt\", \"content\": \"hi\"}}",
                "{\"type\": \"tool_result\", \"name\": \"write_file\", \"output\": \"{}\", \"is_error\": false}",
                "{\"type\": \"text\", \"text\": \"\\n\\nDONE\"}",
                "{\"type\": \"result\", \"session_id\": \"local-1\", \"exit_code\": 0, \"text\": \"DONE\"}"
            ];

            // Act: read every line as the run reads them.
            var events = lines
                .SelectMany(
                    selector: line => HarnessOutputReader.ConvertFromOutputLine(
                        type: HarnessTypes.Hermes,
                        line
                    )
                )
                .ToArray();

            // Assert: a successful tool result adds nothing, and the text is folded onto one line.
            Assert.HasCount(expected: 4, collection: events);
            Assert.AreEqual(expected: "Agent ready: model nemotron.", actual: events[0].Text);
            Assert.AreEqual(expected: "write_file: hello.txt", actual: events[1].Text);
            Assert.AreEqual(expected: "DONE", actual: events[2].Text);

            // Assert: the result carries the answer and reports success.
            Assert.AreEqual(expected: HarnessEventKinds.Result, actual: events[3].Kind);
            Assert.AreEqual(expected: "DONE", actual: events[3].FullText);
            Assert.IsFalse(condition: events[3].IsError);
        }

        [TestMethod(DisplayName = "Verify that a failed Hermes run reports its error message as the answer of a failed " +
            "result.")]
        public void HermesFailedResultTest()
        {
            // Arrange: a result with a failing exit code and no answer, as Hermes prints for a refused key.
            var line = "{\"type\": \"result\", \"exit_code\": 1, \"text\": \"\", \"error\": \"provider rejected the key\"}";

            // Act: read the line.
            var events = HarnessOutputReader.ConvertFromOutputLine(type: HarnessTypes.Hermes, line);

            // Assert: the run fails with the provider's message.
            Assert.HasCount(expected: 1, collection: events);
            Assert.IsTrue(condition: events[0].IsError);
            Assert.AreEqual(expected: "provider rejected the key", actual: events[0].FullText);
        }

        [TestMethod(DisplayName = "Verify that the Claude Code init event names the session and lists the tool servers " +
            "with their status.")]
        public void ClaudeInitTest()
        {
            // Arrange: an init event with two tools, one skill, and two tool servers.
            var line = "{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"s-1\",\"tools\":[\"a\",\"b\"]," +
                "\"skills\":[\"c\"],\"mcp_servers\":[{\"name\":\"g4\",\"status\":\"connected\"}," +
                "{\"name\":\"g4-recorder\",\"status\":\"failed\"}]}";

            // Act: read the line.
            var events = HarnessOutputReader.ConvertFromOutputLine(type: HarnessTypes.Claude, line);

            // Assert: the session comes first, then one line that names every server.
            Assert.HasCount(expected: 2, collection: events);
            Assert.AreEqual(expected: "s-1", actual: events[0].Text);
            var expected = "Agent ready: 2 tools, 1 skills. Tool servers: g4 connected, g4-recorder failed.";
            Assert.AreEqual(expected, actual: events[1].Text);
        }

        [TestMethod(DisplayName = "Verify that a Codex failed turn and an OpenCode stop step end the run with the right " +
            "failure flag.")]
        public void CodexAndOpenCodeResultTest()
        {
            // Arrange: a failed Codex turn and a finished OpenCode step.
            var codexLine = "{\"type\":\"turn.failed\",\"error\":{\"message\":\"quota exceeded\"}}";
            var openCodeLine = "{\"type\":\"step_finish\",\"part\":{\"reason\":\"stop\"}}";

            // Act: read both lines.
            var codexEvents = HarnessOutputReader.ConvertFromOutputLine(
                type: HarnessTypes.Codex,
                line: codexLine
            );
            var openCodeEvents = HarnessOutputReader.ConvertFromOutputLine(
                type: HarnessTypes.OpenCode,
                line: openCodeLine
            );

            // Assert: Codex fails with its message and OpenCode ends successfully.
            Assert.IsTrue(condition: codexEvents.Single().IsError);
            Assert.AreEqual(expected: "quota exceeded", actual: codexEvents.Single().FullText);
            Assert.IsFalse(condition: openCodeEvents.Single().IsError);
        }

        [TestMethod(DisplayName = "Verify that plain text, a JSON array, and broken JSON yield no events.")]
        #region *** Data Set ***
        [DataRow("Loading the agent...")]
        [DataRow("[1,2,3]")]
        [DataRow("{\"type\":")]
        [DataRow("")]
        #endregion
        public void PlainOutputYieldsNothingTest(string line)
        {
            // Act: read a line that is not a JSON object.
            var events = HarnessOutputReader.ConvertFromOutputLine(type: HarnessTypes.Claude, line);

            // Assert: the line is ignored instead of failing the run.
            Assert.IsEmpty(collection: events);
        }

        [TestMethod(DisplayName = "Verify that event text is folded onto one line and cut at 400 characters.")]
        public void EventTextLimitTest()
        {
            // Arrange: a text with line breaks and more than 400 characters.
            var text = "first\n\nsecond " + new string(c: 'x', count: 500);

            // Act: fold the text.
            var line = HarnessOutputReader.ConvertToEventText(text);

            // Assert: the line starts with the folded words and ends with an ellipsis at the limit.
            Assert.StartsWith(expectedPrefix: "first second x", value: line);
            Assert.AreEqual(expected: 400, actual: line.Length);
            Assert.EndsWith(expectedSuffix: "…", value: line);
        }
    }
}
