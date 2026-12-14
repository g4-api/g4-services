using G4.Extensions;
using G4.Models;
using G4.Plugins.Engine;

using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

using System;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Hubs
{
    public class G4AutomationNotificationsHub(IDomain domain) : Hub
    {
        // How long the Hub waits for the event of a Stop request after a stopped run has ended. The run and the
        // event finish within moments of each other, in either order; a run that stopped itself with the
        // StopAutomation action raises no event, and is answered with its response after this wait.
        private static readonly TimeSpan s_stopEventGrace = TimeSpan.FromSeconds(2);

        // How long a stopped run gets to end before the caller is answered anyway. A run ends when the rule that
        // is running returns, which is quick once the stop has closed its driver.
        private static readonly TimeSpan s_stopTimeout = TimeSpan.FromSeconds(60);

        // The domain service for the G4™ engine.
        private readonly IDomain _domain = domain;

        // Handles the "InitializeAutomation" method invoked by clients. It initializes an automation session
        // using the provided automation model and sends the response back to the caller.
        [HubMethodName("InitializeAutomation")]
        public Task InitializeAutomation([FromBody] G4AutomationModel automation)
        {
            // Invoke the automation session using the automation model, returning a response object.
            var response = automation.Initialize();

            // Send the response back to the calling client via the "StartAutomation" method.
            return Clients.Caller.SendAsync("InitializeAutomation", response);
        }

        // Handles the "SendHeartbeat" method invoked by clients. Logs the connection ID
        // and responds with a heartbeat acknowledgment.
        [HubMethodName("SendHeartbeat")]
        public Task SendHeartbeat()
        {
            // Send a heartbeat acknowledgment back to the calling client.
            return Clients.Caller.SendAsync("SendHeartbeat", "Heartbeat received, connection is active.");
        }

        // Asynchronously handles an automation request by preparing environment variables,
        // invoking the automation session using the provided model, and sending the result
        [HubMethodName("StartAutomation")]
        [SuppressMessage("Style", "IDE0039:Use local function", Justification = "The function needs to be passed as a delegate and removed from client singleton.")]
        public async Task StartAutomation([FromBody] G4AutomationModel automation)
        {
            // Obtain or create the environment settings from the automation model.
            // If automation.Settings.EnvironmentsSettings is null, create a new EnvironmentsSettingsModel.
            var settings = automation.Settings.EnvironmentsSettings ?? new EnvironmentsSettingsModel();

            // Create a dictionary to hold environment-specific variables.
            settings.EnvironmentVariables = new Dictionary<string, ApplicationParametersModel>(StringComparer.OrdinalIgnoreCase)
            {
                // Add an environment variable for SignalR, storing the caller's connection ID.
                ["SignalR"] = new ApplicationParametersModel
                {
                    Name = "SignalR",
                    Parameters = new Dictionary<string, object>
                    {
                        ["ConnectionId"] = Context.ConnectionId
                    }
                }
            };

            // Ensures continuations do not run inline (prevents potential deadlocks)
            var creationOptions = TaskCreationOptions.RunContinuationsAsynchronously;

            // TaskCompletionSource used to detect AutomationStopped event
            var taskCompletionSource = new TaskCompletionSource<object>(creationOptions);

            // Event handler triggered when an automation was stopped by a Stop request. The event names no
            // automation and every caller of this Hub hears it, so the engine is asked whether the stop reached
            // this automation; a run of another caller keeps going and is answered when it ends.
            EventHandler<int> handler = (sender, args) =>
            {
                if (TestStopRequested(automation))
                {
                    taskCompletionSource.TrySetResult(null);
                }
            };

            // Subscribe to stopped event
            _domain.G4.Client.Automation.AutomationStopped += handler;

            try
            {
                // Run automation execution on background thread
                var automationTask = Task.Run(() => _domain.G4.Client.Automation.Invoke(automation));

                // Wait for either:
                //   1. Automation completion
                //   2. Automation stopped event
                var completedTask = await Task.WhenAny(automationTask, taskCompletionSource.Task);

                // A Stop request ends the run and then raises its event, so either one can finish first. When
                // the run finished first and the engine says it was stopped, wait a moment for the event, so the
                // caller of a stopped run always gets the same answer.
                var isStopped = completedTask == taskCompletionSource.Task;

                if (!isStopped && TestStopRequested(automation))
                {
                    var graceTask = await Task.WhenAny(taskCompletionSource.Task, Task.Delay(s_stopEventGrace));
                    isStopped = graceTask == taskCompletionSource.Task;
                }

                // If a Stop request ended the run → canceled scenario
                if (isStopped)
                {
                    // Let the run end before the caller hears "stopped", so the answer is true when it arrives.
                    // The wait is bounded, and a failure of the stopped run is not what the caller is told.
                    await Task.WhenAny(automationTask, Task.Delay(s_stopTimeout));

                    // Send cancellation response back to client and exit. The SignalR error model keeps the frame
                    // valid JSON, which the ProblemDetails-based HTTP error model does not on this protocol.
                    await Clients.Caller.SendAsync("StartAutomation", new AutomationErrorModel()
                    {
                        Errors = new Dictionary<string, string[]>
                        {
                            { "Automation", ["Automation stopped"] }
                        }
                    });

                    // Exit without reading the result of the stopped run; the caller asked for the stop
                    return;
                }

                // Otherwise automation completed normally
                var response = await automationTask;

                // Send the successful response back to the calling client via the "StartAutomation" method.
                await Clients.Caller.SendAsync("StartAutomation", response);
            }
            catch (Exception ex)
            {
                // Send the error response back to the calling client via the "StartAutomation" method, as the SignalR
                // error model so the client can parse the frame and show the reason.
                await Clients.Caller.SendAsync("StartAutomation", new AutomationErrorModel()
                {
                    Errors = new Dictionary<string, string[]>
                    {
                        { "Automation", new[] { ex.Message } }
                    },
                    Request = automation
                });
            }
            finally
            {
                // Always unsubscribe to prevent memory leaks
                _domain.G4.Client.Automation.AutomationStopped -= handler;
            }
        }

        // Tests whether a Stop request reached the given automation. A run is found by its automation id, and
        // the data rows of one invocation by the group id the client gave the automation when it started.
        private static bool TestStopRequested(G4AutomationModel automation)
        {
            var isAutomation = AutomationInvoker.TestStopRequested(automationId: automation?.Reference?.Id);
            var isGroup = AutomationInvoker.TestStopRequested(automationId: automation?.GroupId);

            return isAutomation || isGroup;
        }
    }
}
