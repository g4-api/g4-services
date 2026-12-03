# Harnesses API

Run an agent harness (Claude Code, Codex, OpenCode or Hermes) on the Hub machine for a client that reaches only the
Hub. All routes start with `/api/v4/g4/` and need no token header.

Use this API when the client and the screen to record are on different machines. The round trip of a run is:

1. The client asks the Hub to run a harness.
2. The Hub starts the harness on its own machine.
3. The harness calls the Hub's tool servers.
4. The Hub forwards the screen, input and recording calls to the recorder on the other machine.
5. The harness's events and its result come back through the Hub to the client.

The VS Code extension keeps its own local runner as well. This API is the second runner, for remote work.

## Actions

| Verb | Route | Swagger summary | Request body | Responses |
| --- | --- | --- | --- | --- |
| GET | `/api/v4/g4/harnesses` | "List the configured harnesses" | none | 200 |
| POST | `/api/v4/g4/harnesses/{name}/runs` | "Run a harness" | `HarnessRunRequestModel` | 200, 400, 404, 409 |
| DELETE | `/api/v4/g4/harnesses/runs/{id}` | "Stop a run" | none | 204, 404 |
| POST | `/api/v4/g4/harnesses/runs/{id}/mcp` | "Handle MCP JSON-RPC requests for one run's recorder" | JSON-RPC request | 200, 202, 404 |

## Configure harnesses

Harnesses are configured in the Hub settings only. A run request names a harness and never carries a path, an
argument or an environment value, so the API cannot start any other program.

```json
{
    "G4": {
        "Harnesses": [
            {
                "Name": "claude",
                "Type": "claude",
                "Executable": "E:\\ai-agents-sandbox\\partitions\\g4-explorer\\start-claude.cmd",
                "Models": [ "claude-opus-5-5" ],
                "Efforts": [ "high" ],
                "TimeoutMinutes": 60
            },
            {
                "Name": "hermes",
                "Type": "hermes",
                "Executable": "E:\\ai-agents-sandbox\\tools\\hermes\\installs\\<id>\\environments\\<id>\\venv\\Scripts\\hermes.exe",
                "Models": [ "nvidia/nemotron-3-ultra-550b-a55b" ],
                "Environment": { "HERMES_HOME": "E:\\ai-agents-sandbox\\tools\\hermes" }
            }
        ]
    }
}
```

| Field | Meaning |
| --- | --- |
| `Name` | 1 to 64 letters, digits, dots, dashes or underscores. Compared without regard to case. |
| `Type` | `claude`, `codex`, `opencode` or `hermes`. It selects the command line and the output reader. |
| `Executable` | The tool, or a partition launcher such as `start-claude.cmd`. |
| `Arguments` | Extra arguments placed before the Hub's own, such as a permission mode. |
| `Models`, `Efforts` | The offered values. The first is the default; an empty list keeps the tool's own default. |
| `Environment` | Values set for the harness process, such as a provider key. Never listed by the API. |
| `TimeoutMinutes` | The longest a run may take. 0 or absent means no limit. |

An entry with an unknown type, an invalid name or no executable is skipped at startup.

## Start a run

`POST /api/v4/g4/harnesses/{name}/runs` starts the harness and answers with the run.

| Field | Meaning |
| --- | --- |
| `prompt` | Required. What the agent is asked to do. |
| `model`, `effort` | Optional. Empty selects the harness's first offered value. |
| `recorder` | The name of a registered recorder (see [Recorders](recorders.md)). Omit it for a session that records nothing. |
| `recording` | Required with `recorder`. The [Recordings](recordings.md) start body: `authentication` and, optionally, one `recorders` entry with capture options. |
| `timeoutMinutes` | Optional. A positive value replaces the harness's own limit for this run. |

```bash
curl -N -X POST "http://localhost:9944/api/v4/g4/harnesses/claude/runs" \
    -H "Content-Type: application/json" \
    -d '{ "prompt": "Record a login with a wrong password.", "recorder": "desk",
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
| `status` | `completed`, `failed`, `stopped` or `timedOut`. |
| `finalMessage` | The agent's final answer. |
| `flows` | Each recording the agent stopped, in stop order: `recordingId` and `flow`. An empty recording has a null `flow`. |
| `errors` | The errors reported during the run. |
| `exitCode` | The harness exit code; null when the run was stopped. |

The Hub keeps nothing after a run ends. The result is the only copy of the flows, so save them on the client.

## Recording in a run

A recording run gives the agent exactly two tool servers, and none of the agent's own:

1. `g4`: the Hub's main MCP endpoint at `/api/v4/g4/mcp`.
2. `g4-recorder`: the run's own recorder route at `/api/v4/g4/harnesses/runs/{id}/mcp`.

The run route forwards to the registered recorder like the [recorder MCP endpoint](recorders.md#the-recorder-mcp-endpoint),
with two additions:

1. `g4.StartRecording` runs with the run's `recording` settings, whatever settings the agent sent. The agent starts
   each recording with empty settings and never handles the G4 credentials.
2. The flow of every `g4.StopRecording` is kept for the run's result.

A recording that is still open when the run ends is stopped, and its flow is kept. The brief tells the agent to act
only through these tools: the agent runs on the Hub machine, while the screen belongs to the recorder's machine.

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

Every harness reads the prompt from standard input. A Hermes run copies `config.yaml` and `.env` from the base home
named by `HERMES_HOME`, adds the run's servers, and points `HERMES_RUNTIME_DIR` at the shared install. A base
configuration that already declares `mcp_servers` is refused. When the run ends, the Hub stops the background gateway
Hermes started for the run's home.

## Errors

| Situation | Answer |
| --- | --- |
| The harness name is not configured | HTTP 404 with an error body |
| The prompt is missing, the recorder is not registered, or `recording.authentication` is missing | HTTP 400 |
| The recorder already serves another run | HTTP 409 |
| The run id names no running run | HTTP 404 with an error body |
| The harness cannot start or fails | A `completed` event with status `failed` and the reason in `errors` |
