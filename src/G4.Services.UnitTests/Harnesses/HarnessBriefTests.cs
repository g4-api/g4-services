using G4.Services.Domain.V4.Harnesses;

using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace G4.Services.UnitTests.Harnesses
{
    [TestClass]
    [TestCategory("Harnesses")]
    [TestCategory("UnitTest")]
    public sealed class HarnessBriefTests
    {
        [TestMethod(DisplayName = "Verify that a recording brief names each recorder with its tool server, starts " +
            "recordings with empty settings, and forbids the agent's own computer-use tools.")]
        public void RecordingBriefTest()
        {
            // Act: write the brief of a run that records with two recorders.
            var brief = HarnessBrief.GetBriefText(
                prompt: "  Record the login.  ",
                recorders: ["desk", "sap-1"],
                runFolder: @"C:\runs\r1\work"
            );

            // Assert: the prompt leads, trimmed, and the work folder is named.
            Assert.Contains(substring: "## Your task\n\nRecord the login.\n", value: brief);
            Assert.Contains(substring: @"`C:\runs\r1\work`", value: brief);

            // Assert: each recorder is named with its own tool server.
            Assert.Contains(
                substring: "- Recorder `desk`: the `g4-recorder-desk` tool server.",
                value: brief
            );
            Assert.Contains(
                substring: "- Recorder `sap-1`: the `g4-recorder-sap-1` tool server.",
                value: brief
            );

            // Assert: recordings start with empty settings, so the agent never handles the credentials.
            Assert.Contains(
                substring: "with g4.StartRecording and `settings` set to `{}`",
                value: brief
            );
            Assert.DoesNotContain(substring: "token", value: brief);

            // Assert: the agent stays on the recorders' screens.
            Assert.Contains(
                substring: "Never use your own computer-use, browser, or screenshot tools",
                value: brief
            );
            Assert.Contains(substring: "its recording id", value: brief);
        }

        [TestMethod(DisplayName = "Verify that a session brief records nothing and has no recording rules.")]
        public void SessionBriefTest()
        {
            // Act: write the brief of a session without recorders.
            var brief = HarnessBrief.GetBriefText(
                prompt: "Summarize the flows.",
                recorders: [],
                runFolder: @"C:\runs\r2\work"
            );

            // Assert: the session says nothing is recorded and leaves the recording rules out.
            Assert.Contains(substring: "Nothing is recorded in this session.", value: brief);
            Assert.DoesNotContain(substring: "## Recording rules", value: brief);
            Assert.EndsWith(
                expectedSuffix: "End with a short summary of what you did and anything the user needs to know.",
                value: brief
            );
        }
    }
}
