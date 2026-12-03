using G4.Services.Domain.V4.Harnesses;

using Microsoft.VisualStudio.TestTools.UnitTesting;

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;

namespace G4.Services.UnitTests.Harnesses
{
    [TestClass]
    [TestCategory("Harnesses")]
    [TestCategory("UnitTest")]
    public sealed class HarnessCommandLineTests
    {
        // The work folder every launch in these tests uses; nothing is written, so it never has to exist.
        private const string RunFolder = @"C:\runs\r1\work";

        // The Hermes home every launch in these tests uses; nothing is written, so it never has to exist.
        private const string HermesHome = @"C:\runs\r1\hermes";

        [TestMethod(DisplayName = "Verify that a Claude launch loads only the run's tool servers, allows their tools, and " +
            "keeps the harness arguments first.")]
        public void ClaudeLaunchTest()
        {
            // Arrange: a Claude harness with a permission argument, a model, and an effort.
            var options = NewOptions(type: HarnessTypes.Claude, model: "opus", effort: "high");
            options.Harness.Arguments = ["--permission-mode", "default"];

            // Act: build the launch.
            var launch = HarnessCommandLine.NewLaunch(options);

            // Assert: the harness arguments come first, then stream-json output with the model and effort.
            CollectionAssert.AreEqual(
                expected: new[] { "--permission-mode", "default", "--print" },
                actual: launch.Arguments.Take(3).ToArray()
            );
            Assert.AreEqual(expected: "opus", actual: ValueAfter(launch, name: "--model"));
            Assert.AreEqual(expected: "high", actual: ValueAfter(launch, name: "--effort"));

            // Assert: only the written configuration file loads, and every tool of its servers is allowed.
            var configPath = ValueAfter(launch, name: "--mcp-config");
            Assert.Contains(expected: "--strict-mcp-config", collection: launch.Arguments);
            Assert.AreEqual(
                expected: "mcp__g4,mcp__g4-recorder-desk",
                actual: ValueAfter(launch, name: "--allowedTools")
            );

            // Assert: the configuration declares both servers as HTTP servers.
            var configuration = JsonNode.Parse(json: launch.Files[configPath]);
            Assert.AreEqual(
                expected: "http",
                actual: configuration["mcpServers"]["g4-recorder-desk"]["type"].GetValue<string>()
            );
            Assert.AreEqual(
                expected: "http://localhost:9944/r",
                actual: configuration["mcpServers"]["g4-recorder-desk"]["url"].GetValue<string>()
            );
        }

        [TestMethod(DisplayName = "Verify that a Codex launch declares each tool server as a configuration override and " +
            "reads the prompt from standard input.")]
        public void CodexLaunchTest()
        {
            // Arrange: a Codex harness with an effort and no model.
            var options = NewOptions(type: HarnessTypes.Codex, model: "", effort: "medium");

            // Act: build the launch.
            var launch = HarnessCommandLine.NewLaunch(options);

            // Assert: the effort and both servers are configuration overrides, quoted as TOML strings.
            Assert.Contains(
                expected: "model_reasoning_effort=medium",
                collection: launch.Arguments
            );
            Assert.Contains(
                expected: "mcp_servers.g4.url=\"http://localhost:9944/g\"",
                collection: launch.Arguments
            );
            Assert.Contains(
                expected: "mcp_servers.g4-recorder-desk.url=\"http://localhost:9944/r\"",
                collection: launch.Arguments
            );

            // Assert: no model is named, the final answer goes to the run folder, and the prompt comes from stdin.
            Assert.DoesNotContain(notExpected: "-m", collection: launch.Arguments);
            Assert.AreEqual(
                expected: Path.Combine(RunFolder, "final-message.md"),
                actual: ValueAfter(launch, name: "-o")
            );
            Assert.AreEqual(expected: "-", actual: launch.Arguments[^1]);
        }

        [TestMethod(DisplayName = "Verify that an OpenCode launch passes the tool servers as inline configuration.")]
        public void OpenCodeLaunchTest()
        {
            // Arrange: an OpenCode harness whose effort is the model variant.
            var options = NewOptions(
                type: HarnessTypes.OpenCode,
                model: "gateway/beam",
                effort: "low"
            );

            // Act: build the launch.
            var launch = HarnessCommandLine.NewLaunch(options);

            // Assert: the model and variant are arguments, and both servers are enabled remote servers.
            Assert.AreEqual(expected: "gateway/beam", actual: ValueAfter(launch, name: "--model"));
            Assert.AreEqual(expected: "low", actual: ValueAfter(launch, name: "--variant"));
            var configuration = JsonNode.Parse(json: launch.Environment["OPENCODE_CONFIG_CONTENT"]);
            Assert.AreEqual(
                expected: "remote",
                actual: configuration["mcp"]["g4"]["type"].GetValue<string>()
            );
            Assert.IsTrue(condition: configuration["mcp"]["g4-recorder-desk"]["enabled"].GetValue<bool>());
        }

        [TestMethod(DisplayName = "Verify that a Hermes launch runs in its own home over the shared runtime and appends " +
            "the run's tool servers to the base configuration.")]
        public void HermesLaunchTest()
        {
            // Arrange: a Hermes harness with a base home and a base configuration that names a provider.
            var options = NewOptions(type: HarnessTypes.Hermes, model: "nemotron", effort: "low");
            options.HermesBaseHome = @"E:\tools\hermes";
            options.HermesBaseConfiguration = "model:\n  provider: g4gateway";

            // Act: build the launch.
            var launch = HarnessCommandLine.NewLaunch(options);

            // Assert: a one-shot stream-json run that reads stdin, approves its own calls, and works in the run folder.
            CollectionAssert.AreEqual(
                expected: new[] { "chat", "--query-file", "-", "--format", "stream-json", "--yolo" },
                actual: launch.Arguments.Take(6).ToArray()
            );
            Assert.AreEqual(expected: "low", actual: ValueAfter(launch, name: "--reasoning"));
            Assert.AreEqual(expected: RunFolder, actual: ValueAfter(launch, name: "--in"));

            // Assert: the run's home replaces the base home, and the runtime falls back to the base home.
            Assert.AreEqual(expected: HermesHome, actual: launch.Environment["HERMES_HOME"]);
            Assert.AreEqual(
                expected: @"E:\tools\hermes",
                actual: launch.Environment["HERMES_RUNTIME_DIR"]
            );

            // Assert: the base configuration is kept and followed by the run's servers.
            var configuration = launch.Files[Path.Combine(HermesHome, "config.yaml")];
            Assert.StartsWith(
                expectedPrefix: "model:\n  provider: g4gateway",
                value: configuration
            );
            Assert.Contains(substring: "  g4-recorder-desk:", value: configuration);
            Assert.Contains(
                substring: "    url: \"http://localhost:9944/r\"",
                value: configuration
            );
        }

        [TestMethod(DisplayName = "Verify that a Hermes base configuration with its own tool servers and an unknown " +
            "harness type are refused.")]
        public void RefusedLaunchTest()
        {
            // Arrange: a Hermes base configuration that declares tool servers, and a harness of an unknown type.
            var hermes = NewOptions(type: HarnessTypes.Hermes, model: "", effort: "");
            hermes.HermesBaseConfiguration = "mcp_servers:\n  other:\n    url: http://elsewhere";
            var unknown = NewOptions(type: "copilot", model: "", effort: "");

            // Act and assert: both launches are refused with an argument error.
            Assert.ThrowsExactly<ArgumentException>(action: () => HarnessCommandLine.NewLaunch(options: hermes));
            Assert.ThrowsExactly<ArgumentException>(action: () => HarnessCommandLine.NewLaunch(options: unknown));
        }

        // Builds launch options for one harness type with the two tool servers every recording run gets.
        private static HarnessLaunchOptions NewOptions(string type, string model, string effort)
        {
            var harness = new HarnessDefinitionModel
            {
                Effort = effort,
                Executable = "tool.exe",
                Model = model,
                Type = type
            };

            return new HarnessLaunchOptions
            {
                Harness = harness,
                HermesHome = HermesHome,
                RunFolder = RunFolder,
                ToolServers = new Dictionary<string, string>
                {
                    ["g4"] = "http://localhost:9944/g",
                    ["g4-recorder-desk"] = "http://localhost:9944/r"
                }
            };
        }

        // Reads the value that follows a named option in the launch arguments.
        private static string ValueAfter(HarnessLaunchModel launch, string name)
        {
            var index = launch.Arguments.IndexOf(item: name);
            Assert.IsGreaterThanOrEqualTo(
                lowerBound: 0,
                value: index,
                message: $"The launch has no {name} option."
            );

            return launch.Arguments[index + 1];
        }
    }
}
