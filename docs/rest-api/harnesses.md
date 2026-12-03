# Harnesses API

Run an agent harness (Claude Code, Codex, OpenCode or Hermes) on the Hub machine for a client that reaches only the
Hub. All routes start with `/api/v4/g4/` and need no token header.

Use this API when the client and the screen to record are on different machines. The round trip of a run is:

1. The client sends the harness and the prompt to the Hub.
2. The Hub starts the harness on its own machine.
3. The harness calls the Hub's tool servers.
4. The Hub forwards the screen, input and recording calls to the recorders on the other machines.
5. The harness's events and its result come back through the Hub to the client.

The VS Code extension keeps its own local runner as well. Both runners take the same run request and answer with the
same events and result, so a client switches between them without changing the request.

## Actions

| Verb | Route | Swagger summary | Request body | Responses |
| --- | --- | --- | --- | --- |
| GET | `/api/v4/g4/harnesses` | "List the harness types" | none | 200 |
| POST | `/api/v4/g4/harnesses/runs` | "Run a harness" | `HarnessRunRequestModel` | 200, 400, 404, 409 |
| DELETE | `/api/v4/g4/harnesses/runs/{id}` | "Stop a run" | none | 204, 404 |
| POST | `/api/v4/g4/harnesses/runs/{id}/recorders/{name}/mcp` | "Handle MCP JSON-RPC requests for one recorder of a run" | JSON-RPC request | 200, 202, 404 |

`GET /api/v4/g4/harnesses` returns the harness types the Hub can run: `claude`, `codex`, `hermes` and `opencode`.

## Start a run

`POST /api/v4/g4/harnesses/runs` starts the harness the request carries. The Hub keeps no harness settings.

| Field | Meaning |
| --- | --- |
| `harness.type` | Required. `claude`, `codex`, `opencode` or `hermes`. It selects the command line and the output reader. |
| `harness.executable` | The tool on the Hub machine, or a launcher such as `start-claude.cmd`. Empty runs the type's own command from the Hub's `PATH`. |
| `harness.arguments` | Extra arguments placed before the Hub's own, such as a permission mode. |
| `harness.environment` | Values set for the harness process only, such as a provider key. Never logged and never returned. |
| `harness.model`, `harness.effort` | Optional. Empty keeps the tool's own default. |
| `prompt` | Required. What the agent is asked to do. |
| `recorders` | The names of registered recorders (see [Recorders](recorders.md)). Empty for a session that records nothing. |
| `recording` | Required with `recorders`. The [Recordings](recordings.md) start body: `authentication` and, optionally, one `recorders` entry with capture options. |
| `timeoutMinutes` | Optional. The longest the run may take. 0 or absent means no limit. |

```bash
curl -N -X POST "http://localhost:9944/api/v4/g4/harnesses/runs" \
    -H "Content-Type: application/json" \
    -d '{ "harness": { "type": "claude", "model": "claude-opus-5-5" },
          "prompt": "Record a login with a wrong password.", "recorders": [ "desk" ],
          "recording": { "authentication": { "token": "<your-g4-token>" } } }'
```

The response is a Server-Sent Events stream by default. Each message is named by its kind and carries one JSON event
with `kind`, `runId` and `text`:

| Kind | What it reports |
| --- | --- |
| `run` | The Hub started the run. The event carries the run id the stop route takes. |
| `session`, `ready` | The agent named its session and what it started with. |
| `text`, `tool` | The agent wrote text or called a tool. |
| `error` | The agent or the Hub reported an error. |
| `flow` | The agent stopped a recording and the Hub kept its flow. |
| `result` | The agent gave its final answer. |
| `completed` | The run ended. The event's `result` holds the run result. It is always the last event. |

With `Accept: application/json`, the response is the run result alone, once the run ends:

| Result field | Meaning |
| --- | --- |
| `harness` | The harness type the run started. |
| `status` | `completed`, `failed`, `stopped` or `timedOut`. |
| `finalMessage` | The agent's final answer. |
| `flows` | Each recording the agent stopped, in stop order. See the flow fields below. |
| `errors` | The errors reported during the run. |
| `exitCode` | The harness exit code; null when the run was stopped. |

| Flow field | Meaning |
| --- | --- |
| `recorder` | The recorder the recording ran on. |
| `recordingId` | The recording id. |
| `flow` | The recorded flow. An empty recording has a null `flow`. |
| `name`, `result`, `note` | The scenario name, verdict and note. The Hub leaves them empty; the extension's local runner fills them. |

The Hub keeps nothing after a run ends. The result is the only copy of the flows, so save them on the client.

## Recording in a run

A run gives the agent the Hub's tool servers only, and none of the agent's own:

1. `g4`: the Hub's main MCP endpoint at `/api/v4/g4/mcp`.
2. `g4-recorder-<name>`: one route per recorder at `/api/v4/g4/harnesses/runs/{id}/recorders/{name}/mcp`.

Each recorder route forwards to its registered recorder like the
[recorder MCP endpoint](recorders.md#the-recorder-mcp-endpoint), with two additions:

1. `g4.StartRecording` runs with the run's `recording` settings, whatever settings the agent sent. The agent starts
   each recording with empty settings and never handles the G4 credentials.
2. The flow of every `g4.StopRecording` is kept for the run's result.

A recording that is still open when the run ends is stopped, and its flow is kept. The brief tells the agent to act
only through these tools: the agent runs on the Hub machine, while the screens belong to the recorders' machines.

## Stop a run

`DELETE /api/v4/g4/harnesses/runs/{id}` stops a running run. The harness process tree ends, open recordings are
stopped and kept, and the run's response ends with a `completed` event whose status is `stopped`. A client that
disconnects stops its run the same way, because there is nothing to reconnect to.

## Harness types

| Type | Command line the Hub builds | Tool servers |
| --- | --- | --- |
| `claude` | `--print --output-format stream-json --verbose` | `--mcp-config` file with `--strict-mcp-config`; the servers' tools are allowed |
| `codex` | `exec --json --skip-git-repo-check -C <work> -o <file> -` | `-c mcp_servers.<name>.url=...` |
| `opencode` | `run --format json --dir <work>` | `OPENCODE_CONFIG_CONTENT` with remote servers |
| `hermes` | `chat --query-file - --format stream-json --yolo --in <work>` | `config.yaml` in a home of the run's own |

Every harness reads the prompt from standard input. A Hermes run copies `config.yaml` and `.env` from its base home:
`HERMES_HOME` in `harness.environment`, else the Hub's own `HERMES_HOME`, else `.hermes` in the Hub account's
profile folder. It adds the run's servers and points `HERMES_RUNTIME_DIR` at the base home unless the environment
names another runtime. A base configuration that already declares `mcp_servers` is refused. When the run ends, the
Hub stops the background gateway Hermes started for the run's home.

## Errors

| Situation | Answer |
| --- | --- |
| A recorder is not registered | HTTP 404 with an error body |
| The harness type is unknown, the executable is not found, the prompt is missing, a recorder is named twice, or `recording.authentication` is missing | HTTP 400 |
| A recorder already serves another run | HTTP 409 |
| The run id names no running run | HTTP 404 with an error body |
| The harness cannot start or fails | A `completed` event with status `failed` and the reason in `errors` |
