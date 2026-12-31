# Changelog

All notable user-visible changes to the G4 Hub are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 2026.12.31.4

### Changed

- The Hub uses `G4.Api` version `2026.12.31.85`, and `G4.Plugins.Common` and `G4.Plugins.Ui` version `2026.12.31.190`.

### Fixed

- `SendUser32Keys` and `SendUser32KeyboardKey` send long input with short pauses in parts, unless `Sticky` is set. Such
  input used to run into the command timeout.
- `SendUser32Keys` and `SendUser32KeyboardKey` name the element that they did not find. They used to report only that
  the time ran out.
- `SendUser32KeyboardKey` without a key reports that no key was given, not that the key is unsupported.

## 2026.12.30.3

### Changed

- The Hub uses `G4.Plugins.Common` and `G4.Plugins.Ui` version `2026.12.30.189`. Update the UIA driver server to
  version `2026.12.30.52` or later together with the Hub: an older Hub types without a pause on the new driver.
- Every User32 action fails with a clear error when the session has no UIA driver. Before, only
  `InvokeUser32DragAndDrop` failed; the others did nothing and the rule passed.
- `SendUser32Keys` and `SendUser32KeyboardKey` fail when a key, a keyboard layout or a delay is not valid.
  `SendUser32Keys` also rejects text with a line break; send `Enter` with `SendUser32KeyboardKey`. Input whose pauses
  take more than 20 seconds is sent in parts, so the parts before a wrong character are already typed.
- A User32 delay of `0` means no pause. Without a delay, the pause stays 100 ms.

### Fixed

- `SendUser32KeyboardKey` presses the numeric keypad keys, the left and right modifier keys and `Pause`, and
  `SendUser32Keys` types the euro sign.

## 2026.12.30.2

### Added

- Recordings accept the Swing recorder (`SwingDriver`, port 9959). The Hub starts it with the `swing:options` of the
  driver parameters and builds a flow with the Swing actions, which replays on the Swing driver. See
  [Swing recorders](rest-api/recorders.md#swing-recorders).

## 2026.12.30.1

### Added

- Flows can automate Java Swing applications. The Hub includes the `SwingDriver` and the actions `InvokeSwingMethod`,
  `SetSwingProperty`, `SelectSwingMenu`, `SetSwingCell` and `SelectSwingFiles`. Set `driverParameters.driverBinaries`
  to the folder or the address of the Swing driver server.

### Changed

- The Hub uses `G4.Plugins.Common` and `G4.Plugins.Ui` version `2026.12.29.188`.

## 2026.12.24.98

### Added

- A recipe for running a Windows flow on the `Xpath3` engine of the UIA driver server. See
  [Run a Windows flow on the Xpath3 engine](recipes.md#run-a-windows-flow-on-the-xpath3-engine).

### Changed

- The Hub uses `G4.Plugins.Common` and `G4.Plugins.Ui` version `2026.12.24.187`. The plugins behave as before.

## 2026.12.16.97

### Added

- A recording turns the assertion and wait steps of the Chromium recorder into `Assert` and `WaitFlow` actions, as it
  does for the UIA recorder. A step inside a shadow root targets its shadow path, and the step carries the element
  name, the DOM context and the locator candidates of a Chromium action.
- The `options` of a recorder in a recording start request also reach a Chromium recorder, which now serves the
  overlay options.

## 2026.12.14.96

### Added

- The designer can disable any step: an action, a region, a Job, a Stage or a Parallel container. Right-click the step
  and choose **Disable**. A disabled step is dimmed, carries a badge, stays in the saved automation, and is left out of
  the runs the designer starts. A disabled region switches off everything inside it. A run with nothing left is refused.
- The designer can copy and paste a step with everything inside it, from the right-click menu or with `Ctrl+C` and
  `Ctrl+V`. **Paste inside** makes the copy the first step of a Job, a loop or any other region and pushes the others
  down; **Paste after** puts it after the step. The copy is kept on the system clipboard, so it can be pasted in another
  tab or in VS Code.
- The designer can duplicate a step with everything inside it, from the right-click menu or with `Ctrl+D`.
- The right-click menu of the designer has a new look: the step's name and kind, a bar of icon buttons, and shortcuts.
  It stays inside the window and works with the arrow keys, `Enter` and `Esc`.
- The designer can show what is inside a template. A template step has a round button; the button, **Open template** in
  the right-click menu, or `Enter` on the selected step opens it, and the canvas shows the template's steps as the Hub
  has them now. A template inside a template opens the same way. A path bar over the canvas leads back, and `Esc` goes up
  one level. The view is read-only; a step can be copied out and pasted into the automation.
- A step whose plugin is a template carries `"source": "template"` in its `sqd:options` block. The designer writes it
  when it creates or loads the step, so an automation with a template step is saved with it from then on.
- The designer shows where a flow ends early. A step whose plugin ends the flow, such as **Stop Flow**, **Stop
  Automation** or **Close Browser**, is drawn without a line out of it, and the steps after it in the same Job are
  drawn apart from the flow and dimmed. The next Job or Stage stays connected. Steps can still be dropped after such a
  step. A plugin is marked with `interrupt: true` in its manifest, under `context.integration.sequentialWorkflow`.
- The **Stop Automation** action is available in the designer, with the G4 plugins that provide it.
- `capabilities` follows the W3C style. Rules, jobs, stages and Parallel entries keep any `<vendor>:options` block when
  the designer opens and saves an automation; `sqd:options` is the designer's own. See
  [Automation API](rest-api/automation.md).

### Changed

- The Hub uses `G4.Api` 2026.12.14.83, the engine packages 2026.12.14.115 and the G4 plugins packages 2026.12.14.186.

### Fixed

- **Stop** stops the whole automation. Before, a run with more than one Job could go on after Stop: a Job or a Stage
  with its own driver still ran, the data rows that waited for their turn still started, and the designer was told
  "stopped" while the run continued. Now every run of the automation stops, with all its data rows, stages, jobs and
  Parallel lanes, and the designer is answered when the run has ended. `GET /api/v4/g4/automation/stop/{automationId}`
  and the `g4.StopFlowInvocation` tool stop the same way and return when the run has ended.
- A Stop request no longer answers "stopped" to the other designers that are running an automation at the same time.
- Undo in the designer no longer brings back the automation that was open before the current one. The first Undo after
  loading an automation and editing it now takes back only the edit.
- The items of the designer's right-click menu no longer move when the pointer is over them.

## 2026.12.04.95

### Added

- A harness runs API: `GET /api/v4/g4/harnesses`, `POST /api/v4/g4/harnesses/runs`,
  `DELETE /api/v4/g4/harnesses/runs/{id}` and one route per recorder of a run at
  `/api/v4/g4/harnesses/runs/{id}/recorders/{name}/mcp`. The Hub runs Claude Code, Codex, OpenCode or Hermes on its
  own machine with the harness the request carries, and streams the run as Server-Sent Events or returns one JSON
  result. The request, events and result are the same contract the VS Code extension's local runner uses. The agent
  records through the Hub with one or more recorders, never handles the G4 credentials, and the recorded flows come
  back in the result; the Hub keeps nothing. See [Harnesses API](rest-api/harnesses.md).

### Changed

- The Hub uses the engine packages 2026.12.3.114, G4 plugins 2026.12.3.185 and `G4.Api` 2026.12.3.82, with
  `G4.WebDriver` 2026.12.2.23 and its SAP WebDriver client fixes. It loads the SAP action plugins
  `SendSapVirtualKey`, `InvokeSapMethod` and `SetSapProperty`, so a recorded SAP flow replays on the SAP driver.

## 2026.12.01.94

### Added

- A recorder registry and one MCP endpoint per registered recorder at `/api/v4/g4/recorders/{name}/mcp`. A client that
  reaches only the Hub calls the recorder's own tools through it. The registry accepts the `uia`, `sap`, `chromium`
  and `android` recorder families. See [Recorders API](rest-api/recorders.md).
- `GET /api/v4/g4/recorders`, `PUT /api/v4/g4/recorders/{name}` and `DELETE /api/v4/g4/recorders/{name}` manage the
  registry. Recorders listed under `G4:Recorders` in the settings are registered at startup.
- The recorder endpoint forwards the recorder's input tools (click, drag, scroll, key chord, typed text), so a
  client records and drives a remote desktop through the Hub without a driver session.
- On the recorder endpoint, the recording tools run through the Hub's recording sessions and stop returns the flow,
  for every recorder family. A start that names the driver of another family is refused.
- Recordings accept the SAP recorder (`SapDriver`, port 9957). The Hub starts it with the `nativeSap` stream, builds
  one rule per SAP action on the SAP control it happened on, and closes a SAP Logon the recorder launched. A SAP
  recorder records in `standard` mode only. The SAP start values are sent again after an automatic reconnect.
- Recorded SAP flows hold `SendKeys`, `InvokeClick`, `SendSapVirtualKey`, `InvokeSapMethod` and `SetSapProperty` rules.
  A rule on an unnamed SAP control, such as a password field, carries no element name.

## 2026.11.27.93

### Changed

- The repository no longer pins the .NET SDK: `global.json` is removed, so builds use the SDK that the machine or the
  release runner provides.

## 2026.11.26.92

### Added

- Recordings accept the Android recorder (`AndroidDriver`, port 9958): the Hub starts and stops it through `StartRecorder` and `StopRecorder`, and converts its events with the Chromium rule builder.
- Recorded Chromium element rules carry the recorder's Base64 DOM context in `capabilities.domContext` and `capabilities.domContextLength`.
- Recorded Chromium element rules carry the recorder's ranked locator candidates in `capabilities.locators`, `capabilities.locatorStrength`, `capabilities.shadowPath` and `capabilities.originalLocator`.
- Recorded Chromium element rules whose target is inside a shadow root use the recorder's `ShadowPath` candidate as `onElement`, with `locator` set to `CssSelector`; a `Broken` shadow path falls back to the host XPath.
- The Hub applies the recorder's `ReceiveLocatorAmendment` corrections to events it has already buffered.
- Recorded drag and drop: a Chromium `InvokeDragAndDrop` event becomes an `InvokeDragAndDrop` rule that drops on the
  target's locator or by the recorded distance, with the target's candidates in `capabilities.target`. A UIA `Left Up`
  that carries `value.drag` becomes `InvokeUser32DragAndDrop` in every mode, with element points where a locator exists
  and screen points (`--X --Y`, `--TargetX --TargetY`) otherwise; coordinate mode uses screen points only. Locator
  amendments also correct the drop element (000b935, 67ee706).
- Input Actions Groups in the designer: input actions (plugin type `InputAction`) are listed in the toolbox, an input
  action must sit directly inside an Input Actions Group (`InvokeInputActions`) and a group may hold only input actions,
  both as errors, and an empty group is a warning (197f291).
- Parallel containers: a `Parallel` container runs stages at the top level and jobs inside a Stage, and the designer
  validates its placement (c5c15a4).
- A recorded UIA `Middle Up` release becomes `InvokeMiddleClick` in `standard` mode and `InvokeUser32MiddleClick` in the
  other modes.
- Recordings domain and an MCP server built on the official SDK (bc38142).
- MCP tool resolution (11a8d55).
- Namespace-aware tools and toolbox filtering (c65ecea).
- The `SendRules` tool runs a batch of rules in one call (6658bbf).
- The `RegisterCapability` tool (dfb1ad2).
- Framed, mutation-aware scrollbars in the smart editor (204ec5c).
- Per-field Base64 encoding in the G4 editor (5f90a3a).
- A calculator icon (a4ac73b).
- Unlimited license token information in the README (26bca9d).
- A recorded Android `InvokeLongClick` becomes an `InvokeLongClick` rule with `{{$ --Duration:<ms>}}`, and a recorded
  `SwitchActivity` becomes a `SwitchActivity` rule with `{{$ --Package:<package> --Activity:<activity>}}`, the
  arguments the new plugins read.
- A Chromium middle click recorded as `InvokeMiddleClick` becomes an `InvokeMiddleClick` rule on the recorded element.
- The release pipeline runs the Hub unit tests and the designer tests on Windows, without the `LocalOnly` category,
  and publishes the Docker images, the standalone Hub and the release only after they pass.

### Changed

- The Hub uses `G4.Api` 2026.11.25.80, the engine packages 2026.11.25.113 and the `G4.Plugins.*` packages
  2026.11.25.178, which add the middle-click plugins, `InvokeScroll --Relative`, and the `InvokeLongClick` and
  `SwitchActivity` plugins that recorded rules now use.
- A push that changes only changelogs or workflow files no longer starts a release.
- `FindTool` returns the full tool model with its namespace (17a1356).
- Tool discovery handles `take` differently (c34cd5b).
- The G4 CLI argument generation and array parameter handling were improved (fd8d04a).
- `POST cache/sync` returns a result for each MCP server (6a0ec20).
- The standalone install now states the updated SDK requirement (7512207).
- The automation pipeline uses Selenium Chrome (4299f89).
- The editor, APIs and manifest handling were enhanced (06f12c3).
- Theme, run states and editor behavior were improved (c15f627).
- The switch field is an accessible checkbox toggle (8558f28).
- Custom string fields no longer use Base64 for some fields (94f8e6e).

### Fixed

- The API test collection expects 200 for a job without rules. The engine accepts such a job since it added Parallel
  containers, and it runs nothing, so the case that expected 400 failed the release.
- A recorded scroll becomes `InvokeScroll` with `{{$ --Left:<x> --Top:<y> --Relative}}`, which scrolls by the Chromium
  wheel deltas, or by 120 pixels per notch along the recorded direction when there are none. Before, the argument used
  `--direction` and `--times`, which `InvokeScroll` does not read. The plugin runs JavaScript, so the rule replays on
  web pages only.
- Recorded `SendUser32KeyboardKey` rules, discrete keys and shortcut chords, no longer carry `onElement`, because the
  plugin sends the key to the focused window.
- The designer removes a `Switch` parameter's flag, such as `--Base64`, from the rule argument when the switch is turned off; before, the flag stayed and the engine still read the switch as on.
- SignalR automation error payloads are handled correctly (98b7551).
- Designer start-up keeps working when a plugin type is missing (f3e721a).
- Toolbox steps are found by plugin key and the Display Name label is correct (bbb09a8).
- Non-inlined toolbox icons are drawn dark in light VS Code themes (682a5ef).
- `Regex.Replace` is case-insensitive and has a timeout (7943416).
- Form controls in the smart editor inherit the font size (7ac0e97).
- The embedded Hub API token was removed from the README (097dc96).
