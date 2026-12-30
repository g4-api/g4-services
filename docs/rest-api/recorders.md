# Recorders API

Register recorders by name and reach each one through its own Model Context Protocol (MCP) endpoint on the Hub. All
routes start with `/api/v4/g4/` and need no token header.

Use this API when a client can reach the Hub but not the machine a recorder runs on. The client calls the recorder's
own tools through the Hub, so pointing it at the recorder or at the Hub is a change of address only.

## Actions

| Verb | Route | Swagger summary | Request body | Responses |
| --- | --- | --- | --- | --- |
| GET | `/api/v4/g4/recorders` | "List the registered recorders" | none | 200 |
| PUT | `/api/v4/g4/recorders/{name}` | "Register a recorder" | `RecorderEndpointModel` | 200, 400 |
| DELETE | `/api/v4/g4/recorders/{name}` | "Remove a recorder" | none | 204, 404 |
| POST | `/api/v4/g4/recorders/{name}/mcp` | "Handle MCP JSON-RPC requests for one recorder" | JSON-RPC request | 200, 202, 404 |

## The registry

The Hub forwards requests only to registered recorders. The registry is the allow-list of the recorder endpoint.

- `name` is 1 to 64 letters, digits, dashes or underscores. Names are compared without regard to case.
- `kind` is `uia`, `sap`, `chromium`, `android` or `swing`.
- `baseUrl` is an absolute HTTP or HTTPS origin, such as `http://machine-b:9955`. A path or a query is rejected.

The registry lives in memory. Recorders registered through the API last until the Hub restarts. Recorders listed in
the Hub settings are registered at startup:

```json
{
    "G4": {
        "Recorders": [
            { "Name": "desk", "Kind": "uia", "BaseUrl": "http://machine-b:9955" }
        ]
    }
}
```

Register a recorder at runtime:

```bash
curl -X PUT "http://localhost:9944/api/v4/g4/recorders/desk" \
    -H "Content-Type: application/json" \
    -d '{ "kind": "uia", "baseUrl": "http://machine-b:9955" }'
```

## The recorder MCP endpoint

`POST /api/v4/g4/recorders/{name}/mcp` accepts `initialize`, `tools/list` and `tools/call`. It is separate from the
Hub's main MCP endpoint at `/api/v4/g4/mcp`.

| Tools | What the Hub does |
| --- | --- |
| `g4.GetScreenshot`, `g4.ConvertScreenshotPoint`, `g4.MovePointer`, `g4.ResolveGroundedElement`, `g4.SetWindowFocus` | Forwards the call to the recorder unchanged |
| `g4.InvokePointerClick`, `g4.InvokePointerDrag`, `g4.InvokePointerScroll`, `g4.SendKeyboardKeys`, `g4.SendKeyboardText` | Forwards the call to the recorder unchanged |
| `g4.StartRecording`, `g4.GetRecordingStatus`, `g4.StopRecording` | Runs the Hub's recording sessions; stop returns the flow |

`g4.StartRecording` takes `settings`, the start body of the [Recordings API](recordings.md). `authentication` is
required. The first entry of `recorders`, when given, supplies the capture options. Its address is ignored, because
the Hub routes to the registered recorder. A session started here is also visible to the Recordings API and to the
recording tools of the main MCP endpoint.

The driver defaults to the one of the recorder's family. A start that names the driver of another family is refused.

| Kind | Driver | Recorder port |
| --- | --- | ---: |
| `uia` | `UiaDriver` | 9955 |
| `chromium` | `ChromeDriver` | 9956 |
| `sap` | `SapDriver` | 9957 |
| `android` | `AndroidDriver` | 9958 |
| `swing` | `SwingDriver` | 9959 |

The Chromium, Android and Swing recorders list every tool, but have not solved the screen and input tools on their
surface yet. Such a tool answers with a tool result that has `isError` set and says it is not implemented.
The recorder's capabilities report names these tools in `notImplementedTools`. The recording tools work for every
kind.

Register the endpoint in an MCP client as an HTTP server:

```json
{
    "mcpServers": {
        "g4-recorder": {
            "type": "http",
            "url": "http://localhost:9944/api/v4/g4/recorders/desk/mcp"
        }
    }
}
```

## SAP recorders

A recording on a `sap` recorder is built from what SAP GUI itself reports: the recorder's `nativeSap` stream. Each SAP
action becomes one rule on the SAP control it happened on, and the flow replays on the SAP driver.

1. The driver defaults to `SapDriver`. Set `driverParameters.driverBinaries` to the SAP driver server that replays the
   flow, for example `http://machine-b:5556`.
2. The mode is `standard`. The Hub refuses `user32` and `coordinate` for a SAP recorder.
3. `options` of the recorders entry carries the start values of the SAP recorder, such as `sapLogon` and `scope`. The
   Hub sets `streams` to `nativeSap` itself.
4. Stop closes a SAP Logon that the recorder launched for the recording. A SAP Logon that was already open stays open.

| SAP action | Rule | Argument |
| --- | --- | --- |
| A text is set on a field | `SendKeys` | `{{$ --Keys:<text>}}` |
| A button is pressed, or a menu, tab or radio button is selected | `InvokeClick` | none |
| A virtual key is sent, such as Enter | `SendSapVirtualKey` | `{{$ --Key:<number>}}` |
| Another method is called | `InvokeSapMethod` | `{{$ --Method:<name> --Arguments:<JSON array>}}` |
| Another property is set | `SetSapProperty` | `{{$ --Name:<name> --Value:<JSON value>}}` |

These rules apply:

1. `SendSapVirtualKey`, `InvokeSapMethod` and `SetSapProperty` are SAP plugins of the G4 plugins package. They run on
   the SAP driver only.
2. `Arguments` and `Value` are JSON, so text, numbers and booleans keep their type. A value that the rule argument
   cannot carry as it is, such as text with whitespace followed by `--`, is written as Base64 with the `--Base64`
   switch.
3. The recorder replaces values on password fields with `***`. The flow keeps that placeholder and never holds the
   real value. Replace it before the flow is run.
4. Clicks and keys performed with the recorder's input tools are real input. SAP GUI reacts to them, and the flow
   holds what SAP GUI reported, not the click or the key itself.

Limits: the flow holds only what SAP GUI Scripting reports. Some controls and windows report nothing, so actions on
them are missing from the flow without an error. Examples are map, stage and SAP chart controls, the content of an
HTML viewer or an Office document, Windows file dialogs and external graphics programs. Drag and drop is disabled in
SAP GUI while a recording is open. Check the flow after recording such a screen. The full list is in the G4 recorders
documentation:
[SAP recording messages, Limits](https://github.com/g4-api/g4-recorders/blob/main/docs/events/sap-message.md#limits).

## Swing recorders

A recording on a `swing` recorder covers one Java application, which is one Java process with all of its windows. The
recorder's agent runs inside the application and names every step after the G4 action that repeats it.

1. The driver defaults to `SwingDriver`. Set `driverParameters.driverBinaries` to the folder or the address of the
   Swing driver server that replays the flow, for example `http://localhost:5557`.
2. `driverParameters.capabilities.alwaysMatch` carries `swing:options`. `app` starts an application, and `attach`
   takes a running one by `processId`, `mainClass` or, on Windows, `windowTitle`. The flow keeps the same options.
3. The mode is always `standard`.
4. Stop ends an application that the recording started. One that was already open stays open.

| What the user does | Rule | Argument |
| --- | --- | --- |
| Clicks a control, a cell, a node, an entry or a tab | `InvokeClick`, `InvokeDoubleClick` or `InvokeContextClick` | none |
| Types into a field | `SendKeys` | `{{$ --Keys:<text>}}`, with `--Clear` when the field held a text before |
| Empties a field | `ClearElementContent` | none |
| Presses a key with Control, Alt, Shift or Meta | `SendKeys` | `{{$ --Keys:<key> --Modifier:<JSON array>}}` |
| Presses Enter, Escape or a function key | `SendKeyboardKey` | `{{$ --Key:<key>}}` |
| Chooses a menu item | `SelectSwingMenu` | `{{$ --Path:<JSON array>}}`, with `--ContextMenu` for a context menu |
| Edits a table cell | `SetSwingCell` | `{{$ --Where:<JSON object> --Column:<column> --Value:<text>}}`, or `--Row` instead of `--Where` |
| Moves a slider, a spinner or a divider | `SetSwingProperty` | `{{$ --Name:<name> --Value:<number>}}` |
| Chooses files in a Swing file chooser | `SelectSwingFiles` | `{{$ --Paths:<path or JSON array>}}` |
| Opens or closes a tree folder, or closes a window | `InvokeSwingMethod` | `{{$ --Method:<name> --Arguments:<JSON array>}}` |

These rules apply:

1. A process number changes with every start. When you recorded with `attach.processId`, change the option before you
   run the flow: use `app` to start the application, or `attach.mainClass`.
2. The recorder replaces the text of a password field with `***`. Replace it before the flow is run.
3. Drag and drop, the mouse wheel, dialogs of the operating system and JavaFX panels are not recorded. The full list is
   in the G4 recorders documentation:
   [Swing recorder events, Limits](https://github.com/g4-api/g4-recorders/blob/main/docs/events/swing-events.md#limits).

## Errors

| Situation | Answer |
| --- | --- |
| The name is not registered | HTTP 404 with an error body |
| The recorder does not answer | A JSON-RPC error with code `-32000` that names the recorder and its address |
| A recording tool fails, for example a missing `authentication` | A tool result with `isError` set and the reason as text |
| A tool the recorder has not solved yet, on a `chromium` or `android` recorder | A tool result with `isError` set that says the tool is not implemented |
| A start names the driver of another family, or a physical mode for a SAP recorder | A tool result with `isError` set and the reason as text |
| A notification, such as `notifications/initialized` | HTTP 202 without a body |

## Clicks and keys

The recorder performs clicks and keys itself, so no driver session is needed to act on the recorder's machine. A
recording that is open while the input tools run captures them. On a `uia` recorder the Hub turns them into flow rules
such as `InvokeUser32Click`, `SendUser32Keys` and `SendUser32KeyboardKey`. On a `sap` recorder the flow holds the SAP
actions that the input caused; see [SAP recorders](#sap-recorders).

A recorder that has its input tools switched off does not list them. Use `g4.SendRule` on a driver session then.
