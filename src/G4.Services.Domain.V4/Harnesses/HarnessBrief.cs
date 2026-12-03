using System.Collections.Generic;
using System.Linq;

namespace G4.Services.Domain.V4.Harnesses
{
    /// <summary>
    /// Writes the brief a Hub harness run hands to its agent: the user's prompt plus the rules of a remote run.
    /// </summary>
    /// <remarks>
    /// Compute-only, so its wording is unit tested. The brief is the whole prompt the agent receives on standard input.
    /// It differs from the VS Code extension's brief on purpose: the agent runs on the Hub machine, while the screens it
    /// records belong to the recorders' machines, so it sees and acts only through the tools of its tool servers and
    /// never through its own computer-use tools, which would see the Hub machine. Recording runs through each recorder
    /// server's recording tools; the Hub applies the authentication and keeps each stopped flow, so the agent handles no
    /// credentials and writes no flow files. The brief never holds the G4 authentication.
    /// </remarks>
    public static class HarnessBrief
    {
        #region *** Methods      ***

        /// <summary>
        /// Writes the brief text.
        /// </summary>
        /// <param name="prompt">What the user asked the agent to do.</param>
        /// <param name="recorders">The names of the recorders the agent records with; empty for a session that records
        /// nothing.</param>
        /// <param name="runFolder">The absolute folder the agent works in.</param>
        /// <returns>The brief, as Markdown.</returns>
        public static string GetBriefText(
            string prompt,
            IReadOnlyList<string> recorders,
            string runFolder
        )
        {
            // A recording run explains the recorders and their tools; a session works on the prompt with the Hub's tools.
            var names = recorders?.Where(predicate: name => !string.IsNullOrWhiteSpace(name)).ToArray() ?? [];
            var isRecording = names.Length > 0;
            var lines = new List<string>
            {
                "# G4 autonomous run on the G4 Hub",
                "",
                "## Your task",
                "",
                prompt?.Trim() ?? string.Empty,
                ""
            };

            lines.AddRange(collection: isRecording
                ? GetRecordingLines(recorders: names, runFolder)
                : GetSessionLines(runFolder));

            // State the rules that keep the agent on the recorders' screens and away from the Hub machine.
            lines.AddRange(collection:
            [
                "## Ground rules",
                "",
                $"- Use only the tools of your `{HarnessCommandLine.HubServerName}` and " +
                    $"`{HarnessCommandLine.RecorderServerPrefix}*` tool servers to see and act on the application.",
                "- Never use your own computer-use, browser, or screenshot tools: they see the machine you run on, not " +
                    "the machine you record.",
                "- Do not install software or change system settings.",
                "- Tool-server tools may load only when searched for. If you do not see them, search your tools (for " +
                    "example for \"GetScreenshot\") before you decide you cannot see the screen.",
                "- If you still cannot see or control the screen after that search, stop and say so instead of guessing.",
                "",
                "## When you are done",
                ""
            ]);

            lines.Add(item: isRecording
                ? "Make sure no recording is open, then end with a short summary: each scenario, its recorder, its " +
                    "recording id, its result, and anything the user needs to know."
                : "End with a short summary of what you did and anything the user needs to know.");

            return string.Join(separator: "\n", values: lines);
        }

        // Returns the brief section of a recording run: the recorders, their tools, and the recording rules.
        private static List<string> GetRecordingLines(string[] recorders, string runFolder)
        {
            var lines = new List<string>
            {
                "## How this run works",
                "",
                "You explore an application on the machine of a G4 recorder and record each scenario you are asked for " +
                    "as its own G4 flow.",
                $"Your work folder is `{runFolder}`. Write any file you need there and nowhere else; you do not need to " +
                    "save flows, the G4 Hub keeps them.",
                "",
                "Each recorder is its own tool server, reached through the G4 Hub:",
                ""
            };

            // Name every recorder with its tool server, so the agent picks the right screen.
            lines.AddRange(collection: recorders.Select(selector: name =>
                $"- Recorder `{name}`: the `{HarnessCommandLine.GetRecorderServerName(recorder: name)}` tool server."));

            lines.AddRange(collection:
            [
                "",
                "Every recorder server offers the same tools:",
                "",
                "- See the screen: g4.GetScreenshot, g4.ConvertScreenshotPoint, and g4.ResolveGroundedElement.",
                "- Act on the screen: g4.InvokePointerClick, g4.InvokePointerDrag, g4.InvokePointerScroll, " +
                    "g4.SendKeyboardKeys, g4.SendKeyboardText, g4.MovePointer, and g4.SetWindowFocus.",
                "- Record: g4.StartRecording, g4.StopRecording, and g4.GetRecordingStatus.",
                "",
                "## Recording rules",
                "",
                "1. List the scenarios first, each with the recorder it runs on.",
                "2. For each scenario, in order:",
                "   1. Prepare the application for it (open screens, reset data). This part is not recorded.",
                "   2. Start the recording with g4.StartRecording and `settings` set to `{}` on the scenario's recorder",
                "      server. The G4 Hub adds the credentials and the capture options. Keep the recording id it returns.",
                "      Do nothing in the application until the call returns.",
                "   3. Perform the scenario with the screen tools. Take a screenshot before every click. Do only what the",
                "      scenario needs, so the flow stays clean.",
                "   4. Stop the recording with g4.StopRecording and the recording id on the same server. The G4 Hub keeps",
                "      the flow.",
                "   5. Check the outcome with a screenshot and note it for your summary.",
                "3. Only one recording can be open on a recorder at a time. Always stop a recording before you start the",
                "   next one, also when the scenario failed.",
                ""
            ]);

            return lines;
        }

        // Returns the brief section of a session that records nothing: where its files go.
        private static List<string> GetSessionLines(string runFolder)
        {
            return
            [
                "## How this session works",
                "",
                "Work on the task above. Nothing is recorded in this session.",
                $"Your work folder is `{runFolder}`. Write any file you need there and nowhere else.",
                ""
            ];
        }

        #endregion
    }
}
