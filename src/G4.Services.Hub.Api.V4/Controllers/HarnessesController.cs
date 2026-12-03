using G4.Models;
using G4.Services.Domain.V4;
using G4.Services.Domain.V4.Harnesses;
using G4.Settings;

using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

using Swashbuckle.AspNetCore.Annotations;

using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Net.Mime;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Hub.Api.V4.Controllers
{
    [ApiController]
    [Route("/api/v4/g4/[controller]")]
    [SwaggerTag(description: Catalog.Tag)]
    [ApiExplorerSettings(GroupName = "G4 Hub")]
    public class HarnessesController(IDomain domain) : ControllerBase
    {
        #region *** Constants    ***

        // Names the media type of the run event stream.
        private const string EventStreamMediaType = "text/event-stream";

        #endregion

        #region *** Fields       ***

        // The domain service whose harnesses repository owns the running runs and whose recorders repository names
        // the registered recorders.
        private readonly IDomain _domain = domain;

        #endregion

        #region *** Methods      ***

        [HttpGet]
        [SwaggerOperation(
            Summary = Catalog.GetHarnesses.Summary,
            Description = Catalog.GetHarnesses.Description,
            Tags = [Catalog.Group]
        )]
        [SwaggerResponse(
            StatusCodes.Status200OK,
            description: Catalog.GetHarnesses.Responses.Ok,
            type: typeof(IEnumerable<string>),
            contentTypes: MediaTypeNames.Application.Json
        )]
        public IActionResult GetHarnesses()
        {
            return Ok(value: _domain.G4.Harnesses.GetHarnessTypes());
        }

        [HttpPost("runs/{id}/recorders/{name}/mcp")]
        [Consumes(MediaTypeNames.Application.Json)]
        [SwaggerOperation(
            Summary = Catalog.InvokeRunMcp.Summary,
            Description = Catalog.InvokeRunMcp.Description,
            Tags = [Catalog.Group]
        )]
        [SwaggerResponse(
            StatusCodes.Status200OK,
            description: Catalog.InvokeRunMcp.Responses.Ok,
            type: typeof(JsonObject),
            contentTypes: MediaTypeNames.Application.Json
        )]
        [SwaggerResponse(
            StatusCodes.Status202Accepted,
            description: Catalog.InvokeRunMcp.Responses.Accepted
        )]
        [SwaggerResponse(
            StatusCodes.Status404NotFound,
            description: Catalog.InvokeRunMcp.Responses.NotFound,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson
        )]
        public async Task<IActionResult> InvokeRunMcpAsync(
            [SwaggerParameter(
                description: Catalog.InvokeRunMcp.Parameters.Id,
                Required = true
            )] string id,
            [SwaggerParameter(
                description: Catalog.InvokeRunMcp.Parameters.Name,
                Required = true
            )] string name,
            [FromBody][Required][SwaggerRequestBody(
                description: Catalog.InvokeRunMcp.Parameters.Request,
                Required = true
            )] JsonObject request,
            CancellationToken cancellationToken
        )
        {
            // A run that ended, never existed, or does not record with the recorder is an ordinary outcome: answer
            // 404 with a body.
            var isRecordingRun = _domain.G4.Harnesses.TryGetRun(
                id,
                run: out var run
            ) && run.TryGetRecorder(name, recorder: out _);
            if (!isRecordingRun)
            {
                return NotFound(
                    value: NewNotFoundError(
                        controller: this,
                        name: "id",
                        value: $"Run '{id}' has no route for recorder '{name}'."
                    )
                );
            }

            // Route the request through the run, which applies its recording settings and keeps the stopped flows.
            var response = await _domain.G4.Harnesses
                .InvokeMcpAsync(
                    run,
                    recorder: name,
                    request,
                    cancellationToken
                )
                .ConfigureAwait(false);

            // A notification has no response body; acknowledge it as the recorders themselves do.
            return response is null
                ? Accepted()
                : Ok(value: response);
        }

        [HttpPost("runs")]
        [Consumes(MediaTypeNames.Application.Json)]
        [Produces(EventStreamMediaType, MediaTypeNames.Application.Json)]
        [SwaggerOperation(
            Summary = Catalog.StartRun.Summary,
            Description = Catalog.StartRun.Description,
            Tags = [Catalog.Group]
        )]
        [SwaggerResponse(
            StatusCodes.Status200OK,
            description: Catalog.StartRun.Responses.Ok,
            type: typeof(HarnessRunResultModel),
            contentTypes: [EventStreamMediaType, MediaTypeNames.Application.Json]
        )]
        [SwaggerResponse(
            StatusCodes.Status400BadRequest,
            description: Catalog.StartRun.Responses.BadRequest,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson
        )]
        [SwaggerResponse(
            StatusCodes.Status404NotFound,
            description: Catalog.StartRun.Responses.NotFound,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson
        )]
        [SwaggerResponse(
            StatusCodes.Status409Conflict,
            description: Catalog.StartRun.Responses.Conflict,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson
        )]
        public async Task StartRunAsync(
            [FromBody][Required][SwaggerRequestBody(
                description: Catalog.StartRun.Parameters.Request,
                Required = true
            )] HarnessRunRequestModel request
        )
        {
            // An unknown recorder is an ordinary outcome: answer 404 with a body instead of failing the request.
            var missing = request.Recorders?.FirstOrDefault(predicate: recorder =>
                !string.IsNullOrWhiteSpace(recorder) && !_domain.G4.Recorders.TryGetRecorder(
                    name: recorder,
                    recorder: out _
                ));
            if (missing is not null)
            {
                var error = NewNotFoundError(
                    controller: this,
                    name: "recorders",
                    value: $"Recorder '{missing}' is not registered."
                );
                await WriteJsonAsync(
                    response: Response,
                    statusCode: StatusCodes.Status404NotFound,
                    value: error
                ).ConfigureAwait(false);

                return;
            }

            // Start the run; validation and busy-recorder failures surface as 400 and 409 through the error pipeline.
            // The harness runs on this machine, so it reaches the Hub over loopback on the port this request used.
            var hubUrl = $"{Request.Scheme}://localhost:{HttpContext.Connection.LocalPort}";
            using var run = _domain.G4.Harnesses.StartRun(request, hubUrl);

            // Stop the run when the client goes away: nothing is kept, so there is nothing to reconnect to.
            var aborted = HttpContext.RequestAborted;
            using var registration = aborted.Register(callback: () => run.Stop(status: HarnessRunStatuses.Stopped));

            // Answer with one JSON result when the client asks for JSON, otherwise stream the events.
            if (TestJsonRequest(request: Request))
            {
                var result = await run.Completion.ConfigureAwait(false);
                await WriteJsonAsync(
                    response: Response,
                    statusCode: StatusCodes.Status200OK,
                    value: result
                ).ConfigureAwait(false);

                return;
            }

            await WriteEventsAsync(
                response: Response,
                run,
                cancellationToken: aborted
            ).ConfigureAwait(false);
        }

        [HttpDelete("runs/{id}")]
        [SwaggerOperation(
            Summary = Catalog.StopRun.Summary,
            Description = Catalog.StopRun.Description,
            Tags = [Catalog.Group]
        )]
        [SwaggerResponse(
            StatusCodes.Status204NoContent,
            description: Catalog.StopRun.Responses.NoContent
        )]
        [SwaggerResponse(
            StatusCodes.Status404NotFound,
            description: Catalog.StopRun.Responses.NotFound,
            type: typeof(GenericErrorModel),
            contentTypes: MediaTypeNames.Application.ProblemJson
        )]
        public IActionResult StopRun(
            [SwaggerParameter(
                description: Catalog.StopRun.Parameters.Id,
                Required = true
            )] string id
        )
        {
            // Report an id that names no running run, so a client can tell a typo from a completed stop.
            return _domain.G4.Harnesses.StopRun(id)
                ? NoContent()
                : NotFound(
                    value: NewNotFoundError(
                        controller: this,
                        name: "id",
                        value: $"Run '{id}' is not running."
                    )
                );
        }

        // Builds a 404 body that names the missing recorder or run, so a client can tell a wrong name from a missing
        // route.
        private static GenericErrorModel NewNotFoundError(
            ControllerBase controller,
            string name,
            string value
        )
        {
            return new GenericErrorModel(controller.HttpContext).AddError(name, value);
        }

        // Tests whether the client asked for one JSON result: it accepts JSON and does not accept the event stream.
        // Any other Accept header, an absent one included, selects the stream.
        private static bool TestJsonRequest(HttpRequest request)
        {
            var accept = string.Join(separator: ",", values: request.Headers.Accept.ToArray());
            var isJsonAccepted = accept.Contains(
                value: MediaTypeNames.Application.Json,
                comparisonType: StringComparison.OrdinalIgnoreCase
            );
            var isStreamAccepted = accept.Contains(
                value: EventStreamMediaType,
                comparisonType: StringComparison.OrdinalIgnoreCase
            );

            return isJsonAccepted && !isStreamAccepted;
        }

        // Streams the run's events as Server-Sent Events, one event per message named by its kind, until the run
        // ends. Each message is flushed at once, so the client follows the run live. A client that goes away ends the
        // loop; the abort registration has already stopped the run.
        private static async Task WriteEventsAsync(
            HttpResponse response,
            HarnessRun run,
            CancellationToken cancellationToken
        )
        {
            // Open the stream; proxies must not buffer or cache it.
            response.StatusCode = StatusCodes.Status200OK;
            response.ContentType = EventStreamMediaType;
            response.Headers.CacheControl = "no-cache";
            response.Headers["X-Accel-Buffering"] = "no";

            try
            {
                // Write every event as it arrives, ending with the completed event that carries the result.
                await foreach (var runEvent in run.Events.ReadAllAsync(cancellationToken).ConfigureAwait(false))
                {
                    var data = JsonSerializer.Serialize(
                        value: runEvent,
                        options: AppSettings.JsonOptions
                    );
                    await response.WriteAsync(
                        text: $"event: {runEvent.Kind}\ndata: {data}\n\n",
                        cancellationToken
                    ).ConfigureAwait(false);
                    await response.Body.FlushAsync(cancellationToken).ConfigureAwait(false);
                }
            }
            catch (OperationCanceledException)
            {
                // The client went away; the run was stopped by the abort registration.
            }

            // Wait for the run to finish its cleanup before the response, and with it the run, is disposed.
            await run.Completion.ConfigureAwait(false);
        }

        // Writes one JSON body with the application contract and the given status.
        private static async Task WriteJsonAsync(
            HttpResponse response,
            int statusCode,
            object value
        )
        {
            response.StatusCode = statusCode;
            response.ContentType = MediaTypeNames.Application.Json;
            var json = JsonSerializer.Serialize(value, options: AppSettings.JsonOptions);
            await response.WriteAsync(text: json).ConfigureAwait(false);
        }

        #endregion

        #region *** Nested Types ***

        // Holds the published wording of every route, one entry per action in member order. The text is a published
        // wire contract: clients read it in the Hub's OpenAPI document.
        private static class Catalog
        {
            public const string Group = "Harnesses";
            public const string Tag = "Runs agent harnesses (Claude, Codex, OpenCode, and Hermes) on the {hub} machine " +
                "for clients that reach only the {hub}. Each request carries its harness. The harness sees and records " +
                "the screens of registered recorders through the {hub}, and its events and result come back in the " +
                "response; the {hub} keeps nothing after a run ends.";

            // Holds wording reused by several routes; entries alias these constants instead of copying the text.
            private static class Common
            {
                public const string RunId = "The run id, from the first event or the result of the run.";
                public const string RunNotFound = "No running run has this id.";
            }

            // Wording of the route that lists the harness types.
            public static class GetHarnesses
            {
                public const string Summary = "List the harness types";
                public const string Description = "Returns the harness types the {hub} can run: claude, codex, hermes, " +
                    "and opencode. A run request names one of them in its harness.";

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string Ok = "The harness types, in name order.";
                }
            }

            // Wording of a run's recorder route.
            public static class InvokeRunMcp
            {
                public const string Summary = "Handle MCP JSON-RPC requests for one recorder of a run";
                public const string Description = "Serves one of the run's recorders to the harness: its tools are " +
                    "forwarded as the recorder leg forwards them. g4.StartRecording runs with the run's recording " +
                    "settings in place of the caller's, and the flow of every g4.StopRecording is kept for the run's " +
                    "result. The route exists only while the run runs.";

                // Parameter wording, one constant per action parameter.
                public static class Parameters
                {
                    public const string Id = Common.RunId;
                    public const string Name = "The name of one of the run's recorders.";
                    public const string Request = "The JSON-RPC request: method, id, and params.";
                }

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string Accepted = "A notification was acknowledged; it has no response body.";
                    public const string NotFound = "No running run has this id, or the run does not record with the " +
                        "recorder.";
                    public const string Ok = "The JSON-RPC response, from the recorder or from the {hub}.";
                }
            }

            // Wording of the route that starts a run.
            public static class StartRun
            {
                public const string Summary = "Run a harness";
                public const string Description = "Starts the requested harness on the {hub} machine with the prompt " +
                    "and answers " +
                    "with the run. By default the response is a Server-Sent Events stream: one event per message, named " +
                    "by its kind (run, session, ready, text, tool, error, flow, result), ending with a completed event " +
                    "that carries the result. With Accept: application/json the response is the result alone, once the " +
                    "run ends. The result holds the agent's final answer and the flows of every recording it stopped; " +
                    "the {hub} keeps no copy. A client that disconnects stops the run.";

                // Parameter wording, one constant per action parameter.
                public static class Parameters
                {
                    public const string Request = "The harness (type, optional executable, arguments, environment, " +
                        "model, and effort), the prompt, and for a recording run the recorder names and the recording " +
                        "settings (G4 authentication and optional capture options).";
                }

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string BadRequest = "The harness type is unknown, the executable is not found, the " +
                        "prompt is missing, a recorder is named twice, or a recording run has no recording settings.";
                    public const string Conflict = "A recorder already serves another run.";
                    public const string NotFound = "A recorder is not registered.";
                    public const string Ok = "The run events (text/event-stream) or the run result (application/json).";
                }
            }

            // Wording of the route that stops a run.
            public static class StopRun
            {
                public const string Summary = "Stop a run";
                public const string Description = "Stops a running run: the harness process tree is ended, open " +
                    "recordings are stopped and kept, and the run's response ends with a completed event whose status " +
                    "is stopped.";

                // Parameter wording, one constant per action parameter.
                public static class Parameters
                {
                    public const string Id = Common.RunId;
                }

                // Response wording, one constant per status.
                public static class Responses
                {
                    public const string NoContent = "The run is stopping; its response ends shortly.";
                    public const string NotFound = Common.RunNotFound;
                }
            }
        }

        #endregion
    }
}
