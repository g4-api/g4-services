using G4.Abstraction.Cli;
using G4.Api;
using G4.Services.Domain.V4.Clients;

namespace G4.Services.Domain.V4.Repositories
{
    /// <summary>
    /// Represents an adapter interface for integrating various G4-related services and repositories.
    /// </summary>
    public interface IG4Adapter
    {
        #region *** Properties   ***

        /// <summary>
        /// Repository for managing bot-related data and operations.
        /// Provides access to bot creation, retrieval, updates, and deletions.
        /// </summary>
        public IBotsRepository Bots { get; set; }

        /// <summary>
        /// Gets or sets the repository that reads and changes the live white-label branding.
        /// </summary>
        /// <remarks>
        /// The singleton changes the registered branding model in place, so the branding endpoints, the Hub pages, and
        /// the API documents publish a change without a restart.
        /// </remarks>
        IBrandingRepository Branding { get; set; }

        /// <summary>
        /// Gets or sets the factory used to parse values to and from the G4 CLI format.
        /// </summary>
        /// <remarks>
        /// This property is initialized with a default <see cref="CliFactory"/> instance
        /// and is used to handle conversions between runtime values and their
        /// command-line representation in the G4 CLI format.
        /// </remarks>
        CliFactory CliFactory { get; set; }

        /// <summary>
        /// The G4 client instance used for interacting with the G4 platform.
        /// Facilitates communication with G4-related services, endpoints, and resources.
        /// </summary>
        G4Client Client { get; set; }

        /// <summary>
        /// Gets or sets the repository that manages stored flows and runs them.
        /// </summary>
        /// <remarks>
        /// The same singleton instance serves the REST flows controller and the MCP flow tools, so both transports
        /// observe one flows collection and report failures through the same exception contract.
        /// </remarks>
        IFlowsRepository Flows { get; set; }

        /// <summary>
        /// Gets or sets the repository that runs agent harnesses on the Hub machine.
        /// </summary>
        /// <remarks>
        /// One singleton instance owns the run table, so a run started through the runs route is reachable through its
        /// stop route and its recorder route at once.
        /// </remarks>
        IHarnessesRepository Harnesses { get; set; }

        /// <summary>
        /// Client for interacting with OpenAI services.
        /// Provides methods for leveraging OpenAI's language models and other AI capabilities.
        /// </summary>
        IOpenAiClient OpenAi { get; set; }

        /// <summary>
        /// Gets or sets the repository that owns in-memory recording sessions.
        /// </summary>
        /// <remarks>
        /// The same singleton instance serves the REST recordings controller and the MCP recording tools,
        /// so session identifiers issued by one transport resolve through the other.
        /// </remarks>
        IRecordingsRepository Recordings { get; set; }

        /// <summary>
        /// Gets or sets the repository that keeps the recorder registry and serves the Hub's recorder leg.
        /// </summary>
        /// <remarks>
        /// One singleton instance owns the registry, so a recorder registered through the REST route is reachable
        /// through its MCP endpoint at once.
        /// </remarks>
        IRecordersRepository Recorders { get; set; }

        /// <summary>
        /// Repository for managing tool-related operations within the G4 platform.
        /// Handles access to tools, configurations, and associated data for automation and other tasks.
        /// </summary>
        IToolsRepository Tools { get; set; }

        #endregion
    }
}
