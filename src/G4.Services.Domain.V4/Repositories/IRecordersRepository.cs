using G4.Services.Domain.V4.Recordings;

using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Repositories
{
    /// <summary>
    /// Represents the Hub's recorder leg: a registry of named recorders and the MCP endpoint that routes to one.
    /// </summary>
    /// <remarks>
    /// A client that reaches only the Hub observes, points, grounds, and records on a recorder running elsewhere by
    /// calling the same tools the recorder itself serves; switching between the Hub and the recorder is a change of
    /// address only. Screen tools are forwarded unchanged. Recording tools run through the Hub's own recording
    /// sessions when the Hub can build a flow for the recorder's family, and are forwarded otherwise. An unknown
    /// recorder name is an ordinary outcome reported through the try-pattern, never an exception.
    /// </remarks>
    public interface IRecordersRepository
    {
        #region *** Methods      ***

        /// <summary>
        /// Lists the registered recorders.
        /// </summary>
        /// <returns>Detached copies, ordered by name.</returns>
        IReadOnlyList<RecorderEndpointModel> GetRecorders();

        /// <summary>
        /// Handles one MCP JSON-RPC request addressed to a registered recorder.
        /// </summary>
        /// <param name="recorder">The registered recorder the request is routed to.</param>
        /// <param name="request">The JSON-RPC request: <c>method</c>, <c>id</c>, and <c>params</c>.</param>
        /// <param name="cancellationToken">Stops a forwarded call or a recording start when the client disconnects.</param>
        /// <returns>
        /// The JSON-RPC response; null for a notification, which has no response. A recorder that does not answer is
        /// reported as a JSON-RPC error, never as an exception.
        /// </returns>
        Task<JsonNode> InvokeAsync(RecorderEndpointModel recorder, JsonObject request, CancellationToken cancellationToken);

        /// <summary>
        /// Removes a recorder from the registry.
        /// </summary>
        /// <param name="name">The recorder name.</param>
        /// <returns><c>true</c> when the recorder was registered; otherwise <c>false</c>.</returns>
        bool RemoveRecorder(string name);

        /// <summary>
        /// Registers a recorder, replacing an entry with the same name.
        /// </summary>
        /// <param name="recorder">The recorder name, family, and base address.</param>
        /// <returns>The stored entry, with its name and address in canonical form.</returns>
        /// <exception cref="ArgumentException">
        /// Thrown when the name, the family, or the base address is missing or not valid.
        /// </exception>
        RecorderEndpointModel SetRecorder(RecorderEndpointModel recorder);

        /// <summary>
        /// Finds a registered recorder by name.
        /// </summary>
        /// <param name="name">The recorder name, compared without regard to case.</param>
        /// <param name="recorder">A detached copy of the entry; null when the name is not registered.</param>
        /// <returns><c>true</c> when the name is registered; otherwise <c>false</c>.</returns>
        bool TryGetRecorder(string name, out RecorderEndpointModel recorder);

        #endregion
    }
}
