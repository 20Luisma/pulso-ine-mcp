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
- **Despliegue en producción:** VPS propio de Martín en **Euronodes** (`/opt/pulso-ine-mcp`, PM2 `pulso-ine-mcp` en `127.0.0.1:4180`, Nginx + HTTPS Let's Encrypt en `https://pulso.creawebes.com`, completamente aislado de *Auditor Alfred*). Script oficial `./bin/deploy.sh` con variables en `.env` local (0 IPs ni credenciales en Git).

## Estado Actual y Próximos Pasos
- **Estado actual:** **En producción con HTTPS en vivo en [`https://pulso.creawebes.com`](https://pulso.creawebes.com)** (commit `668df09` en `main`, CI en verde). Tag estable `v-estable-2026-12-05` en GitHub. Perfil `20Luisma/20Luisma` actualizado y repo `pulso-ine-mcp` fijado con homepage y topics.
- **Difusión y reconocimiento institucional:**
  - **Solicitud enviada al INE (`es-ine/colabora`):** registrada el `2026-12-07` vía `ine.es/infoine/` (asunto *Ciencia y tecnología - TIC's*, referencia **`#239119`**) solicitando la inclusión en `https://github.com/es-ine/colabora`. Pendiente de respuesta tras el festivo del 8 de diciembre.
  - **LinkedIn:** publicación principal programada para el **jueves 10 de diciembre de 2026**.
- **Próximos pasos:**
  1. Cuando el INE responda al ticket `#239119` y confirme inclusión en `es-ine/colabora`, actualizar `README.md`, `README.en.md` y el perfil `20Luisma/20Luisma`, y publicar actualización en LinkedIn.
  2. (Opcional futuro, solo si Martín lo solicita) Abrir Issue #7 para comparador lado a lado de 2 municipios (`CompareZonas`) o exportación directa a CSV/PDF enriquecido.

## Historial de Sesiones
- **2026-12-05 (Bootstrap documental):** Definición del producto con Martín y creación de la estructura base en `/Users/admin/Desktop/Proyectos/pulso-ine-mcp`.
- **2026-12-05 (Bootstrap técnico + ITV 7/7 APTO):** Inspección del código real de `github.com/es-ine/mcp`, redacción de `ADR-001`, implementación Clean Architecture, UI institucional clara, tests Vitest (87.7% cobertura) + Playwright E2E, `README.md`/`README.en.md`, verificación **ITV 7/7 APTO** y publicación en `20Luisma/pulso-ine-mcp`.
- **2026-12-05 (Catálogo 8.192 municipios + MCP INE en vivo):** Integración de los 8.192 municipios oficiales desde `servicios.ine.es`, buscador rápido, transporte `StdioMcpSession` JSON-RPC 2.0, pasos 1–5 en vivo con tablas vigentes (`30824`, `29005`, `80270`, `6150`, `76317`), variación interanual real (`nult=13`), despliegue HTTPS en `https://pulso.creawebes.com` e Inspector MCP colapsado.
- **2026-12-06 (Rigor estadístico — PR #4):** Incorporación oficial de `Mediana de la renta por unidad de consumo` (Tabla `30824`, escala OCDE), retirada del cálculo simplificado de cuota hipotecaria sobre media del hogar y adición de nota metodológica explícita en la Ficha de Zona Oficial.
- **2026-12-06 / 2026-12-07 (Pie legal, UX Discord PR #6, despliegue y solicitud INE):** Incorporación de aviso legal de independencia del INE, atribución directa y política RGPD/cero cookies (`211b561`); banner animado de carga durante consultas MCP, navegación completa por teclado en el buscador rápido con test E2E (PR #6), sección explicativa *"¿Para qué sirve esta herramienta?"* con enfoque comercial objetivo (oculta en impresión) y aclaración explícita de alcance provincial vs. municipal (`668df09`); despliegue verificado en `https://pulso.creawebes.com`; actualización de perfil `20Luisma`; y envío de solicitud al INE para `es-ine/colabora` (referencia `#239119`).
