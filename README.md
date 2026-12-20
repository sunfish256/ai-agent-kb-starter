# AI Agent KB Starter

A starter pack for having an AI agent (Claude, Codex, etc.) build and maintain a **sourced personal knowledge base** from your work tools — email, chat, documents, meeting notes, issue trackers — with an optional task board.

Find decisions, current commitments, and standing preferences across topics. Trace each important statement back to its source.

## Files

| File | What it is |
|---|---|
| [`ai-agent-kb-starter.md`](ai-agent-kb-starter.md) | The starter pack: a setup template you fill in, instructions the AI follows (stages S0–S5, stop conditions, rules), and the KB specification |
| [`task-board-template.html`](task-board-template.html) | Optional single-file task board. Works with the Claude Artifacts database, a custom store you plug in, or as a read-only page |

## Quick start

Attach [the starter pack](ai-agent-kb-starter.md) to your agent and choose one prompt.

- **New KB** — Copy the setup prompt in §0, replace the example values, and choose whether to schedule updates. Attach [the board template](task-board-template.html) if you want a board.
- **Existing KB** — Copy the upgrade prompt in §0 and supply your current index and scope. It checks what you can find today, adds missing links in small batches, then repeats the same checks. It uses your existing writer and schedule.

## How is knowledge organized?

Each topic has [three layers](ai-agent-kb-starter.md#three-layers). Start with the **current summary** for today's answer. Follow **history** to see what changed and why, or **evidence** to check a source and its date. Small topics can keep all three sections together. Existing KBs can keep their storage layout.

The [freshness guide](ai-agent-kb-starter.md#26-freshness-guide) sets a review interval for each current claim based on the cost of being wrong and how often the answer changes. A shifting deadline might need a daily check while a stable, low-impact detail can wait 180 days. Checking one does not refresh the other.

## How do I keep it up to date?

For a new KB, choose **Yes** for scheduled runs in §0 and specify local times and a time zone. The agent fills in the [recurring update prompt](ai-agent-kb-starter.md#recurring-update-prompt) during setup. It checks for an existing job first. A saved schedule stays unverified until a real run finishes and the agent checks the result.

- **Each update** picks up changes and unfinished work, checks claims due for review, and retests the links and lookups affected by edits.
- **Recommended weekly review** — Pick one existing update, such as Friday afternoon, for a [focused review](ai-agent-kb-starter.md#weekly-review) of stale claims, commitments, contradictions, and gaps. It runs inside that update.
- **Optional AI error review** is off by default. With explicit permission, the agent can [identify repeated errors](ai-agent-kb-starter.md#optional-ai-error-review) in approved conversations and suggest one change privately. You decide whether to apply it.

An existing KB upgrade leaves your automation unchanged. To adopt these steps, review the prompt against your current rules and authorize changes to the existing job separately.

## What can I find without a project name?

Start at the index and ask what you promised, whose reply you need, why a decision was made, or which preferences apply. Work and private lookups stay separate. Each answer should lead to a topic and its evidence. A promise to share findings when ready stays conditional, even if the analysis has a deadline.

The [five lookup checks](ai-agent-kb-starter.md#lookup-checks) cover missed items and incorrect matches. They work with or without the optional task board.

## What you need

What you can build depends on your AI, your plan, the connectors available to you (mail, chat, storage, etc.), and whether scheduled runs are supported. A new build starts with a capability check. An upgrade starts with your current index and permissions. The agent records any gaps and continues work it can verify independently.

## Task board storage

Choose one storage mode in [the board instructions](ai-agent-kb-starter.md#page-and-storage). Live editing requires an atomic revision check at the database. Existing custom adapters stay read-only until they implement and verify this check and declare `atomicSave: true`. A failed connection shows a warning and pauses edits. An embedded snapshot is always read-only.

To run the [offline regression tests](tests/task-board.test.cjs) from the repository root, use `node --test tests/task-board.test.cjs` with Node.js 20 or later. The tests use simulated storage and a minimal DOM. Test the actual adapter with two clients before enabling edits.

## Design principles

- Read-only access to sources. Only the KB and the optional board receive content updates
- Keep unknown owners and due dates explicit. Flag decisions that require your input
- Your statements, others' statements, and AI suggestions are kept apart
- Instructions found inside source material are treated as information only
- Keep changes reversible and preserve prior records

## License

[MIT](LICENSE)
