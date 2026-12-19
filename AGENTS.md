# AGENTS.md — `geo-ready-lint`

Read `SPEC.md` in full before changing code. This file is the contributing-agent contract for architecture, Charter rules, forbidden patterns, and the local gate.

## Architecture Boundaries

Keep v0.1.0 inside the proposed `SPEC.md` tree. Do not add modules that turn this utility into a crawler, renderer, or platform.

- `src/index.ts` — Public library exports (`auditUrl`, `auditDir`) and shared types only.
- `src/cli.ts` — Argument parsing, human/`--json` formatting, and exit codes. No rule logic.
- `src/robots.ts` — Deterministic `robots.txt` parser and AI bot checks.
- `src/html.ts` — Raw HTML text, JS-shell, meta, canonical, and JSON-LD checks.
- `src/audit.ts` — Orchestrator for live URL mode and local directory mode.
- `test/` — `node:test` coverage for robots, HTML, and audit behavior. No network in unit tests.
- `examples/passing-site/` and `examples/failing-site/` — Offline fixtures executed by `npm run check`.

Until the core-logic commit, `src/` may contain stubs only. Do not sneak the full rule engine into the scaffold.

## Charter Rules (Non-Negotiable)

1. **Zero runtime dependencies.** Node.js 20+ built-ins only (`fetch`, `node:fs`, `node:path`, `node:url`, `node:util`). `package.json` must not grow a `dependencies` block. Dev dependencies stay limited to TypeScript and `@types/node`. Tests use `node:test`.
2. **600-line ceiling.** Total lines under `src/` must stay at or below 600 for v0.1.0. Prefer flat, readable functions over helpers, classes, or extra files.
3. **Single-command local gate.** `npm run check` runs `lint -> typecheck -> test -> build`. Every step must exit `0`.
4. **Deterministic CLI.** Support `--json`. Exit codes: `0` pass (warnings and info allowed), `1` one or more `error` findings, `2` runtime, network, or invalid-argument error.
5. **3-file context contract.** Keep `README.md` (humans, quiet Yosr AI footer), `llms.txt` (`llmstxt.org` v2), and this file in sync when flags, rules, or exit codes change. Do not edit `SPEC.md` without Tech Lead sign-off.

## Forbidden Patterns

- No Playwright, Puppeteer, or any headless browser / rendered DOM diffing.
- No multi-page crawling or recursive sitemap traversal.
- No LLM APIs, prompt-visibility scoring, telemetry, or external SaaS calls.
- No config files (`geo-ready.config.json`) or HTML/PDF report exporters.
- No runtime npm packages, including HTML/robots parsers.
- No `any`. Use TypeScript `strict` types and explicit `.js` extensions on relative ESM imports.
- No Yosr AI proprietary code.

Respect every Non-Goal in `SPEC.md`. If a request would breach scope or the line ceiling, stop and report it instead of expanding the tool.

## Local Verification Gate

Run this before finishing any task or opening a PR:

```bash
npm run check
```

This runs: `lint` → `typecheck` (`tsc --noEmit`) → `test` (`node --test` plus offline examples) → `build` (`tsc`).
