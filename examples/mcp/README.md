# ShotVerdict MCP server for coding agents

`shotverdict mcp` speaks Model Context Protocol over stdio, so an
agent calls the checks as a tool (`shotverdict_check`,
`shotverdict_doctor`, `shotverdict_suggest_fix`,
`shotverdict_security_summary`, `shotverdict_diff_baseline`) instead
of parsing terminal output.

Copy [`mcp.json`](mcp.json) to `.mcp.json` in your project (Claude
Code shape; Cursor uses the same shape in `.cursor/mcp.json`), or:

```bash
claude mcp add shotverdict -- npx shotverdict mcp
```

Pin a version for reproducible agent runs:
`npx shotverdict@2.5.0 mcp`. The server checks an already-running
app — it does not start your dev server — and reads
`./shotverdict.config.json` when present. Pair it with the agent
skill in `skills/shotverdict/SKILL.md`: run before claiming UI done,
error count must be 0, report the counts.
