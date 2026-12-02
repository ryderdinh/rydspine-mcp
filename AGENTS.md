# Working on rydspine-mcp

Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup and verification. Run `npm run typecheck` and `npm test` for code changes. For MCP changes, verify stdio startup and tool discovery. For Spine format or runtime changes, run the applicable Spine checks and record any environment limits. Keep the [Spine rigging skill](.claude/skills/spine-rigging/SKILL.md) in sync with tool changes.

## Rydlands governance

In an authorized Founder workspace, look for the private Rydlands business checkout at `../../business/` relative to this repository root, or use the location supplied privately by the Founder. Confirm read access before using it. Read `PROJECT_INSTRUCTIONS.md`, `MASTER_PLAN.md`, `GOVERNANCE.md`, `AI_WORKFLOW.md`, `HANDOFF_WORKFLOW.md` and `AI_COMPLIANCE.md` if present. Apply `WEB_STANDARDS.md` only to work on web components within its scope.

External contributors and CI can use this file and [CONTRIBUTING.md](CONTRIBUTING.md) from a standalone checkout. If an internal requirement is needed but unavailable, record that verification limit and ask the maintainer for shareable guidance. Keep private business documents, evidence, credentials and restricted assets out of public source, logs, issues and pull requests.

At a significant milestone, report the source SHA, working tree, environment, checks run, results and open blockers. Use the private Rydlands handoff workflow where access is authorized. The Founder decides business strategy, policy exceptions, acceptance and release.

## Code discovery

When codebase-memory-mcp is available, index the checkout if needed and prefer `search_graph`, `trace_path`, `get_code_snippet`, `query_graph` and `get_architecture` for code discovery. Use text and file searches for literals, configuration, documentation or gaps in the graph.
