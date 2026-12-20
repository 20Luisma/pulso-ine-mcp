# Pulso Inmobiliario INE (`pulso-ine-mcp`)

> [Español](README.md) · **English**

[![CI](https://github.com/20Luisma/pulso-ine-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/20Luisma/pulso-ine-mcp/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/MCP-es--ine%2Fmcp-003366)](https://github.com/es-ine/mcp)

**Official Area Dossier for real estate agencies, appraisers, and investors in Spain**, connected to the official **Model Context Protocol (MCP)** server of Spain's National Statistics Institute ([`es-ine/mcp`](https://github.com/es-ine/mcp)).

**100% official public statistics · Zero user personal data · Zero paid API keys.**

🌐 **Live Demo (connected in real time to `es-ine/mcp`):** [https://pulso.creawebes.com](https://pulso.creawebes.com)

## What it does
Generates a print-ready **Official Area Dossier** across **all 8,192 official Spanish municipalities** (52 provinces and 19 autonomous communities/cities) with instant search, direct INEbase verification links, and a collapsible **MCP Inspector**:

- **Municipality level:** average net income per person, **median income per consumption unit (OECD scale)**, average net household income (*ADRH — Table `30824`*), and official municipal population (*DPOP — Table `29005`*), with an explicit methodological note.
- **Province / Region level:** Housing Price Index (*IPV — Table `80270`*), housing sales (*ETDP — Table `6150`*, true YoY variation), and new mortgages (*HPT — Table `76317`*, true YoY variation).
- **Collapsible MCP Audit Inspector:** reveals on demand the mandatory 5-step `es-ine/mcp` workflow (`ine_select_operation` → `ine_select_multiple_tables` → `ine_select_multiple_table_groups` → `ine_select_multiple_values` → `ine_select_multiple_table_data`), real latency in ms, and direct INEbase table links.

## One-line local run (macOS / Linux)
Requirements: Node.js `>= 20` LTS.

```bash
npm install && npm run dev
```

Open `http://127.0.0.1:4180` in your browser. By default it runs in deterministic offline mode (`INE_DATA_MODE=stub`).

### Live connection to `es-ine/mcp`
Copy `.env.example` to `.env` and point `INE_DATA_MODE=mcp` to your local clone of `github.com/es-ine/mcp` (supports both `stdio` and `streamable-http` transports).

## Architecture

```mermaid
flowchart LR
  UI["Web UI (Official Dossier · 8,192 municipalities · MCP Inspector)"]
  HTTP["HTTP Server (Node.js + strict TS)"]
  APP["Application (5-step INE MCP Workflow)"]
  INF["Infrastructure (es-ine/mcp Client · Stub Mode)"]
  INE["INEbase (ADRH 30824 · DPOP 29005 · IPV 80270 · ETDP 6150 · HPT 76317)"]

  UI --> HTTP
  HTTP --> APP
  APP --> INF
  INF --> INE
```

**Key engineering decisions:**
- **Auditable 5-step MCP workflow:** deterministically executes the official `es-ine/mcp` sequence and exposes each call, real latency, and direct INEbase table links in a collapsible inspector.
- **Deterministic offline mode (`INE_DATA_MODE=stub`):** keeps unit tests, Playwright E2E, and CI fast and reliable without network calls or hitting upstream rate limits.
- **Privacy by design:** zero personal data, zero tracking cookies, and clean print-ready CSS for PDF dossiers.

## Quality & Testing (7-Station Gate)
```bash
npm run typecheck      # TypeScript strict (tsc --noEmit)
npm run test:coverage  # Vitest with >= 75% coverage threshold
npm run test:e2e       # Playwright E2E + 400/404 negative paths
npm run audit:deps     # 0 vulnerabilities (moderate+)
```

## Documentation
- [AGENTS.md](AGENTS.md) — Clean Architecture, institutional Design System, and engineering rules.
- [docs/adr/ADR-001-integracion-mcp-ine.md](docs/adr/ADR-001-integracion-mcp-ine.md) — Architecture decision record for `es-ine/mcp` integration.
