# Pulso Inmobiliario INE (`pulso-ine-mcp`)

> **Español** · [English](README.en.md)

[![CI](https://github.com/20Luisma/pulso-ine-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/20Luisma/pulso-ine-mcp/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/MCP-es--ine%2Fmcp-003366)](https://github.com/es-ine/mcp)

**Ficha de Zona Oficial para inmobiliarias, tasadores e inversores en España**, conectada al servidor **Model Context Protocol (MCP)** oficial del Instituto Nacional de Estadística ([`es-ine/mcp`](https://github.com/es-ine/mcp)).

**100% basado en datos públicos oficiales · Cero datos personales del usuario · Cero claves de pago.**

🌐 **Demo en vivo (conectada en tiempo real a `es-ine/mcp`):** [https://pulso.creawebes.com](https://pulso.creawebes.com)

## Qué resuelve
Permite consultar indicadores oficiales verificables del INE para los **8.192 municipios oficiales de España** (52 provincias y 19 comunidades/ciudades autónomas), con buscador instantáneo, diseño institucional claro preparado para impresión/PDF y un **Inspector MCP colapsable**:

- **Nivel Municipio:** renta neta media por persona, **mediana de la renta por unidad de consumo (escala OCDE)**, renta neta media por hogar (*ADRH — Tabla `30824`*) y población oficial (*Padrón Municipal — Tabla `29005`*), con nota metodológica explícita.
- **Nivel Provincia / CCAA:** Índice de Precios de la Vivienda (*IPV — Tabla `80270`*), compraventas de viviendas (*ETDP — Tabla `6150`*, variación interanual real) e hipotecas constituidas (*HPT — Tabla `76317`*, variación interanual real).
- **Auditoría técnica MCP:** muestra bajo demanda la secuencia obligatoria de 5 pasos de `es-ine/mcp` (`ine_select_operation` → `ine_select_multiple_tables` → `ine_select_multiple_table_groups` → `ine_select_multiple_values` → `ine_select_multiple_table_data`), su latencia real y los enlaces directos a INEbase.

## Ejecución local en 1 línea (macOS / Linux)
Requisitos: Node.js `>= 20` LTS.

```bash
npm install && npm run dev
```

Abre `http://127.0.0.1:4180` en el navegador. Por defecto arranca en modo determinista local (`INE_DATA_MODE=stub`) para pruebas sin red.

### Conexión en vivo con `es-ine/mcp`
Copia `.env.example` a `.env` y configura tu instancia local del servidor oficial del INE:

```bash
cp .env.example .env
# Edita .env con INE_DATA_MODE=mcp y la ruta de tu clon de github.com/es-ine/mcp
```

## Arquitectura

```mermaid
flowchart LR
  UI["Web UI (Ficha Oficial · 8.192 municipios · Inspector MCP)"]
  HTTP["Servidor HTTP (Node.js + TS strict)"]
  APP["Aplicación (Flujo 5 pasos INE MCP)"]
  INF["Infraestructura (Cliente es-ine/mcp · Modo Stub)"]
  INE["INEbase (ADRH 30824 · DPOP 29005 · IPV 80270 · ETDP 6150 · HPT 76317)"]

  UI --> HTTP
  HTTP --> APP
  APP --> INF
  INF --> INE
```

**Decisiones técnicas clave:**
- **Flujo MCP auditable en 5 pasos:** ejecuta de forma determinista la secuencia oficial de `es-ine/mcp` y la expone en un Inspector colapsable con latencia real y enlaces directos a INEbase.
- **Modo offline determinista (`INE_DATA_MODE=stub`):** permite correr tests unitarios, Playwright E2E y CI sin depender de red ni saturar el servidor oficial del INE.
- **Privacidad por diseño:** cero datos personales, cero cookies de rastreo y salida limpia optimizada para impresión/PDF.

## Calidad y pruebas (Arnés ITV 7/7)
```bash
npm run typecheck      # TypeScript strict (tsc --noEmit)
npm run test:coverage  # Vitest con umbral mínimo >= 75%
npm run test:e2e       # Playwright E2E + caminos negativos 400/404
npm run audit:deps     # 0 vulnerabilidades (moderate+)
```

## Documentación técnica
- [AGENTS.md](AGENTS.md) — Arquitectura Clean Architecture, Design System institucional y reglas técnicas.
- [docs/adr/ADR-001-integracion-mcp-ine.md](docs/adr/ADR-001-integracion-mcp-ine.md) — Decisión técnica de integración con `es-ine/mcp` y flujo de 5 pasos.
- [MEMORY.md](MEMORY.md) — Estado del proyecto y hoja de ruta.
