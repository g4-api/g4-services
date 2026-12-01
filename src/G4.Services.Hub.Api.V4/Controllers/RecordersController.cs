using G4.Models;
using G4.Services.Domain.V4;
using G4.Services.Domain.V4.Recordings;

using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

using Swashbuckle.AspNetCore.Annotations;

using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Net.Mime;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Hub.Api.V4.Controllers
{
    [ApiController]
    [Route("/api/v4/g4/[controller]")]
    [SwaggerTag(description: Catalog.Tag)]
    [ApiExplorerSettings(GroupName = "G4 Hub")]
    public class RecordersController(IDomain domain) : ControllerBase
    {
        #region *** Fields       ***
        // The domain service whose recorders repository owns the registry and the recorder leg.
        private readonly IDomain _domain = domain;
        #endregion

        #region *** Methods      ***
        [HttpGet]
        [SwaggerOperation(
            Summary = Catalog.GetRecorders.Summary,
            Description = Catalog.GetRecorders.Description,
            Tags = [Catalog.Group])]
        [SwaggerResponse(StatusCodes.Status200OK,
            description: Catalog.GetRecorders.Responses.Ok,
            type: typeof(IEnumerable<RecorderEndpointModel>),
            contentTypes: MediaTypeNames.Application.Json)]
        public IActionResult GetRecorders()
        {
            return Ok(value: _domain.G4.Recorders.GetRecorders());
        }

        [HttpPost("{name}/mcp")]
        [Consumes(MediaTypeNames.Application.Json)]
        [SwaggerOperation(
            Summary = Catalog.InvokeMcp.Summary,
            Description = Catalog.InvokeMcp.Description,
            Tags = [Catalog.Group])]
        [SwaggerResponse(StatusCodes.Status200OK,
            description: Catalog.InvokeMcp.Responses.Ok,
            type: typeof(JsonObject),
            contentTypes: MediaTypeNames.Application.Json)]
        [SwaggerResponse(StatusCodes.Status202Accepted, description: Catalog.InvokeMcp.Responses.Accepted)]
        [SwaggerResponse(StatusCodes.Status404NotFound,
            description: Catalog.InvokeMcp.Responses.NotFound,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson)]
        public async Task<IActionResult> InvokeMcpAsync(
            [SwaggerParameter(description: Catalog.InvokeMcp.Parameters.Name, Required = true)] string name,
            [FromBody][Required][SwaggerRequestBody(description: Catalog.InvokeMcp.Parameters.Request, Required = true)] JsonObject request,
            CancellationToken cancellationToken)
        {
            // An unknown recorder is an ordinary outcome: answer 404 with a body instead of failing the request.
            if (!_domain.G4.Recorders.TryGetRecorder(name, out var recorder))
            {
                return NotFound(value: NewNotFoundError(controller: this, name));
            }

            // Route the request; the repository forwards it or runs it, and reports recorder failures as JSON-RPC.
            var response = await _domain.G4.Recorders
                .InvokeAsync(recorder, request, cancellationToken)
                .ConfigureAwait(false);

            // A notification has no response body; acknowledge it as the recorders themselves do.
            return response is null
                ? Accepted()
                : Ok(value: response);
        }

        [HttpDelete("{name}")]
        [SwaggerOperation(
            Summary = Catalog.RemoveRecorder.Summary,
            Description = Catalog.RemoveRecorder.Description,
            Tags = [Catalog.Group])]
        [SwaggerResponse(StatusCodes.Status204NoContent, description: Catalog.RemoveRecorder.Responses.NoContent)]
        [SwaggerResponse(StatusCodes.Status404NotFound,
            description: Catalog.RemoveRecorder.Responses.NotFound,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson)]
        public IActionResult RemoveRecorder(
            [SwaggerParameter(description: Catalog.RemoveRecorder.Parameters.Name, Required = true)] string name)
        {
            // Report a name that was not registered, so a client can tell a typo from a completed removal.
            return _domain.G4.Recorders.RemoveRecorder(name)
                ? NoContent()
                : NotFound(value: NewNotFoundError(controller: this, name));
        }

        [HttpPut("{name}")]
        [Consumes(MediaTypeNames.Application.Json)]
        [SwaggerOperation(
            Summary = Catalog.SetRecorder.Summary,
            Description = Catalog.SetRecorder.Description,
            Tags = [Catalog.Group])]
        [SwaggerResponse(StatusCodes.Status200OK,
            description: Catalog.SetRecorder.Responses.Ok,
            type: typeof(RecorderEndpointModel),
            contentTypes: MediaTypeNames.Application.Json)]
        [SwaggerResponse(StatusCodes.Status400BadRequest,
            description: Catalog.SetRecorder.Responses.BadRequest,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson)]
        public IActionResult SetRecorder(
            [SwaggerParameter(description: Catalog.SetRecorder.Parameters.Name, Required = true)] string name,
            [FromBody][Required][SwaggerRequestBody(description: Catalog.SetRecorder.Parameters.Recorder, Required = true)] RecorderEndpointModel recorder)
        {
            // The route names the recorder; a name in the body is ignored so the two can never disagree.
            recorder.Name = name;

            // Validation failures surface as 400 through the shared error pipeline.
            return Ok(value: _domain.G4.Recorders.SetRecorder(recorder));
        }

        // Builds the 404 body for a recorder name that is not registered, so a client can tell a wrong name
        // from a missing route.
        private static GenericErrorModel NewNotFoundError(ControllerBase controller, string name)
        {
            return new GenericErrorModel(controller.HttpContext)
                .AddError(name: "name", value: $"Recorder '{name}' is not registered.");
        }
        #endregion

        #region *** Nested Types ***
        // Holds the published wording of every route, one entry per action in member order. The text is a
        // published wire contract: clients read it in the Hub's OpenAPI document.
        private static class Catalog
        {
            public const string Group = "Recorders";
            public const string Tag = "Keeps the registry of recorders the {hub} can route to by name and serves one MCP " +
                "endpoint per registered recorder. A client that reaches only the {hub} calls the recorder's own tools " +
                "through it: screen tools are forwarded unchanged, and recording tools run through the {hub}'s recording " +
                "sessions when the {hub} can build a flow for the recorder's family.";

            // Holds wording reused by several routes; entries alias these constants instead of copying the text.
            private static class Common
            {
                public const string Name = "The recorder name.";
                public const string NotFound = "No recorder is registered under this name.";
            }

            // Wording of the route that lists the registered recorders.
            public static class GetRecorders
            {
                public const string Summary = "List the registered recorders";
                public const string Description = "Returns every recorder the {hub} can route to, ordered by name.";

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string Ok = "The registered recorders.";
                }
            }

            // Wording of the recorder leg's MCP endpoint.
            public static class InvokeMcp
            {
                public const string Summary = "Handle MCP JSON-RPC requests for one recorder";
                public const string Description = "Serves the MCP endpoint of a registered recorder through the {hub}: " +
                    "initialize, tools/list, and tools/call. The tools are the recorder's own, so a client can point " +
                    "at the recorder or at this route without changing its calls. g4.StartRecording, " +
                    "g4.StopRecording, and g4.GetRecordingStatus run through the {hub}'s recording sessions for a UIA " +
                    "recorder (stop returns the automation flow) and are forwarded for other families (stop returns " +
                    "the raw events). A recorder that does not answer is reported as a JSON-RPC error.";

                // Parameter wording, one constant per action parameter.
                public static class Parameters
                {
                    public const string Name = Common.Name;
                    public const string Request = "The JSON-RPC request: method, id, and params.";
                }

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string Accepted = "A notification was acknowledged; it has no response body.";
                    public const string NotFound = Common.NotFound;
                    public const string Ok = "The JSON-RPC response, from the recorder or from the {hub}.";
                }
            }

            // Wording of the route that removes a recorder from the registry.
            public static class RemoveRecorder
            {
                public const string Summary = "Remove a recorder";
                public const string Description = "Removes a recorder from the registry. Its MCP endpoint stops " +
                    "answering at once; a recording already running on it is not stopped.";

                // Parameter wording, one constant per action parameter.
                public static class Parameters
                {
                    public const string Name = Common.Name;
                }

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string NoContent = "The recorder was removed.";
                    public const string NotFound = Common.NotFound;
                }
            }

            // Wording of the route that registers a recorder.
            public static class SetRecorder
            {
                public const string Summary = "Register a recorder";
                public const string Description = "Registers a recorder under a name, or replaces the entry of that " +
                    "name. The registry is the allow-list of the recorder leg and lives in memory; recorders listed " +
                    "under G4:Recorders in the {hub} settings are registered at startup.";

                // Parameter wording, one constant per action parameter.
                public static class Parameters
                {
                    public const string Name = "The recorder name: 1 to 64 letters, digits, dashes, or underscores.";
                    public const string Recorder = "The recorder family (uia or sap) and its base address, an absolute " +
                        "HTTP(S) origin such as http://machine:9955.";
                }

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string BadRequest = "The name, the family, or the base address is not valid.";
                    public const string Ok = "The registered recorder, in canonical form.";
                }
            }
        }
        #endregion
    }
}
