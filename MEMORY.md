# MEMORY.md — Pulso Inmobiliario INE (`pulso-ine-mcp`)

## Contexto General
- **Proyecto:** Pulso Inmobiliario INE (`pulso-ine-mcp`) — repo público: `https://github.com/20Luisma/pulso-ine-mcp`.
- **Utilidad única y concreta:** herramienta web para **inmobiliarias, tasadores e inversores en España** (0 datos personales del usuario) que conecta al **servidor MCP oficial del INE (`github.com/es-ine/mcp`)** y genera una **Ficha de Zona Oficial** por Comunidad Autónoma / Provincia / Municipio:
  - **Nivel Municipio:** renta media por persona/hogar (`353` ADRH) y población oficial (`22` DPOP).
  - **Nivel Provincia / CCAA:** Índice de Precios de Vivienda (`15` IPV), compraventas (`7` ETDP) e hipotecas (`40` HPT).
  - **Inspector MCP en vivo:** muestra la secuencia real de 5 pasos de `es-ine/mcp` (`ine_select_operation` -> `ine_select_multiple_tables` -> `ine_select_multiple_table_groups` -> `ine_select_multiple_values` -> `ine_select_multiple_table_data`), latencia y enlaces verificables a INEbase.
- **Objetivo adicional:** demostrar integración real con el nuevo MCP oficial del INE de España para publicación destacada en LinkedIn y portafolio open-source.

## Arquitectura Técnica
- **Stack implementado:** Node.js (`>= 20` LTS) + TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) + `@modelcontextprotocol/sdk` (Cliente MCP `stdio` + `streamable-http`) + servidor HTTP nativo (`node:http`) + Frontend modular con **estética institucional oficial española** (estilo Seguridad Social / SEPE / INE, modo claro sobrio, WCAG 2.1 AA, `@media print` — cero dark mode genérico de IA).
- **Calidad verificada:** **ITV 7/7 APTO** (`0` warnings, `0` errores, `87.7%` cobertura en Vitest, Playwright E2E `2/2` en verde, `npm audit` `0` CVEs, checklist de seguridad `6/6` al 100%, `.github/workflows/ci.yml` sin falsos verdes y `.githooks/pre-push` activo).
- **ADRs:** `docs/adr/ADR-001-integracion-mcp-ine.md` documentando transporte, máquina de estados `FlowState` de 5 pasos y operaciones oficiales del INE.
- **Destino futuro de despliegue:** VPS propio de Martín en **Euronodes** (en servicio/puerto/subdominio aislado sin tocar *Auditor Alfred*, solo tras validar 100% en local con instancia real de `es-ine/mcp` y con aprobación explícita).

## Estado Actual y Próximos Pasos
- **Estado actual:** Catálogo oficial completo de **8.192 municipios de España** (52 provincias, 19 CCAA) + buscador rápido + **integración 100% en vivo con `es-ine/mcp`** (pasos 1–5 completos contra tablas vigentes `30824`, `29005`, `80270`, `6150`, `76317` con variación interanual real `nult=13` en series mensuales, cuota hipotecaria orientativa 30 % e Inspector MCP colapsado por defecto). Entorno Python `es-ine/mcp` ubicado en `/Users/admin/.local/share/pulso-ine-mcp-venv` (fuera de iCloud Desktop).
- **Próximos pasos:**
  1. Mergear PR (`Closes #1`) tras CI en verde en GitHub Actions.
  2. Preparar `bin/deploy.sh` y servicio/puerto aislado para despliegue en VPS Euronodes (sin tocar *Auditor Alfred*) cuando Martín lo apruebe.

## Historial de Sesiones
- **2026-12-05 (Bootstrap documental):** Definición del producto con Martín y creación de la estructura base en `/Users/admin/Desktop/Proyectos/pulso-ine-mcp`.
- **2026-12-05 (Bootstrap técnico + ITV 7/7 APTO):** Inspección del código real de `github.com/es-ine/mcp`, redacción de `ADR-001`, implementación Clean Architecture, UI institucional clara, tests Vitest (87.7% cobertura) + Playwright E2E, `README.md`/`README.en.md`, verificación **ITV 7/7 APTO** y publicación en `20Luisma/pulso-ine-mcp`.
- **2026-12-05 (Catálogo 8.192 municipios + MCP INE en vivo):** Integración de los 8.192 municipios oficiales desde `servicios.ine.es`, buscador rápido, transporte `StdioMcpSession` JSON-RPC 2.0, pasos 1–5 en vivo con tablas vigentes (`30824`, `29005`, `80270`, `6150`, `76317`), variación interanual real (`nult=13`), cuota orientativa 30 % e Inspector MCP colapsado.
