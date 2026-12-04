using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace G4.Services.Domain.V4.Harnesses
{
    /// <summary>
    /// Turns each line a harness prints into run events.
    /// </summary>
    /// <remarks>
    /// Compute-only, so every rule is unit tested without starting a process. Each tool streams one JSON object per
    /// line; a line that is not a JSON object, or an event type the reader does not know, yields no events instead of
    /// failing the run, because tools also print plain diagnostics. The vocabulary follows the VS Code extension's
    /// reader, so a Hub run and a local run report the same events.
    /// </remarks>
    public static partial class HarnessOutputReader
    {
        #region *** Constants    ***

        // Bounds the text kept for one event, so a huge tool input or answer cannot flood the client or the log.
        private const int EventTextLimit = 400;

        #endregion

        #region *** Methods      ***

        /// <summary>
        /// Reads the events of one line of harness output.
        /// </summary>
        /// <param name="type">The harness type that printed the line; one of the <see cref="HarnessTypes"/> values.</param>
        /// <param name="line">One line of standard output.</param>
        /// <returns>The events the line describes; often empty.</returns>
        public static IReadOnlyList<HarnessOutputEvent> ConvertFromOutputLine(
            string type,
            string line
        )
        {
            // Only a JSON object line is an event; anything else is plain tool output.
            var output = ConvertFromJsonLine(line);
            if (output is null)
            {
                return [];
            }

            // Each tool has its own event vocabulary.
            return type switch
            {
                HarnessTypes.Claude => ConvertFromClaudeOutput(output),
                HarnessTypes.Codex => ConvertFromCodexOutput(output),
                HarnessTypes.Hermes => ConvertFromHermesOutput(output),
                _ => ConvertFromOpenCodeOutput(output)
            };
        }

        /// <summary>
        /// Folds any text into one short line.
        /// </summary>
        /// <remarks>
        /// Line breaks and runs of spaces become one space, and text past the event limit is cut with an ellipsis.
        /// A value that is not text becomes an empty string.
        /// </remarks>
        /// <param name="value">The output value.</param>
        /// <returns>One line of at most the event limit.</returns>
        public static string ConvertToEventText(JsonNode value)
        {
            // Only a JSON string carries text; objects and numbers have nothing to show.
            var isText = value is JsonValue jsonValue && jsonValue.TryGetValue<string>(out _);
            var text = isText
                ? value.GetValue<string>()
                : string.Empty;

            return ConvertToEventText(text);
        }

        /// <summary>
        /// Folds text into one short line.
        /// </summary>
        /// <param name="text">The text; null is read as empty.</param>
        /// <returns>One line of at most the event limit.</returns>
        public static string ConvertToEventText(string text)
        {
            // Fold every line break and run of spaces, then cut long text with an ellipsis.
            var folded = WhitespacePattern().Replace(input: text ?? string.Empty, replacement: " ");
            var line = folded.Trim();
            var isTooLong = line.Length > EventTextLimit;

            return isTooLong
                ? string.Concat(line.AsSpan(0, EventTextLimit - 1), "…")
                : line;
        }

        // Reads one Claude Code stream-json object. system/init names the session and lists the tool servers,
        // assistant messages carry text and tool calls, user messages carry tool results (only failed ones are
        // reported), and result ends the run with the final answer and its error flag.
        private static List<HarnessOutputEvent> ConvertFromClaudeOutput(JsonObject output)
        {
            var type = ReadText(output["type"]);

            // Report the session and what the agent started with, so a missing tool server shows at once.
            if (type == "system" && ReadText(output["subtype"]) == "init")
            {
                return
                [
                    NewEvent(
                        kind: HarnessEventKinds.Session,
                        text: ConvertToEventText(output["session_id"])
                    ),
                    NewEvent(kind: HarnessEventKinds.Ready, text: GetClaudeInventoryText(output))
                ];
            }

            // Report the final answer and whether the agent failed.
            if (type == "result")
            {
                var fullText = ReadText(output["result"]);
                var isError = output["is_error"] is JsonValue flag && flag.TryGetValue<bool>(out var value) && value;

                return [NewResultEvent(fullText, isError)];
            }

            // Read the content blocks of a message; any other object has nothing to show.
            var blocks = output["message"]?["content"] as JsonArray ?? [];
            var events = new List<HarnessOutputEvent>();
            foreach (var block in blocks.OfType<JsonObject>())
            {
                var blockType = ReadText(block["type"]);
                var isFailedResult = type == "user"
                    && blockType == "tool_result"
                    && block["is_error"] is JsonValue failed
                    && failed.TryGetValue<bool>(out var isFailed)
                    && isFailed;

                if (type == "assistant" && blockType == "text")
                {
                    events.Add(
                        NewEvent(
                            kind: HarnessEventKinds.Text,
                            text: ConvertToEventText(block["text"])
                        )
                    );
                }

                if (type == "assistant" && blockType == "tool_use")
                {
                    events.Add(
                        NewEvent(
                            kind: HarnessEventKinds.Tool,
                            text: GetToolText(block["name"], input: block["input"])
                        )
                    );
                }

                if (isFailedResult)
                {
                    events.Add(
                        NewEvent(
                            kind: HarnessEventKinds.Error,
                            text: GetToolResultText(block["content"])
                        )
                    );
                }
            }

            // Drop blocks that carried no text, such as an empty answer.
            return [.. events.Where(predicate: item => item.Text.Length > 0)];
        }

        // Reads one Codex exec --json object. thread.started names the session, a started command is a tool call, a
        // completed agent message is text, error items and error events are errors, turn.failed fails the run, and
        // turn.completed ends it; Codex writes the final answer to the file named by -o.
        private static List<HarnessOutputEvent> ConvertFromCodexOutput(JsonObject output)
        {
            var item = output["item"] as JsonObject ?? [];
            var itemType = ReadText(item["type"]);

            return ReadText(output["type"]) switch
            {
                "thread.started" => [NewEvent(
                    kind: HarnessEventKinds.Session,
                    text: ConvertToEventText(output["thread_id"])
                )],
                "item.started" when itemType == "command_execution" =>
                [
                    NewEvent(
                        kind: HarnessEventKinds.Tool,
                        text: GetToolText(
                            name: "shell",
                            input: new JsonObject { ["command"] = item["command"]?.DeepClone() }
                        )
                    )
                ],
                "item.completed" when itemType == "agent_message" =>
                [
                    NewEvent(kind: HarnessEventKinds.Text, text: ConvertToEventText(item["text"]))
                ],
                "item.completed" when itemType == "error" =>
                [
                    NewEvent(
                        kind: HarnessEventKinds.Error,
                        text: ConvertToEventText(item["message"])
                    )
                ],
                "error" => [NewEvent(
                    kind: HarnessEventKinds.Error,
                    text: ConvertToEventText(output["message"])
                )],
                "turn.failed" => [NewResultEvent(
                    fullText: ReadText(output["error"]?["message"]),
                    isError: true
                )],
                "turn.completed" => [NewResultEvent(fullText: string.Empty, isError: false)],
                _ => []
            };
        }

        // Reads one Hermes chat --format stream-json object. system/init names the model, tool_use is a tool call,
        // a failed tool_result is an error, text is a streamed piece of the answer, and result ends the run with the
        // whole answer, its exit code, and an error message when the run failed.
        private static List<HarnessOutputEvent> ConvertFromHermesOutput(JsonObject output)
        {
            switch (ReadText(output["type"]))
            {
                case "system":
                    var model = ConvertToEventText(output["model"]);

                    return [NewEvent(
                        kind: HarnessEventKinds.Ready,
                        text: $"Agent ready: model {model}."
                    )];

                case "tool_use":
                    return [NewEvent(
                        kind: HarnessEventKinds.Tool,
                        text: GetToolText(output["name"], input: output["input"])
                    )];

                case "tool_result":
                    var isFailed = output["is_error"] is JsonValue flag && flag.TryGetValue<bool>(out var value) && value;

                    return isFailed
                        ? [NewEvent(
                            kind: HarnessEventKinds.Error,
                            text: ConvertToEventText(output["output"])
                        )]
                        : [];

                case "text":
                    var text = ConvertToEventText(output["text"]);

                    return text.Length > 0
                        ? [NewEvent(kind: HarnessEventKinds.Text, text)]
                        : [];

                case "result":
                    return [NewHermesResultEvent(output)];

                default:
                    return [];
            }
        }

        // Parses one output line when it holds a JSON object; arrays, scalars, and text that is not JSON are
        // rejected, so every reader receives an object.
        private static JsonObject ConvertFromJsonLine(string line)
        {
            // A JSON object line starts with a brace; anything else is plain tool output.
            var text = line?.Trim() ?? string.Empty;
            if (!text.StartsWith(value: '{'))
            {
                return null;
            }

            try
            {
                return JsonNode.Parse(json: text) as JsonObject;
            }
            catch (JsonException)
            {
                // A line that only looks like JSON is plain output too.
                return null;
            }
        }

        // Reads one OpenCode run --format json object. step_start names the session, text parts are text, tool_use
        // parts are tool calls (a failed one is also an error), error events are errors, and a step that finishes for
        // the reason stop ends the run.
        private static List<HarnessOutputEvent> ConvertFromOpenCodeOutput(JsonObject output)
        {
            var part = output["part"] as JsonObject ?? [];

            switch (ReadText(output["type"]))
            {
                case "step_start":
                    return [NewEvent(
                        kind: HarnessEventKinds.Session,
                        text: ConvertToEventText(output["sessionID"])
                    )];

                case "text":
                    var text = ConvertToEventText(part["text"]);

                    return text.Length > 0
                        ? [NewEvent(kind: HarnessEventKinds.Text, text)]
                        : [];

                case "tool_use":
                    // Report the call, and its failure when the tool reported one.
                    var events = new List<HarnessOutputEvent>
                    {
                        NewEvent(
                            kind: HarnessEventKinds.Tool,
                            text: GetToolText(part["tool"], input: part["state"]?["input"])
                        )
                    };
                    if (ReadText(part["state"]?["status"]) == "error")
                    {
                        events.Add(
                            NewEvent(
                                kind: HarnessEventKinds.Error,
                                text: ConvertToEventText(part["state"]?["error"])
                            )
                        );
                    }

                    return events;

                case "error":
                    return [NewEvent(
                        kind: HarnessEventKinds.Error,
                        text: GetOpenCodeErrorText(output["error"])
                    )];

                case "step_finish" when ReadText(part["reason"]) == "stop":
                    return [NewResultEvent(fullText: string.Empty, isError: false)];

                default:
                    return [];
            }
        }

        // Describes in one line what Claude Code started with: its tool and skill counts and each tool server with
        // its status, so a server that did not connect is plain to see in the console.
        private static string GetClaudeInventoryText(JsonObject output)
        {
            // Count what the agent can use; a changed event shape yields zero counts instead of failing the run.
            var toolCount = (output["tools"] as JsonArray)?.Count ?? 0;
            var skillCount = (output["skills"] as JsonArray)?.Count ?? 0;
            var servers = (output["mcp_servers"] as JsonArray ?? [])
                .OfType<JsonObject>()
                .Where(predicate: server => ConvertToEventText(server["name"]).Length > 0)
                .Select(selector: GetServerText)
                .ToArray();

            // Name each server with its status, or say there are none.
            var serversText = servers.Length > 0
                ? $"Tool servers: {string.Join(separator: ", ", value: servers)}."
                : "No tool servers.";

            return $"Agent ready: {toolCount} tools, {skillCount} skills. {serversText}";
        }

        // Reads the message of an OpenCode error object: a provider message nests under data.message, simpler errors
        // carry a message or only a name.
        private static string GetOpenCodeErrorText(JsonNode error)
        {
            var providerMessage = ConvertToEventText(error?["data"]?["message"]);
            if (providerMessage.Length > 0)
            {
                return providerMessage;
            }

            var message = ConvertToEventText(error?["message"]);

            return message.Length > 0
                ? message
                : ConvertToEventText(error?["name"]);
        }

        // Names one Claude Code tool server with its status; a server without a status is reported as unknown.
        private static string GetServerText(JsonObject server)
        {
            var name = ConvertToEventText(server["name"]);
            var status = ConvertToEventText(server["status"]);

            return status.Length > 0
                ? $"{name} {status}"
                : $"{name} unknown";
        }

        // Reads the text of a failed tool result: Claude reports it as text or as a list of text blocks.
        private static string GetToolResultText(JsonNode content)
        {
            if (content is JsonValue)
            {
                return ConvertToEventText(content);
            }

            // Join the text of every block; blocks without text add nothing.
            var texts = (content as JsonArray ?? [])
                .Select(selector: block => ReadText(block?["text"]))
                .Where(predicate: text => text.Length > 0);

            return ConvertToEventText(string.Join(separator: " ", values: texts));
        }

        // Describes one tool call in a line: the tool and its most telling input. A shell command, a description, a
        // file path, or a URL is preferred, in that order, because they say what the agent is doing.
        private static string GetToolText(JsonNode name, JsonNode input)
        {
            // Fall back to a generic name for a call whose tool is not named.
            var toolName = ConvertToEventText(name);
            var label = toolName.Length > 0
                ? toolName
                : "tool";

            // Pick the first input that says what the call does.
            var detail = new[] { "command", "description", "file_path", "filePath", "path", "url" }
                .Select(selector: key => ConvertToEventText(input?[key]))
                .FirstOrDefault(predicate: text => text.Length > 0) ?? string.Empty;

            return detail.Length > 0
                ? ConvertToEventText($"{label}: {detail}")
                : label;
        }

        // Builds one event of the given kind.
        private static HarnessOutputEvent NewEvent(string kind, string text)
        {
            return new HarnessOutputEvent
            {
                Kind = kind,
                Text = text
            };
        }

        // Builds the result event of a Hermes run: its answer, and its error message when the exit code is not 0.
        private static HarnessOutputEvent NewHermesResultEvent(JsonObject output)
        {
            // A missing exit code is read as success, because Hermes always sets it on a failed run.
            var exitCode = output["exit_code"] is JsonValue code && code.TryGetValue<int>(out var number)
                ? number
                : 0;
            var isError = exitCode != 0;
            var fullText = ReadText(output["text"]);
            var errorText = ReadText(output["error"]);
            var answer = isError && fullText.Length == 0
                ? errorText
                : fullText;

            return NewResultEvent(fullText: answer, isError);
        }

        // Builds the result event that ends a run: one line for the console plus the untrimmed answer.
        private static HarnessOutputEvent NewResultEvent(string fullText, bool isError)
        {
            return new HarnessOutputEvent
            {
                FullText = fullText ?? string.Empty,
                IsError = isError,
                Kind = HarnessEventKinds.Result,
                Text = ConvertToEventText(fullText)
            };
        }

        // Reads a JSON value as text; anything that is not a JSON string is empty.
        private static string ReadText(JsonNode value)
        {
            var isText = value is JsonValue jsonValue && jsonValue.TryGetValue<string>(out _);

            return isText
                ? value.GetValue<string>()
                : string.Empty;
        }

        // Matches runs of whitespace, line breaks included, folded into one space for a one-line event text.
        [GeneratedRegex(pattern: @"\s+")]
        private static partial Regex WhitespacePattern();

        #endregion
    }

    /// <summary>
    /// Carries one event read from a line of harness output.
    /// </summary>
    /// <remarks>
    /// The reader's own shape, richer than the wire event: a result carries the untrimmed answer and its error flag,
    /// which the run uses for its result and status and does not send line by line.
    /// </remarks>
    public sealed class HarnessOutputEvent
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets the untrimmed final answer of a result event; empty on other events.
        /// </summary>
        public string FullText { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets whether a result event ends the run as failed; false on other events.
        /// </summary>
        public bool IsError { get; set; }

        /// <summary>
        /// Gets or sets what the event reports; one of the <see cref="HarnessEventKinds"/> values.
        /// </summary>
        public string Kind { get; set; }

        /// <summary>
        /// Gets or sets one line of text.
        /// </summary>
        public string Text { get; set; } = string.Empty;

        #endregion
    }
}
