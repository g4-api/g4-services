namespace G4.Services.Domain.V4.Recordings
{
    /// <summary>
    /// Describes one recorder the Hub can route to by name: where it runs and which family it belongs to.
    /// </summary>
    /// <remarks>
    /// The registry of these entries is the Hub's allow-list for its recorder leg: a request is forwarded only to
    /// an address registered here, so the Hub never becomes a proxy to an arbitrary URL. The family is stored
    /// because a recorder's routes carry it, and because it decides whether the Hub can build a flow from that
    /// recorder's events.
    /// </remarks>
    public sealed class RecorderEndpointModel
    {
        #region *** Properties   ***

        /// <summary>
        /// Gets or sets the recorder's base address, for example <c>http://machine-b:9955</c>.
        /// </summary>
        /// <remarks>An absolute HTTP or HTTPS origin; a path, query, or fragment is rejected at registration.</remarks>
        public string BaseUrl { get; set; }

        /// <summary>
        /// Gets or sets the recorder family, one of the <see cref="RecorderKinds"/> values.
        /// </summary>
        public string Kind { get; set; }

        /// <summary>
        /// Gets or sets the name clients address the recorder by, as the route segment of the recorder leg.
        /// </summary>
        /// <remarks>Letters, digits, dashes, and underscores; compared without regard to case.</remarks>
        public string Name { get; set; }

        #endregion
    }

    /// <summary>
    /// Names the recorder families the Hub's recorder leg can route to.
    /// </summary>
    public static class RecorderKinds
    {
        #region *** Constants    ***

        /// <summary>
        /// The SAP GUI recorder; the Hub forwards its recording tools, because it cannot build a SAP flow yet.
        /// </summary>
        /// <summary>
        /// Names the Android recorder family, which records a device through the recorder app.
        /// </summary>
        public const string Android = "android";

        /// <summary>
        /// Names the Chromium recorder family, which records a browser through the recorder extension.
        /// </summary>
        public const string Chromium = "chromium";

        public const string Sap = "sap";

        /// <summary>
        /// Names the Swing recorder family, which records one Java application through its agent.
        /// </summary>
        public const string Swing = "swing";

        /// <summary>
        /// The UI Automation recorder; the Hub runs its recordings and returns a finished flow.
        /// </summary>
        public const string Uia = "uia";

        #endregion
    }
}
