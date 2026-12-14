# Automation API

Invoke an automation and wait for the result, resolve macros, or stop a running session. All routes start with `/api/v4/g4/` and need no token header. See [tokens](../install-and-run/04-tokens.md) for what the Hub checks.

Base route: `/api/v4/g4/automation`

`automation.json` in the examples is a `G4AutomationModel`. See [what an automation is](../../../g4-engine/docs/understand-a-g4-automation/01-what-an-automation-is.md) for a complete minimal sample.

## Capabilities of an entry

A rule, a job, a stage and a Parallel entry can carry a `capabilities` object. It follows the W3C style: generic keys
sit directly in the object, and everything that belongs to one vendor or platform sits in its own `<vendor>:options`
block.

```json
{
    "$type": "Action",
    "pluginName": "InvokeClick",
    "capabilities": {
        "displayName": "Sign in",
        "sqd:options": {
            "disabled": true
        }
    }
}
```

| Key | Read by | Meaning |
| --- | --- | --- |
| `displayName` | Designer | The name of the step on the canvas; rules only |
| `sqd:options` | Designer | Options of the workflow designer (`sqd` stands for Sequential Workflow Designer) |
| `sqd:options.disabled` | Designer | `true` leaves the entry, and everything inside it, out of the runs the designer starts |
| `sqd:options.source` | Designer | `template` marks a rule whose plugin is a template, so the designer offers to open it; rules only |
| `<vendor>:options` | The vendor | Any other block; the designer keeps it unchanged when it opens and saves the automation |

> **Important:** The engine does not read `sqd:options`. The designer and G4 Studio Test Wright remove disabled
> entries before they start a run. Every other caller, such as this API or a bot, runs them.

The designer writes `sqd:options.source` itself, from the manifest of the rule's plugin, every time it creates or loads
the rule. A value written by hand is replaced, and a rule that carries the mark never holds the template's own rules.

## Actions at a glance

| Verb | Route | Summary |
| --- | --- | --- |
| POST | `/api/v4/g4/automation/file/invoke` | Invokes an automation session from a file. |
| POST | `/api/v4/g4/automation/invoke` | Invokes an automation session. |
| POST | `/api/v4/g4/automation/base64/invoke` | Invokes an automation session using Base64-encoded input. |
| POST | `/api/v4/g4/automation/init` | Initializes an automation request. |
| POST | `/api/v4/g4/automation/resolve` | Resolves macros in the provided G4AutomationModel. |
| GET | `/api/v4/g4/automation/stop/{automationId}` | Stops a running automation session. |

## Actions

### POST /api/v4/g4/automation/file/invoke

| Item | Value |
| --- | --- |
| Swagger summary | "Invokes an automation session from a file." |
| Request body | `FileInvokeModel` |
| Responses | 200, 400 |

```bash
curl -X POST "http://localhost:9944/api/v4/g4/automation/file/invoke" \
    -H "Content-Type: application/json" \
    -d '{"path": "C:/automations/open-page.json"}'
```

### POST /api/v4/g4/automation/invoke

| Item | Value |
| --- | --- |
| Swagger summary | "Invokes an automation session." |
| Request body | `G4AutomationModel` |
| Responses | 200, 400 |

```bash
curl -X POST "http://localhost:9944/api/v4/g4/automation/invoke" \
    -H "Content-Type: application/json" \
    -d @automation.json
```

### POST /api/v4/g4/automation/base64/invoke

| Item | Value |
| --- | --- |
| Swagger summary | "Invokes an automation session using Base64-encoded input." |
| Request body | `string` |
| Responses | 200, 400 |

```bash
curl -X POST "http://localhost:9944/api/v4/g4/automation/base64/invoke" \
    -H "Content-Type: application/json" \
    -d "\"$(base64 -w0 automation.json)\""
```

### POST /api/v4/g4/automation/init

| Item | Value |
| --- | --- |
| Swagger summary | "Initializes an automation request." |
| Request body | `G4AutomationModel` |
| Responses | 200 |

```bash
curl -X POST "http://localhost:9944/api/v4/g4/automation/init" \
    -H "Content-Type: application/json" \
    -d @automation.json
```

### POST /api/v4/g4/automation/resolve

| Item | Value |
| --- | --- |
| Swagger summary | "Resolves macros in the provided G4AutomationModel." |
| Request body | `G4AutomationModel` |
| Responses | 200 |

```bash
curl -X POST "http://localhost:9944/api/v4/g4/automation/resolve" \
    -H "Content-Type: application/json" \
    -d @automation.json
```

### GET /api/v4/g4/automation/stop/{automationId}

| Item | Value |
| --- | --- |
| Swagger summary | "Stops a running automation session." |
| Request body | none |
| Responses | 200 |

```bash
curl "http://localhost:9944/api/v4/g4/automation/stop/my-run-1"
```
