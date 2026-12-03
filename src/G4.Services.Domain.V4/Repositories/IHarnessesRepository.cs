using G4.Services.Domain.V4.Harnesses;

using System.Collections.Generic;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Repositories
{
    /// <summary>
    /// Runs agent harnesses on the Hub machine for clients that reach only the Hub.
    /// </summary>
    /// <remarks>
    /// The round trip of a remote autonomous run: the client asks the Hub, the Hub starts the harness, the harness
    /// calls the Hub's tool servers, the Hub forwards the recorder calls to the recorders, and the harness's events and
    /// result flow back through the Hub to the client. Every request carries its harness; the Hub keeps no harness
    /// settings. Runs live in memory for the length of the request that started them; nothing is kept after a run ends.
    /// </remarks>
    public interface IHarnessesRepository
    {
        #region *** Methods      ***

        /// <summary>
        /// Lists the harness types the Hub can run.
        /// </summary>
        /// <returns>The types, in name order.</returns>
        IReadOnlyList<string> GetHarnessTypes();

        /// <summary>
        /// Serves one MCP request of a run's recorder route.
        /// </summary>
        /// <remarks>
        /// The request is forwarded to the recorder like the recorder leg does, with two additions:
        /// <c>g4.StartRecording</c> runs with the run's recording settings in place of the agent's, so the agent never
        /// handles the credentials, and the flow of every <c>g4.StopRecording</c> is kept for the run's result.
        /// </remarks>
        /// <param name="run">The run whose recorder the request is for.</param>
        /// <param name="recorder">The name of one of the run's recorders.</param>
        /// <param name="request">The JSON-RPC request.</param>
        /// <param name="cancellationToken">Cancels the forwarded call.</param>
        /// <returns>The JSON-RPC response, or null for a notification.</returns>
        /// <exception cref="System.ArgumentException">The run does not record with the recorder.</exception>
        Task<JsonNode> InvokeMcpAsync(
            HarnessRun run,
            string recorder,
            JsonObject request,
            CancellationToken cancellationToken
        );

        /// <summary>
        /// Starts a run of the requested harness and returns it at once.
        /// </summary>
        /// <remarks>
        /// The run removes itself from the run table when it ends. A recorder serves one run at a time.
        /// </remarks>
        /// <param name="request">The run request, with its harness.</param>
        /// <param name="hubUrl">The address the harness reaches the Hub at; the harness runs on the Hub machine.</param>
        /// <returns>The started run, whose events and completion the caller reads.</returns>
        /// <exception cref="System.ArgumentException">The harness type is unknown, the executable is not found, the
        /// prompt is missing, a recorder is not registered or named twice, or a recording run has no recording
        /// settings.</exception>
        /// <exception cref="System.InvalidOperationException">A recorder already serves another run.</exception>
        HarnessRun StartRun(HarnessRunRequestModel request, string hubUrl);

        /// <summary>
        /// Stops a running run.
        /// </summary>
        /// <param name="id">The run id.</param>
        /// <returns>True when a running run was stopped; false when no run has this id.</returns>
        bool StopRun(string id);

        /// <summary>
        /// Looks up a running run by id.
        /// </summary>
        /// <param name="id">The run id.</param>
        /// <param name="run">The run; null when no running run has this id.</param>
        /// <returns>True when the run is running.</returns>
        bool TryGetRun(string id, out HarnessRun run);

        #endregion
    }
}
