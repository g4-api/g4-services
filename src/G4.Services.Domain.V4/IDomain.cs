using G4.Abstraction.Logging;
using G4.Api;
using G4.Cache;
using G4.Extensions;
using G4.Models;
using G4.Models.Events;
using G4.Services.Domain.V4.Clients;
using G4.Services.Domain.V4.Extensions;
using G4.Services.Domain.V4.Hubs;
using G4.Services.Domain.V4.Models;
using G4.Services.Domain.V4.Repositories;
using G4.Settings;

using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

using System;
using System.IO;

namespace G4.Services.Domain.V4
{
    /// <summary>
    /// Represents the core domain services and application state for the G4 platform.
    /// Exposes repositories, hub contexts, caching, serialization settings, and logging.
    /// </summary>
    public interface IDomain
    {
        #region *** Properties   ***
        /// <summary>
        /// Gets or sets the adapter for ASP.NET Core hosting environment and related services.
        /// </summary>
        IAspAdapter Asp { get; set; }

        /// <summary>
        /// Gets or sets the adapter used for G4 operations.
        /// </summary>
        IG4Adapter G4 { get; set; }

        /// <summary>
        /// Gets or sets the adapter used to manage SignalR hubs within the application.
        /// </summary>
        IHubsAdapter Hubs { get; set; }

        /// <summary>
        /// Gets or sets the adapter responsible for managing application resources,
        /// such as SVGs and other static content.
        /// </summary>
        IResourcesAdapter Resources { get; set; }
        #endregion

        #region *** Methods      ***
        /// <summary>
        /// Configures and registers the necessary dependencies for the G4 domain.
        /// </summary>
        /// <param name="builder">The web application builder used to register services.</param>
        public static void SetDependencies(WebApplicationBuilder builder)
        {
            // Get the singleton instance of the cache manager
            var cache = CacheManager.Instance;
            var connectedBots = IBotsRepository.InitializeConnectedBots(CacheManager.LiteDatabase, G4Logger.Instance);
            var wwwrootPath = Path.Combine(builder.Environment.ContentRootPath, "wwwroot");
            var branding = builder.Configuration.NewBranding();

            // Publish the resolved branding as wwwroot/branding.json, so clients that download the web root, such as
            // the VS Code designer, receive it with the other static files. A failed write is logged and ignored,
            // because the branding endpoints publish the same settings.
            var brandingFilePath = branding.WriteBrandingFile(wwwrootPath, jsonOptions: AppSettings.JsonOptions);

            if (brandingFilePath is null)
            {
                G4Logger.Instance.LogWarning("The branding file could not be written under '{Path}'.", wwwrootPath);
            }

            // Register the resolved branding as a singleton, so endpoints, documentation filters, and MCP filters
            // read one set of labels.
            builder.Services.AddSingleton(implementationInstance: branding);

            // Register the branding repository, which changes the registered branding in place at runtime, saves it
            // to the Hub's appsettings.json, rewrites wwwroot/branding.json, and broadcasts the change to the clients.
            builder.Services.AddSingleton<IBrandingRepository>(implementationFactory: provider => new BrandingRepository(
                branding,
                configuration: builder.Configuration,
                options: new BrandingRepository.RepositoryOptions
                {
                    JsonOptions = AppSettings.JsonOptions,
                    NotificationsHubContext = provider.GetRequiredService<IHubContext<G4AutomationNotificationsHub>>(),
                    SettingsFolderPath = builder.Environment.ContentRootPath,
                    WebRootPath = wwwrootPath
                }));

            // Brand the API documents before the Swagger UI reads their titles for its document list.
            OpenApiDocuments.SetBranding(branding);

            // Register the cache manager as a singleton service
            builder.Services.AddSingleton(implementationInstance: cache);

            // Register a new G4 client using the cache manager
            builder.Services.AddSingleton((serviceProvider) => NewG4Client(serviceProvider, cache));

            // Register the G4 logger instance
            builder.Services.AddSingleton(implementationInstance: G4Logger.Instance);

            // Register the JSON serializer options from the configuration
            builder
                .Services
                .AddSingleton(implementationFactory: provider => provider
                    .GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions);

            // Register the LiteDB instance from the cache manager
            builder.Services.AddSingleton(CacheManager.LiteDatabase);

            // TODO: Use QueueManagerFactory to automatically resolve the queue manager implementation.
            // Register the queue manager as a singleton service implementing IQueueManager interface.
            builder.Services.AddSingleton<IQueueManager, BasicQueueManager>();

            // Register bot cache model as a singleton service
            builder.Services.AddSingleton(connectedBots);

            // Register Bots repository as a singleton service
            builder.Services.AddSingleton<IBotsRepository, BotsRepository>();

            // Register open AI client as a singleton service implementing IOpenAiClient interface
            builder.Services.AddSingleton<IOpenAiClient, OpenAiClient>();

            // Register SVG cache model as a singleton service
            builder.Services.AddSingleton(new SvgCacheModel
            {
                Svgs = ControllerUtilities.ReadSvgs(wwwrootPath)
            });

            // Register OpenAI tools repository as a singleton service implementing IToolsRepository interface
            builder.Services.AddSingleton<IToolsRepository, ToolsRepository>();

            // Register the recordings repository as a singleton so REST and MCP share one session table;
            // host shutdown disposes it, which stops every remaining session and closes owned browsers.
            builder.Services.AddSingleton<IRecordingsRepository, RecordingsRepository>();

            // Register the recorders repository as a singleton so the registry is shared by its REST routes and
            // the recorder leg; it runs recordings through the recordings repository registered above.
            builder.Services.AddSingleton<IRecordersRepository, RecordersRepository>();

            // Register the harnesses repository as a singleton so the runs API and each run's recorder route share
            // one run table; host shutdown disposes it, which stops every running harness.
            builder.Services.AddSingleton<IHarnessesRepository, HarnessesRepository>();

            // Register the flows repository over the G4 client's flows client so REST and MCP share one contract.
            builder.Services.AddSingleton<IFlowsRepository>(implementationFactory: provider =>
                new FlowsRepository(flows: provider.GetRequiredService<G4Client>().Flows));

            // Register the SDK-hosted MCP server with the system, recording, and flow tools.
            builder.Services.AddG4Mcp();

            // Register various adapters as transient services for dependency injection
            builder.Services.AddTransient<AspAdapter>();
            builder.Services.AddTransient<G4Adapter>();
            builder.Services.AddTransient<HubsAdapter>();
            builder.Services.AddTransient<ResourcesAdapter>();

            // Register the G4Domain as a transient service implementing IDomain
            builder.Services.AddTransient<IDomain, G4Domain>();
        }

        // Creates a new instance of G4Client and sets up event handlers for automation notifications.
        private static G4Client NewG4Client(IServiceProvider serviceProvider, CacheManager cache)
        {
            // Get the queue manager instance from the service provider.
            var queueManager = serviceProvider.GetRequiredService<IQueueManager>();

            // Get the logger instance from the service provider.
            var logger = serviceProvider.GetRequiredService<ILogger>();

            // Initialize the G4Client with the provided cache manager.
            var client = new G4Client(cache, queueManager, logger);

            // Initialize the SignalR notifications hub context from the service provider.
            InitializeSyncClient(client, serviceProvider);

            // Initialize the asynchronous SignalR G4 hub context from the service provider.
            InitializeAsyncClient(client, serviceProvider);

            // Return the fully configured client instance.
            return client;
        }

        // Initializes the event handlers for the asynchronous G4 client.
        private static void InitializeAsyncClient(G4Client client, IServiceProvider serviceProvider)
        {
            // Resolve the SignalR notifications hub from the service provider.
            var context = serviceProvider.GetRequiredService<IHubContext<G4Hub>>();

            // Set up the event handler for when an automation is completed.
            client.AutomationAsync.AutomationInvoked += (sender, e) =>
            {
                // Retrieve the connection ID for SignalR from environment variables.
                var connectionId = e.Automation.GetConnection();

                // Send a notification about the completion of the automation to the specified SignalR client.
                context.SendMessage(connectionId, method: "ReceiveAutomationInvokedEvent", message: new EventDataModel
                {
                    Id = e.Automation.Reference.Id,
                    ObjectType = nameof(G4AutomationModel),
                    Type = "Automation",
                    Value = new
                    {
                        Request = e.Automation,
                        e.Response
                    }
                });
            };
        }

        // Initializes the event handlers for the synchronous G4 client.
        private static void InitializeSyncClient(G4Client client, IServiceProvider serviceProvider)
        {
            // Resolve the SignalR notifications hub from the service provider.
            var context = serviceProvider.GetRequiredService<IHubContext<G4AutomationNotificationsHub>>();

            // Event handler for when an automation has finished executing.
            client.Automation.AutomationInvoked += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the automation completion (with request and response data).
                context.SendMessage(connectionId, method: "ReceiveAutomationInvokedEvent", message: new EventDataModel
                {
                    Id = e.Automation.Reference.Id,
                    ObjectType = nameof(G4AutomationModel),
                    Type = "Automation",
                    Value = new
                    {
                        Request = e.Automation,
                        e.Response
                    }
                });
            };

            // Event handler for when an automation is starting.
            client.Automation.AutomationInvoking += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the automation start.
                context.SendMessage(connectionId, method: "ReceiveAutomationStartEvent", message: new EventDataModel
                {
                    Id = e.Automation.Reference.Id,
                    ObjectType = nameof(G4AutomationModel),
                    Type = "Automation",
                    Value = e.Automation
                });
            };

            // Event handler for when a stage has finished executing.
            client.Automation.StageInvoked += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the stage completion.
                context.SendMessage(connectionId, method: "ReceiveAutomationEndEvent", message: new EventDataModel
                {
                    Id = e.Stage.Reference.Id,
                    ObjectType = nameof(G4StageModel),
                    Type = "Stage",
                    Value = e.Stage
                });
            };

            // Event handler for when a stage is starting.
            client.Automation.StageInvoking += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the stage start.
                context.SendMessage(connectionId, method: "ReceiveAutomationStartEvent", message: new EventDataModel
                {
                    Id = e.Stage.Reference.Id,
                    ObjectType = nameof(G4StageModel),
                    Type = "Stage",
                    Value = e.Stage
                });
            };

            // Event handler for when a job has finished executing.
            client.Automation.JobInvoked += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the job completion.
                context.SendMessage(connectionId, method: "ReceiveAutomationEndEvent", message: new EventDataModel
                {
                    Id = e.Job.Reference.Id,
                    ObjectType = nameof(G4JobModel),
                    Type = "Job",
                    Value = e.Job
                });
            };

            // Event handler for when a job is starting.
            client.Automation.JobInvoking += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the job start.
                context.SendMessage(connectionId, method: "ReceiveAutomationStartEvent", message: new EventDataModel
                {
                    Id = e.Job.Reference.Id,
                    ObjectType = nameof(G4JobModel),
                    Type = "Job",
                    Value = e.Job
                });
            };

            // Event handler for when every lane of a Parallel container has finished or was stopped.
            client.Automation.ParallelInvoked += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the container completion, with the outcome of its lanes.
                context.SendMessage(connectionId, method: "ReceiveAutomationEndEvent", message: NewParallelEventData(e));
            };

            // Event handler for when the lanes of a Parallel container are about to start.
            client.Automation.ParallelInvoking += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the container start, before any of its lanes reports a start.
                context.SendMessage(connectionId, method: "ReceiveAutomationStartEvent", message: NewParallelEventData(e));
            };

            // Event handler for when a rule has finished executing.
            client.Automation.RuleInvoked += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the rule completion (with results, extractions, and exceptions).
                context.SendMessage(connectionId, method: "ReceiveAutomationEndEvent", message: new EventDataModel
                {
                    Id = e.Rule.Reference.Id,
                    ObjectType = e.Rule.GetType().Name,
                    Type = e.Rule.GetManifest()?.PluginType ?? "SystemPlugin",
                    Value = new
                    {
                        e.Rule,
                        e.Extractions,
                        e.Exceptions
                    }
                });
            };

            // Event handler for when a rule is starting.
            client.Automation.RuleInvoking += (sender, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the rule start.
                context.SendMessage(connectionId, method: "ReceiveAutomationStartEvent", message: new EventDataModel
                {
                    Id = e.Rule.Reference.Id,
                    ObjectType = e.Rule.GetType().Name,
                    Type = e.Rule.GetManifest()?.PluginType ?? "SystemPlugin",
                    Value = e.Rule
                });
            };

            // Event handler for when an automation request has been initialized.
            client.Automation.AutomationRequestInitialized += (_, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Status.Automation.GetConnection();

                // Notify the client about the automation request initialization.
                context.SendMessage(connectionId, method: "ReceiveAutomationRequestInitializedEvent", message: new EventDataModel
                {
                    Id = e.Status.Automation.Reference.Id,
                    ObjectType = nameof(G4AutomationModel),
                    Type = "Automation",
                    Value = e.Status.Automation
                });
            };

            // Event handler for when a log entry is about to be created.
            client.Automation.LogCreating += (_, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the pending log creation.
                context.SendMessage(connectionId, method: "ReceiveLogCreatingEvent", message: new EventDataModel
                {
                    Id = e.Invoker,
                    ObjectType = nameof(LogEventArgs),
                    Type = "Log",
                    Value = e.LogMessage
                });
            };

            // Event handler for when a log entry has been created.
            client.Automation.LogCreated += (_, e) =>
            {
                // Retrieve the SignalR connection ID tied to this automation.
                var connectionId = e.Automation.GetConnection();

                // Notify the client about the completed log entry.
                context.SendMessage(connectionId, method: "ReceiveLogCreatedEvent", message: new EventDataModel
                {
                    Id = e.Invoker,
                    ObjectType = nameof(LogEventArgs),
                    Type = "Log",
                    Value = e.LogMessage
                });
            };

            // Creates the event data of a Parallel container event. The container has no entry of its own in the
            // status or in the response, so the event carries only what identifies it and tells its state: its
            // reference, whose id is the id clients know the container by, its level, the stage that holds a
            // job-level container, and its status. The automation and the automation status the engine attaches
            // to the event are left out, because every stage, job, and rule event already carries what a client
            // follows, and they would repeat the whole request on each container event.
            static EventDataModel NewParallelEventData(ParallelEventArgs e)
            {
                // Name the model the container was read as, the way stage and job events name theirs.
                var objectType = e.Level == ParallelEventArgs.StageLevel
                    ? nameof(G4ParallelStageModel)
                    : nameof(G4ParallelJobModel);

                return new EventDataModel
                {
                    Id = e.ParallelReference.Id,
                    ObjectType = objectType,
                    Type = "Parallel",
                    Value = new
                    {
                        e.Level,
                        e.ParallelReference,
                        StageReference = e.Stage?.Reference,
                        e.Status
                    }
                };
            }
        }
        #endregion

        #region *** Nested Types ***
        /// <summary>
        /// Represents a data model for an event used in client integrations.
        /// </summary>
        private sealed class EventDataModel
        {
            /// <summary>
            /// Gets or sets the unique identifier for the entity in use.
            /// This identifier is used in client integrations to tie the event
            /// back to a specific entity instance.
            /// </summary>
            public string Id { get; set; }

            /// <summary>
            /// Gets or sets the name of the underlying class of the entity being used.
            /// </summary>
            public string ObjectType { get; set; }

            /// <summary>
            /// Gets or sets the expressive entity type, as defined in the plugin manifest
            /// or hardcoded in the application.
            /// </summary>
            public string Type { get; set; }

            /// <summary>
            /// Gets or sets the complete state of the entity at the time of the event.
            /// </summary>
            public object Value { get; set; }
        }
        #endregion
    }
}
