using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace G4.Services.Domain.V4.Recordings
{
    // Owns one endpoint's transport, browser identifier, and event buffer for exactly one API session.
    internal sealed class RecorderConnection : IAsyncDisposable
    {
        #region *** Constants    ***

        // Bounds the recorder-side flush so a recorder without the method, or a stalled one, never blocks stop.
        private const int FlushTimeoutSeconds = 5;

        // Names the SAP recorder stream that carries what SAP GUI itself reported; the only stream a SAP flow reads.
        private const string NativeSapStream = "nativeSap";

        // Relative recorder hub route served by every G4 backend; appended to the endpoint base URL.
        private const string HubPath = "/hub/v4/g4/peek";

        // Longest time stop waits for broadcasts already in flight once the recorder reports a drained queue.
        private const int QuietCeilingMilliseconds = 1500;

        // Silence on the transport for this long means the recorder has no more events in flight.
        private const int QuietMilliseconds = 300;

        // Bounds hub startup and browser shutdown so one unresponsive recorder never stalls its API session.
        private const int TransportTimeoutSeconds = 15;

        // Bounds the start of a Swing recorder, which starts a Java application and waits for its first window. The
        // recorder gives up after 60 seconds itself, and its answer names the reason.
        private const int SwingStartTimeoutSeconds = 65;

        #endregion

        #region *** Fields       ***

        // Owns the subscription and reconnect lifecycle until session cleanup.
        private readonly HubConnection _connection;

        // Holds detached models rather than transport-owned JSON values.
        private readonly List<JsonObject> _events = [];

        // Serializes receive callbacks with the stop snapshot so export never observes a growing buffer.
        private readonly object _syncRoot = new();

        // Tracks the browser launched by this connection; UIA never assigns a process identifier.
        private int? _browserProcessId;

        // Carries the latest transport or cleanup failure into REST status snapshots; null until a failure occurs.
        private string _error;

        // Stops new events at the API's received-before-stop boundary.
        private bool _isAcceptingEvents = true;

        // Monotonic timestamp of the most recent buffered event; zero until the first event arrives.
        private long _lastEventTimestamp;

        // Claimed at the start of disposal so repeated or concurrent cleanup calls run the release only once.
        private bool _isDisposed;

        // Drops incoming events while the client has paused this recorder; the transport stays connected.
        private bool _isSuspended;

        #endregion

        #region *** Constructors ***

        // Registers the receive handlers before connecting so early recorder events and corrections are retained.
        internal RecorderConnection(RecorderModel options)
        {
            // Keep the detached configuration and build an auto-reconnecting hub on this endpoint's recorder route.
            Options = options;
            var hubUrl = options.BaseUrl + HubPath;
            _connection = new HubConnectionBuilder()
                .WithUrl(url: hubUrl)
                .WithAutomaticReconnect()
                .Build();

            // The backend broadcasts envelopes with an inner value model on both recorder families.
            _connection.On<JsonObject>(methodName: "ReceiveRecordingEvent", handler: message =>
            {
                // Buffer a detached copy only while capture is open, so events after stop never reach the export.
                lock (_syncRoot)
                {
                    var isBuffering = _isAcceptingEvents && !_isSuspended;
                    if (isBuffering && ResolveEvent(options: Options, value: message["value"]) is JsonObject model)
                    {
                        _events.Add(item: (JsonObject)model.DeepClone());
                        _lastEventTimestamp = Stopwatch.GetTimestamp();
                    }
                }
            });

            // The Chromium recorder re-tests its locators against the live page and corrects events it has already
            // delivered. The envelope is read as a plain node so a non-object payload is ignored instead of failing
            // the transport's argument binding.
            _connection.On<JsonNode>(methodName: "ReceiveLocatorAmendment", handler: message =>
            {
                // Patch under the buffer lock so the stop snapshot never observes a half-applied correction.
                // Suspension does not gate an amendment: it refers to an event buffered before the pause, and the
                // events dropped during the pause have no buffered identifier to match. Only the stop boundary
                // closes the buffer, and an amendment is not an event, so the last-event timestamp stays unchanged.
                lock (_syncRoot)
                {
                    if (_isAcceptingEvents)
                    {
                        var amendment = (message as JsonObject)?["value"];
                        UpdateLocators(events: _events, amendment);
                    }
                }
            });

            // Send the recorder's values again after an automatic reconnect, because a recorder drops the values of a
            // session whose last client disconnected: the overlay options, or for a SAP recorder its start values,
            // such as the scope. A failure is recorded for status snapshots, never thrown.
            _connection.Reconnected += async _ =>
            {
                try
                {
                    var restore = Options.IsSap
                        ? StartSapAsync(cancellationToken: CancellationToken.None)
                        : SetOptionsAsync(cancellationToken: CancellationToken.None);
                    await restore.ConfigureAwait(false);
                }
                catch (Exception exception)
                {
                    SetError(instance: this, message: exception.Message);
                }
            };
        }

        #endregion

        #region *** Properties   ***

        // Chromium launches a browser and Android prepares a device; UIA only subscribes to desktop capture.
        internal bool IsLaunchable => Options.IsLaunchable;

        // Configuration is detached from the request before this connection is allocated.
        internal RecorderModel Options { get; }

        #endregion

        #region *** Methods      ***

        /// <inheritdoc />
        public async ValueTask DisposeAsync()
        {
            // Claim disposal under the lock so a failed start racing session cleanup releases the recorder only once.
            lock (_syncRoot)
            {
                if (_isDisposed)
                {
                    return;
                }

                _isDisposed = true;
            }

            // Close the browser before its hub so Chromium receives the graceful shutdown request.
            try
            {
                // Bound the shutdown request so an unresponsive recorder never blocks session cleanup.
                using var timeout = new CancellationTokenSource(delay: TimeSpan.FromSeconds(seconds: TransportTimeoutSeconds));
                if (_browserProcessId is int processId)
                {
                    // Report a negative acknowledgement without discarding the exported automation.
                    var isStopped = await _connection
                        .InvokeAsync<bool>(methodName: "StopRecorder", arg1: processId, cancellationToken: timeout.Token)
                        .ConfigureAwait(false);
                    if (!isStopped)
                    {
                        var message = "The recorder did not acknowledge browser shutdown.";
                        SetError(instance: this, message);
                    }
                }
            }
            catch (Exception exception)
            {
                // Retain cleanup diagnostics while continuing to dispose the capture connection.
                SetError(instance: this, message: exception.Message);
            }
            finally
            {
                // Stop reconnect attempts even when browser shutdown fails or the transport has been lost.
                try
                {
                    await _connection.DisposeAsync().ConfigureAwait(false);
                }
                catch (Exception exception)
                {
                    // Record the hub disposal failure for status snapshots; disposal still completes for the caller.
                    SetError(instance: this, message: exception.Message);
                }

                // Close the buffer and forget the browser so status snapshots report a fully released recorder.
                lock (_syncRoot)
                {
                    _isAcceptingEvents = false;
                    _browserProcessId = null;
                }
            }
        }

        // Waits for events the recorder captured before stop but has not delivered yet. The UIA recorder resolves
        // input on a background worker and can lag the physical input by up to a second, so stopping the buffer
        // immediately lost the final keys. Recorders without FlushRecorder (Chromium) use the quiet wait alone.
        // Never throws: a failed flush only shortens the wait, and the buffered events are exported regardless.
        internal async Task FlushAsync()
        {
            // Ask the recorder to drain its capture queue, bounded so an unresponsive recorder cannot stall stop.
            try
            {
                var flushTimeout = TimeSpan.FromSeconds(seconds: FlushTimeoutSeconds);
                using var timeout = new CancellationTokenSource(delay: flushTimeout);
                if (_connection.State == HubConnectionState.Connected)
                {
                    await _connection
                        .InvokeAsync<bool>(methodName: "FlushRecorder", cancellationToken: timeout.Token)
                        .ConfigureAwait(false);
                }
            }
            catch (Exception exception) when (exception is HubException or OperationCanceledException
                or InvalidOperationException)
            {
                // A missing method, a timeout, or a closing transport falls through to the quiet wait.
            }

            // Wait until the transport has been silent long enough for the recorder's last broadcasts to land.
            // Silence is measured from the acknowledgement at the earliest, because the client dispatches event
            // handlers on its own loop and can complete the flush before handling events sent ahead of it.
            var flushedTimestamp = Stopwatch.GetTimestamp();
            var ceiling = Stopwatch.StartNew();
            while (ceiling.ElapsedMilliseconds < QuietCeilingMilliseconds)
            {
                // Read the last arrival under the lock that the receive handler writes it under.
                long lastEventTimestamp;
                lock (_syncRoot)
                {
                    lastEventTimestamp = _lastEventTimestamp;
                }

                // Stop waiting once neither the acknowledgement nor any event is recent.
                var quietStart = Math.Max(val1: lastEventTimestamp, val2: flushedTimestamp);
                var silence = Stopwatch.GetElapsedTime(startingTimestamp: quietStart);
                if (silence.TotalMilliseconds >= QuietMilliseconds)
                {
                    return;
                }

                await Task.Delay(millisecondsDelay: 25).ConfigureAwait(false);
            }
        }

        // Builds the values a SAP recorder is started with: the client's own start values, with the streams set to
        // the one stream a SAP flow is built from. The caller-owned object is never mutated; absent values yield an
        // object that carries the streams only, so the recorder resolves everything else from its own settings.
        internal static JsonObject NewSapParameters(JsonObject options)
        {
            // Copy before writing, because the request's options stay on the session's recorder model.
            var parameters = options?.DeepClone().AsObject() ?? [];
            parameters["streams"] = new JsonArray(NativeSapStream);

            return parameters;
        }

        // Resolves the event a recorder broadcast carries. A SAP recorder sends one message per moment with a slot
        // per stream, and a SAP flow reads the SAP GUI stream only, so the other slot is never buffered. Every other
        // recorder sends the event itself. Returns null when the broadcast carries no event to buffer.
        internal static JsonObject ResolveEvent(RecorderModel options, JsonNode value)
        {
            return options.IsSap
                ? value?[NativeSapStream] as JsonObject
                : value as JsonObject;
        }

        // Returns a detached diagnostic snapshot without exposing the driver's credentials.
        internal RecorderStatusModel GetStatus()
        {
            // Read every field under one lock so the snapshot never mixes pre- and post-cleanup state.
            lock (_syncRoot)
            {
                return new RecorderStatusModel
                {
                    BaseUrl = Options.BaseUrl,
                    BrowserProcessId = _browserProcessId,
                    Connected = _connection.State == HubConnectionState.Connected,
                    Error = _error,
                    EventCount = _events.Count,
                    Suspended = _isSuspended
                };
            }
        }

        // Resumes buffering after a suspend; events that arrived while suspended stay dropped.
        internal void Resume()
        {
            // Publish under the receive lock so the next event observes the resumed state.
            lock (_syncRoot)
            {
                _isSuspended = false;
            }
        }

        // Connects before launch so browser events reach this consumer from the first interaction.
        // Failures are recorded on this connection and never thrown, so peer recorders continue starting.
        internal async Task StartAsync(CancellationToken cancellationToken)
        {
            // Bound the happy-path startup rather than introducing a background retry worker.
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token: cancellationToken);
            var startSeconds = Options.IsSwing
                ? SwingStartTimeoutSeconds
                : TransportTimeoutSeconds;
            timeout.CancelAfter(delay: TimeSpan.FromSeconds(seconds: startSeconds));
            try
            {
                // Open the hub before any launch so the receive handler is live for the first browser event.
                await _connection.StartAsync(cancellationToken: timeout.Token).ConfigureAwait(false);

                // A SAP recorder takes its values, and makes SAP GUI available, through one start call.
                if (Options.IsSap)
                {
                    await StartSapAsync(cancellationToken: timeout.Token).ConfigureAwait(false);
                    return;
                }

                // Apply the client's overlay options before the user starts working, so the frame and the chip follow
                // them from the first interaction.
                await SetOptionsAsync(cancellationToken: timeout.Token).ConfigureAwait(false);
                if (IsLaunchable)
                {
                    // Keep arbitrary driver parameters intact when invoking the existing browser launcher.
                    var processId = await _connection
                        .InvokeAsync<int>(
                            methodName: "StartRecorder",
                            arg1: Options.DriverParameters,
                            cancellationToken: timeout.Token)
                        .ConfigureAwait(false);

                    // Publish the process identifier under the lock so disposal and status read a consistent value.
                    lock (_syncRoot)
                    {
                        _browserProcessId = processId;
                    }
                }
            }
            catch (Exception exception)
            {
                // Isolate failure to this recorder and release resources before peers finish startup.
                SetError(instance: this, message: exception.Message);
                await DisposeAsync().ConfigureAwait(false);
            }
        }

        // Starts a SAP recorder: sends the start values with the SAP GUI stream selected, and remembers the SAP Logon
        // process only when the recorder launched it, so disposal closes what this session opened and never a SAP
        // Logon the user already had. The call is repeated after a reconnect to restore the values; a repeat finds
        // SAP GUI running and launches nothing, so it never forgets a process an earlier call launched. A value the
        // recorder rejects, or a SAP GUI it cannot reach, is thrown to the caller, which records it on this
        // connection.
        private async Task StartSapAsync(CancellationToken cancellationToken)
        {
            // Ask for the one stream the flow is built from; the recorder answers with what it resolved and launched.
            var parameters = NewSapParameters(options: Options.Options);
            var start = await _connection
                .InvokeAsync<JsonObject>(methodName: "StartRecorder", arg1: parameters, cancellationToken)
                .ConfigureAwait(false);

            // Read the answer defensively; a recorder that reports nothing launched leaves nothing to close.
            var isLaunched = start?["isLaunched"] is JsonValue launched
                && launched.TryGetValue(out bool launchedValue)
                && launchedValue;
            var processId = start?["processId"] is JsonValue process && process.TryGetValue(out int processValue)
                ? processValue
                : 0;

            // Publish a launched process under the lock so disposal and status read a consistent value; an answer
            // that launched nothing leaves the remembered process as it is.
            if (isLaunched && processId > 0)
            {
                lock (_syncRoot)
                {
                    _browserProcessId = processId;
                }
            }
        }

        // Sends the overlay options to the recorder when the request carries them. A recorder without the
        // SetRecorderOptions method (Android, SAP, or an older UIA or Chromium recorder) keeps its own configuration, so
        // a missing method is not an error; a value the recorder rejects, such as an unknown target, is thrown to the
        // caller, which records it on this connection.
        private async Task SetOptionsAsync(CancellationToken cancellationToken)
        {
            // Send nothing when the client did not ask for an override, so the recorder file decides.
            var options = Options.Options;
            if (options is null)
            {
                return;
            }

            try
            {
                // Forward the object unchanged; the recorder owns the options contract.
                await _connection
                    .InvokeAsync(methodName: "SetRecorderOptions", arg1: options, cancellationToken)
                    .ConfigureAwait(false);
            }
            catch (HubException exception) when (TestMissingMethod(exception))
            {
                // The recorder predates the options channel or has no overlay; recording works without it.
            }

            return;

            // Tests whether the recorder reported an unknown hub method, in the wording of current and older SignalR
            // servers. The exception filter calls it while the failure is in flight, so it reads the message only, keeps
            // no state, and never throws; any other hub failure falls through to the caller as a rejected option.
            static bool TestMissingMethod(HubException exception)
            {
                // Read the server message as empty when it is absent, so the comparisons below never fail.
                const StringComparison Comparison = StringComparison.OrdinalIgnoreCase;
                var message = exception.Message ?? "";

                // Match both server wordings, so recorders built on older SignalR releases are tolerated as well.
                var isUnknown = message.Contains(value: "Unknown hub method", comparisonType: Comparison);
                var isMissing = message.Contains(value: "Method does not exist", comparisonType: Comparison);
                return isUnknown || isMissing;
            }
        }

        // Prevents all subsequent callbacks from changing the captured result and returns owned event copies.
        internal JsonObject[] StopBuffer()
        {
            // Close capture and copy the buffer in one critical section so no event lands between the two steps.
            lock (_syncRoot)
            {
                _isAcceptingEvents = false;
                return _events.Select(selector: model => (JsonObject)model.DeepClone()).ToArray();
            }
        }

        // Pauses buffering without closing the transport, so resuming needs no reconnect or browser relaunch.
        internal void Suspend()
        {
            // Publish under the receive lock so no event is buffered after this call returns.
            lock (_syncRoot)
            {
                _isSuspended = true;
            }
        }

        // Applies one recorder locator amendment to the events it refers to and returns how many were updated.
        // An event matches when the trigger node of its chain, or of the drop element a drag and drop names in
        // value.target, carries the amendment's locatorId. The matching chain is patched in place: its locator,
        // the ranked candidates, and the locator strength, each only when the amendment carries a usable value.
        // Pure JSON patching with no connection state, so it runs under the caller's lock and in tests without a
        // transport. Never throws: an amendment that is not an object, has no text identifier, or names an unknown
        // identifier updates nothing.
        internal static int UpdateLocators(IEnumerable<JsonObject> events, JsonNode amendment)
        {
            // An amendment without a text identifier refers to no event, whatever else it carries.
            var locatorId = AutomationBuilder.ResolveText(value: (amendment as JsonObject)?["locatorId"]);
            if (locatorId.Length == 0)
            {
                return 0;
            }

            // Read the corrections once; an absent or mistyped member leaves that part of each event unchanged.
            var locator = AutomationBuilder.ResolveText(value: amendment["locator"]);
            var locatorStrength = AutomationBuilder.ResolveText(value: amendment["locatorStrength"]);
            var locators = amendment["locators"] as JsonArray;

            // Visit every event, because one element can be the trigger of several buffered events.
            var updated = 0;
            foreach (var model in events)
            {
                // An event holds its own chain, and a drag and drop also holds the chain of its drop element.
                JsonObject[] holders = [model, model["value"]?["target"] as JsonObject];
                var isUpdated = false;
                foreach (var holder in holders.Where(predicate: holder => holder is not null))
                {
                    // Skip chains that target no element or whose trigger node carries another identifier.
                    var properties = AutomationBuilder.GetTriggerNode(model: holder)?["properties"] as JsonObject;
                    var eventLocatorId = AutomationBuilder.ResolveText(value: properties?["locatorId"]);
                    if (eventLocatorId != locatorId)
                    {
                        continue;
                    }

                    // The chain locator becomes a rule locator, so replace it only with a non-empty locator.
                    if (locator.Length > 0)
                    {
                        holder["chain"]["locator"] = locator;
                    }

                    // Each chain owns a detached copy of the candidates, because a JSON node has a single parent.
                    if (locators is not null)
                    {
                        properties["locators"] = locators.DeepClone();
                    }

                    // Keep the recorded strength when the amendment reports none.
                    if (locatorStrength.Length > 0)
                    {
                        properties["locatorStrength"] = locatorStrength;
                    }

                    isUpdated = true;
                }

                // Count the event once, whichever of its chains matched.
                if (isUpdated)
                {
                    updated++;
                }
            }

            return updated;
        }

        // Shares one lock with diagnostics so receive and cleanup never publish torn recorder state.
        // Overwrites any earlier failure; status snapshots report only the most recent error.
        private static void SetError(RecorderConnection instance, string message)
        {
            lock (instance._syncRoot)
            {
                instance._error = message;
            }
        }

        #endregion
    }
}
