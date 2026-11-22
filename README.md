# AI Agent KB Starter

A starter pack for having an AI agent (Claude, Codex, etc.) build and maintain a **sourced personal knowledge base** from your work tools — email, chat, documents, meeting notes, issue trackers — with an optional task board.

The goal is not to store as much as possible, but to let you pull up background, decisions, current status, and next steps quickly, with every important statement traceable to its source.

## Files

| File | What it is |
|---|---|
| [`ai-agent-kb-starter.md`](ai-agent-kb-starter.md) | The starter pack: a setup template you fill in, instructions the AI follows (stages S0–S5, stop conditions, rules), and the KB specification |
| [`task-board-template.html`](task-board-template.html) | Optional single-file task board. Works with the Claude Artifacts database, a custom store you plug in, or as a read-only page |

## Quick start

1. Open `ai-agent-kb-starter.md` and copy the prompt template in **0. Setup**.
2. Replace each `e.g.:` value with your own details.
3. Send it to your AI with `ai-agent-kb-starter.md` attached (and `task-board-template.html` if you want a task board).
4. Wait for the final report.

## What you need

What you can build depends on your AI, your plan, the connectors available to you (mail, chat, storage, etc.), and whether scheduled runs are supported. The pack starts with a capability check and records anything it can't do instead of stopping.

## Design principles

- Read-only on sources; the AI writes only to the KB and the board
- No guessed owners or due dates; unknowns go to a "Needs your decision" list
- Your statements, others' statements, and AI suggestions are kept apart
- Instructions found inside source material are treated as information, not commands
- No deletes; changes must be undoable

## License

[MIT](LICENSE)
