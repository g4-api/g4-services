using G4.Services.Domain.V4.Recordings;

using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Text.Json.Nodes;

namespace G4.Services.Domain.V4.Harnesses
{
    /// <summary>
    /// Names the agent command-line tools the Hub can run as a harness.
    /// </summary>
    /// <remarks>
    /// The type selects the command line, the tool-server (MCP) configuration, and the output reader of a run. The
    /// values match the harness types of the VS Code extension, so one name means the same tool in both runners.
    /// </remarks>
    public static class HarnessTypes
    {
        /// <summary>
        /// Claude Code: <c>claude --print --output-format stream-json</c>.
        /// </summary>
        public const string Claude = "claude";

        /// <summary>
        /// Codex: <c>codex exec --json</c>.
        /// </summary>
        public const string Codex = "codex";

        /// <summary>
        /// Hermes Agent: <c>hermes chat --format stream-json</c>.
        /// </summary>
        public const string Hermes = "hermes";

        /// <summary>
        /// OpenCode: <c>opencode run --format json</c>.
        /// </summary>
        public const string OpenCode = "opencode";

        /// <summary>
        /// Lists every harness type, in name order.
        /// </summary>
        public static readonly string[] All = [Claude, Codex, Hermes, OpenCode];
    }

    /// <summary>
    /// Names what one harness run event reports.
    /// </summary>
    /// <remarks>
    /// The kinds of the agent's own output match the event kinds of the VS Code extension's console, so a client
    /// renders a Hub run like a local one. <see cref="Run"/>, <see cref="Flow"/>, and <see cref="Completed"/> are added
    /// by the runner: the first names the run, the second reports a recording the agent stopped, and the last carries
    /// the result and is always the final event of a run.
    /// </remarks>
    public static class HarnessEventKinds
    {
        /// <summary>
        /// The run ended; the event carries the run result.
        /// </summary>
        public const string Completed = "completed";

        /// <summary>
        /// The agent or the Hub reported an error; the run goes on unless a result follows.
        /// </summary>
        public const string Error = "error";

        /// <summary>
        /// The agent stopped a recording and the Hub kept its flow for the result.
        /// </summary>
        public const string Flow = "flow";

        /// <summary>
        /// The agent reported what it started with: tools, skills, and tool servers.
        /// </summary>
        public const string Ready = "ready";

        /// <summary>
        /// The agent reported its final answer.
        /// </summary>
        public const string Result = "result";

        /// <summary>
        /// The Hub started the run; the event carries the run id that the stop route takes.
        /// </summary>
        public const string Run = "run";

        /// <summary>
        /// The agent named its session.
        /// </summary>
        public const string Session = "session";

        /// <summary>
        /// The agent wrote text.
        /// </summary>
        public const string Text = "text";

        /// <summary>
        /// The agent called a tool.
        /// </summary>
        public const string Tool = "tool";
    }

    /// <summary>
    /// Names how a harness run ended.
    /// </summary>
    public static class HarnessRunStatuses
    {
        /// <summary>
        /// The agent finished and reported success.
        /// </summary>
        public const string Completed = "completed";

        /// <summary>
        /// The agent reported a failure, ended with a failing exit code, or could not be started.
        /// </summary>
        public const string Failed = "failed";

        /// <summary>
        /// The run was stopped by the stop route or by the client disconnecting.
        /// </summary>
        public const string Stopped = "stopped";

        /// <summary>
        /// The run reached its time limit and was stopped.
        /// </summary>
        public const string TimedOut = "timedOut";
    }

    /// <summary>
    /// Describes the harness a run starts: which tool, which program, and how to start it.
    /// </summary>
    /// <remarks>
    /// The client sends the harness with every run request; the Hub keeps no harness settings. The same model is the
    /// harness of the VS Code extension's local runner, so one request runs on the client machine or on the Hub. The
    /// environment carries credentials such as a model provider key: the Hub sets it for the harness process only and
    /// never logs it or returns it.
    /// </remarks>
    public sealed class HarnessDefinitionModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets extra arguments placed before the Hub's own, for example a permission mode.
        /// </summary>
        /// <remarks>
        /// The Hub's own arguments follow them, so the Hub's output format, tool servers, and work folder apply.
        /// </remarks>
        public string[] Arguments { get; set; } = [];

        /// <summary>
        /// Gets or sets the reasoning effort; empty for the tool's own default.
        /// </summary>
        public string Effort { get; set; }

        /// <summary>
        /// Gets or sets environment values set for the harness process, for example a model provider key.
        /// </summary>
        /// <remarks>
        /// Never logged and never returned. For a Hermes harness, <c>HERMES_HOME</c> names the base home whose
        /// <c>config.yaml</c> and <c>.env</c> each run copies (the default Hermes home of the Hub's account when
        /// absent), and <c>HERMES_RUNTIME_DIR</c> the shared runtime (the base home when absent).
        /// </remarks>
        public Dictionary<string, string> Environment { get; set; } = [];

        /// <summary>
        /// Gets or sets the tool executable or a launcher (<c>.cmd</c> or <c>.bat</c>) on the Hub machine.
        /// </summary>
        /// <remarks>
        /// Empty runs the type's own command (for example <c>claude</c>) from the Hub's <c>PATH</c>. A bare name is
        /// looked up on the <c>PATH</c> too; a run whose executable cannot be found is refused.
        /// </remarks>
        public string Executable { get; set; }

        /// <summary>
        /// Gets or sets the model; empty for the tool's own default.
        /// </summary>
        public string Model { get; set; }

        /// <summary>
        /// Gets or sets the harness type; one of the <see cref="HarnessTypes"/> values.
        /// </summary>
        [Required]
        public string Type { get; set; }

        #endregion
    }

    /// <summary>
    /// Requests one harness run.
    /// </summary>
    /// <remarks>
    /// The shared run contract: the VS Code extension sends the same request to its local runner and to the Hub.
    /// </remarks>
    public sealed class HarnessRunRequestModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets the harness the run starts.
        /// </summary>
        [Required]
        public HarnessDefinitionModel Harness { get; set; }

        /// <summary>
        /// Gets or sets what the user asks the agent to do.
        /// </summary>
        [Required]
        public string Prompt { get; set; }

        /// <summary>
        /// Gets or sets the names of the registered recorders the agent records with.
        /// </summary>
        /// <remarks>
        /// Empty for a session that records nothing: the agent then gets the Hub's tools only and no screen. Each
        /// recorder reaches the agent as its own tool server and serves one run at a time.
        /// </remarks>
        public string[] Recorders { get; set; } = [];

        /// <summary>
        /// Gets or sets the start settings applied to every recording the agent starts.
        /// </summary>
        /// <remarks>
        /// Required when <see cref="Recorders"/> is not empty. It carries the G4 authentication and, optionally, one
        /// recorders entry with capture options; the recorder address always comes from the registry. The agent never
        /// sees these values: it starts a recording with empty settings and the Hub applies this template.
        /// </remarks>
        public RecordingSettingsModel Recording { get; set; }

        /// <summary>
        /// Gets or sets the longest this run may take, in minutes; 0 or less means no limit.
        /// </summary>
        public int TimeoutMinutes { get; set; }

        #endregion
    }

    /// <summary>
    /// Reports one thing that happened during a harness run.
    /// </summary>
    public sealed class HarnessRunEventModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets what the event reports; one of the <see cref="HarnessEventKinds"/> values.
        /// </summary>
        public string Kind { get; set; }

        /// <summary>
        /// Gets or sets the run result; set only on a <see cref="HarnessEventKinds.Completed"/> event.
        /// </summary>
        public HarnessRunResultModel Result { get; set; }

        /// <summary>
        /// Gets or sets the run id; set on every event, so a client can stop the run from any of them.
        /// </summary>
        public string RunId { get; set; }

        /// <summary>
        /// Gets or sets one line of text: the agent's words, the tool call, the error, or the session id.
        /// </summary>
        public string Text { get; set; }

        #endregion
    }

    /// <summary>
    /// Carries the outcome of a harness run: how it ended, the agent's final answer, and the recorded flows.
    /// </summary>
    /// <remarks>
    /// The Hub keeps nothing after the response ends, so this result is the only copy of the flows; a client that
    /// wants to keep them saves them on its side.
    /// </remarks>
    public sealed class HarnessRunResultModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets how long the run took, in milliseconds.
        /// </summary>
        public long DurationMilliseconds { get; set; }

        /// <summary>
        /// Gets or sets the errors the agent and the Hub reported, in order.
        /// </summary>
        public List<string> Errors { get; set; } = [];

        /// <summary>
        /// Gets or sets the harness exit code; null when the process never started or was stopped before it exited.
        /// </summary>
        public int? ExitCode { get; set; }

        /// <summary>
        /// Gets or sets the agent's final answer.
        /// </summary>
        public string FinalMessage { get; set; }

        /// <summary>
        /// Gets or sets the flows of the recordings the agent stopped, in the order it stopped them.
        /// </summary>
        public List<HarnessFlowModel> Flows { get; set; } = [];

        /// <summary>
        /// Gets or sets the harness type the run started.
        /// </summary>
        public string Harness { get; set; }

        /// <summary>
        /// Gets or sets the run id.
        /// </summary>
        public string RunId { get; set; }

        /// <summary>
        /// Gets or sets how the run ended; one of the <see cref="HarnessRunStatuses"/> values.
        /// </summary>
        public string Status { get; set; }

        #endregion
    }

    /// <summary>
    /// Carries one flow the agent recorded during a harness run.
    /// </summary>
    /// <remarks>
    /// The name, result, and note describe the scenario the flow belongs to. The VS Code extension's local runner
    /// fills them from its scenario ledger; the Hub leaves them empty, because its agent reports scenarios only in its
    /// final answer.
    /// </remarks>
    public sealed class HarnessFlowModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets the automation flow that stopping the recording returned.
        /// </summary>
        /// <remarks>
        /// Null for a recording that captured nothing, so the client still sees that the recording happened.
        /// </remarks>
        public JsonNode Flow { get; set; }

        /// <summary>
        /// Gets or sets the scenario name; empty when the runner does not know it.
        /// </summary>
        public string Name { get; set; }

        /// <summary>
        /// Gets or sets the agent's note on the scenario; empty when the runner does not know it.
        /// </summary>
        public string Note { get; set; }

        /// <summary>
        /// Gets or sets the name of the recorder the recording ran on.
        /// </summary>
        public string Recorder { get; set; }

        /// <summary>
        /// Gets or sets the recording id the agent started and stopped.
        /// </summary>
        public string RecordingId { get; set; }

        /// <summary>
        /// Gets or sets the agent's verdict on the scenario (passed, failed, or skipped); empty when the runner does
        /// not know it.
        /// </summary>
        public string Result { get; set; }

        #endregion
    }
}
