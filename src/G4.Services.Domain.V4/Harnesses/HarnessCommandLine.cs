using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace G4.Services.Domain.V4.Harnesses
{
    /// <summary>
    /// Builds the command line, the environment, and the tool-server (MCP) configuration of one harness run.
    /// </summary>
    /// <remarks>
    /// Compute-only, so every rule is unit tested without starting a process: the run writes the returned files and
    /// starts the process. The prompt is never part of the command line; every harness reads it from standard input,
    /// which keeps it out of process lists and away from command-line quoting. Each harness gets exactly the tool
    /// servers the Hub names (its own <c>g4</c> server and, for a recording run, one route per recorder), so a Hub run
    /// never uses the tool servers or the computer-use tools of the Hub machine's own agent setup.
    /// </remarks>
    public static partial class HarnessCommandLine
    {
        #region *** Constants    ***

        /// <summary>
        /// The tool-server name of the Hub's own MCP endpoint in every harness configuration.
        /// </summary>
        public const string HubServerName = "g4";

        /// <summary>
        /// The start of the tool-server name of each recorder route; the recorder name follows it.
        /// </summary>
        public const string RecorderServerPrefix = "g4-recorder-";

        /// <summary>
        /// The file, inside the run folder, that receives the agent's final answer when the harness writes one.
        /// </summary>
        public const string FinalMessageFileName = "final-message.md";

        // Names the Claude Code tool-server configuration file written into the run folder.
        private const string ClaudeConfigFileName = "mcp-config.json";

        // Names the environment value that carries OpenCode's inline configuration; it is merged over the
        // configuration file a partition launcher sets, so the launcher's own settings stay in force.
        private const string OpenCodeConfigVariable = "OPENCODE_CONFIG_CONTENT";

        // Names the environment value that selects the Hermes home: configuration, keys, and sessions.
        private const string HermesHomeVariable = "HERMES_HOME";

        // Names the environment value that selects the shared Hermes runtime, so a per-run home needs no install.
        private const string HermesRuntimeVariable = "HERMES_RUNTIME_DIR";

        // Names the Hermes configuration file inside a home.
        private const string HermesConfigFileName = "config.yaml";

        #endregion

        #region *** Methods      ***

        /// <summary>
        /// Gets the tool-server name of a recorder's route.
        /// </summary>
        /// <param name="recorder">The registered recorder name.</param>
        /// <returns>The tool-server name, for example <c>g4-recorder-desk</c>.</returns>
        public static string GetRecorderServerName(string recorder)
        {
            return RecorderServerPrefix + recorder;
        }

        /// <summary>
        /// Builds the launch of one harness run.
        /// </summary>
        /// <param name="options">The harness with its model and effort, the run folders, and the tool servers.</param>
        /// <returns>The arguments, the environment values, and the files to write before the process starts.</returns>
        /// <exception cref="ArgumentException">The harness type is unknown, or a Hermes base configuration already
        /// declares tool servers.</exception>
        public static HarnessLaunchModel NewLaunch(HarnessLaunchOptions options)
        {
            // Require the options and the harness they describe before reading any value.
            ArgumentNullException.ThrowIfNull(argument: options);
            ArgumentNullException.ThrowIfNull(argument: options.Harness);

            // The harness's extra arguments come first, so a permission mode or profile applies to the whole run.
            var launch = new HarnessLaunchModel();
            launch.Arguments.AddRange(collection: options.Harness.Arguments ?? []);

            // Copy the harness environment; the type-specific values below take precedence over it.
            foreach (var (name, value) in options.Harness.Environment ?? [])
            {
                launch.Environment[name] = value;
            }

            // Add the type's own arguments, configuration, and environment.
            switch (options.Harness.Type)
            {
                case HarnessTypes.Claude:
                    SetClaudeLaunch(launch, options);
                    break;

                case HarnessTypes.Codex:
                    SetCodexLaunch(launch, options);
                    break;

                case HarnessTypes.Hermes:
                    SetHermesLaunch(launch, options);
                    break;

                case HarnessTypes.OpenCode:
                    SetOpenCodeLaunch(launch, options);
                    break;

                default:
                    var message = $"The harness type '{options.Harness.Type}' is unknown.";
                    throw new ArgumentException(message, paramName: nameof(options));
            }

            return launch;
        }

        // Builds the YAML block that declares the run's tool servers for Hermes, one HTTP server per entry.
        private static string NewHermesServersYaml(IReadOnlyDictionary<string, string> servers)
        {
            var builder = new StringBuilder();
            builder.AppendLine(value: "mcp_servers:");

            // Quote every URL as JSON text, which is also a valid YAML double-quoted scalar.
            foreach (var (name, url) in servers)
            {
                builder.AppendLine(value: $"  {name}:");
                builder.AppendLine(value: $"    url: {JsonSerializer.Serialize(value: url)}");
            }

            return builder.ToString();
        }

        // Adds the Claude Code launch: stream-json output (which requires --verbose), the run folder as an extra
        // working directory, and a tool-server file used strictly, so only the Hub's servers load. The servers are
        // allowed as a whole, because print mode refuses any tool the user did not allow.
        private static void SetClaudeLaunch(HarnessLaunchModel launch, HarnessLaunchOptions options)
        {
            launch.Arguments.AddRange(collection: ["--print", "--output-format", "stream-json", "--verbose"]);
            AddOptional(launch.Arguments, name: "--model", value: options.Harness.Model);
            AddOptional(launch.Arguments, name: "--effort", value: options.Harness.Effort);

            // Write the tool servers as HTTP servers into the run folder.
            var servers = new JsonObject();
            foreach (var (name, url) in options.ToolServers)
            {
                servers[name] = new JsonObject { ["type"] = "http", ["url"] = url };
            }

            var configPath = Path.Combine(options.RunFolder, ClaudeConfigFileName);
            var configuration = new JsonObject { ["mcpServers"] = servers };
            launch.Files[configPath] = configuration.ToJsonString(options: new JsonSerializerOptions { WriteIndented = true });

            // Load only that file, and allow every tool of its servers.
            var allowedTools = string.Join(
                separator: ",",
                values: options.ToolServers.Keys.Select(selector: name => $"mcp__{name}")
            );
            launch.Arguments.AddRange(collection: ["--add-dir", options.RunFolder, "--mcp-config", configPath, "--strict-mcp-config"]);
            launch.Arguments.AddRange(collection: ["--allowedTools", allowedTools]);
        }

        // Adds the Codex launch: JSONL output, the run folder as the working root, the final answer written into the
        // run folder, the effort as a configuration override, one configuration override per tool server, and a
        // trailing dash that reads the prompt from standard input.
        private static void SetCodexLaunch(HarnessLaunchModel launch, HarnessLaunchOptions options)
        {
            var finalMessagePath = Path.Combine(options.RunFolder, FinalMessageFileName);
            launch.Arguments.AddRange(collection: ["exec", "--json", "--skip-git-repo-check", "-C", options.RunFolder, "-o", finalMessagePath]);
            AddOptional(launch.Arguments, name: "-m", value: options.Harness.Model);

            if (!string.IsNullOrWhiteSpace(options.Harness.Effort))
            {
                launch.Arguments.AddRange(collection: ["-c", $"model_reasoning_effort={options.Harness.Effort}"]);
            }

            // Declare each tool server as a streamable HTTP server, quoted as a TOML string.
            foreach (var (name, url) in options.ToolServers)
            {
                launch.Arguments.AddRange(collection: ["-c", $"mcp_servers.{name}.url={JsonSerializer.Serialize(value: url)}"]);
            }

            launch.Arguments.Add(item: "-");
        }

        // Adds the Hermes launch: a one-shot run with stream-json output that reads the prompt from standard input,
        // approves its own tool calls, and works in the run folder. Hermes reads tool servers only from its home, so
        // the run gets its own home: the base home's configuration plus the run's servers, over the shared runtime.
        private static void SetHermesLaunch(HarnessLaunchModel launch, HarnessLaunchOptions options)
        {
            launch.Arguments.AddRange(collection: ["chat", "--query-file", "-", "--format", "stream-json", "--yolo"]);
            AddOptional(launch.Arguments, name: "-m", value: options.Harness.Model);
            AddOptional(launch.Arguments, name: "--reasoning", value: options.Harness.Effort);
            launch.Arguments.AddRange(collection: ["--in", options.RunFolder]);

            // Refuse a base configuration that already declares tool servers: a second block is invalid YAML, and the
            // run must use only the Hub's servers.
            var baseConfiguration = options.HermesBaseConfiguration ?? string.Empty;
            if (HermesServersPattern().IsMatch(input: baseConfiguration))
            {
                var message = "The Hermes base configuration declares mcp_servers; remove them, because a Hub run uses " +
                    "only the Hub's tool servers.";
                throw new ArgumentException(message, paramName: nameof(options));
            }

            // Write the run's configuration into its own home, and point Hermes at that home over the shared runtime.
            var separator = baseConfiguration.Length > 0 && !baseConfiguration.EndsWith(value: '\n')
                ? Environment.NewLine
                : string.Empty;
            var configuration = baseConfiguration + separator + NewHermesServersYaml(servers: options.ToolServers);
            launch.Files[Path.Combine(options.HermesHome, HermesConfigFileName)] = configuration;

            var runtime = options.Harness.Environment?.GetValueOrDefault(key: HermesRuntimeVariable);
            launch.Environment[HermesHomeVariable] = options.HermesHome;
            launch.Environment[HermesRuntimeVariable] = string.IsNullOrWhiteSpace(runtime)
                ? options.HermesBaseHome ?? string.Empty
                : runtime;
        }

        // Adds the OpenCode launch: JSONL output, the run folder as the working folder, and the effort as the model
        // variant; the tool servers are inline configuration, merged over any configuration file a launcher sets.
        private static void SetOpenCodeLaunch(
            HarnessLaunchModel launch,
            HarnessLaunchOptions options
        )
        {
            launch.Arguments.AddRange(collection: ["run", "--format", "json", "--dir", options.RunFolder]);
            AddOptional(launch.Arguments, name: "--model", value: options.Harness.Model);
            AddOptional(launch.Arguments, name: "--variant", value: options.Harness.Effort);

            // Declare each tool server as an enabled remote server.
            var servers = new JsonObject();
            foreach (var (name, url) in options.ToolServers)
            {
                servers[name] = new JsonObject { ["type"] = "remote", ["url"] = url, ["enabled"] = true };
            }

            launch.Environment[OpenCodeConfigVariable] = new JsonObject { ["mcp"] = servers }.ToJsonString();
        }

        // Adds a named option when its value is set; an empty value leaves the tool's own default in place.
        private static void AddOptional(List<string> arguments, string name, string value)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                return;
            }

            arguments.AddRange(collection: [name, value.Trim()]);
        }

        // Matches a top-level mcp_servers key in a Hermes configuration; commented lines do not match.
        [GeneratedRegex(pattern: @"^mcp_servers\s*:", options: RegexOptions.Multiline)]
        private static partial Regex HermesServersPattern();

        #endregion
    }

    /// <summary>
    /// Carries the inputs of one harness launch.
    /// </summary>
    public sealed class HarnessLaunchOptions
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets the harness to launch: its type, extra arguments, and environment.
        /// </summary>
        public HarnessDefinitionModel Harness { get; set; }

        /// <summary>
        /// Gets or sets the Hermes base home, the shared runtime unless the harness names another; used only for a
        /// Hermes harness.
        /// </summary>
        public string HermesBaseHome { get; set; }

        /// <summary>
        /// Gets or sets the text of the Hermes base home's configuration; used only for a Hermes harness.
        /// </summary>
        public string HermesBaseConfiguration { get; set; }

        /// <summary>
        /// Gets or sets the run's own Hermes home; used only for a Hermes harness.
        /// </summary>
        public string HermesHome { get; set; }

        /// <summary>
        /// Gets or sets the absolute run folder the agent works in.
        /// </summary>
        public string RunFolder { get; set; }

        /// <summary>
        /// Gets or sets the tool servers the agent gets, by name, each with its MCP URL.
        /// </summary>
        public Dictionary<string, string> ToolServers { get; set; } = [];

        #endregion
    }

    /// <summary>
    /// Carries what starting one harness run needs: its arguments, its environment, and the files to write first.
    /// </summary>
    public sealed class HarnessLaunchModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets the arguments passed to the harness executable, in order.
        /// </summary>
        public List<string> Arguments { get; } = [];

        /// <summary>
        /// Gets the environment values set for the harness process, over the Hub's own environment.
        /// </summary>
        public Dictionary<string, string> Environment { get; } = new(comparer: StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// Gets the files to write before the process starts, by absolute path, with their text.
        /// </summary>
        public Dictionary<string, string> Files { get; } = new(comparer: StringComparer.OrdinalIgnoreCase);

        #endregion
    }
}
