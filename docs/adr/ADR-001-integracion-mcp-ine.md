# ADR-001: Integración del Cliente MCP con el servidor oficial del INE (`es-ine/mcp`)

- **Estado:** Aceptado
- **Fecha:** 2026-12-05
- **Contexto:** `pulso-ine-mcp` — Pulso Inmobiliario INE

## Contexto
El Instituto Nacional de Estadística de España (INE) ha publicado su servidor oficial del **Model Context Protocol** en [`github.com/es-ine/mcp`](https://github.com/es-ine/mcp) (paquete Python `ine-mcp`, licencia EUPL-1.2, Python `>= 3.11`, basado en `mcp[cli] >= 2.1.1`, `httpx` y `pydantic`).

Tras inspeccionar su código fuente (`src/ine_mcp/server.py`, `tools.py`, `models.py`, `state.py` y `Resources/Catalogue.es.md`), se confirman las siguientes características técnicas críticas:

1. **Modos de ejecución y transporte (`MCP_TRANSPORT`):**
   - `stdio` (por defecto): se lanza como subproceso local (`ine-mcp`, o `uv run --directory <ruta> ine-mcp`).
   - `streamable-http` (`MCP_TRANSPORT=http`, `MCP_HOST`, `MCP_PORT`): servidor HTTP local o en sidecar aislado (útil para despliegue futuro en VPS sin acoplar procesos).
   - Actualmente el paquete no está publicado en PyPI; se instala desde el repositorio Git (`git clone` + `uv sync` o `pip install git+https://github.com/es-ine/mcp.git`).

2. **Las 5 herramientas MCP oficiales y su máquina de estados estricta (`FlowState`):**
   El servidor impone por código un flujo secuencial obligatorio de 5 pasos por sesión MCP. Omitir un paso o enviar un filtro `tv` no consultado previamente en la sesión devuelve un error `BLOCKED`:
   1. `ine_select_operation` — Paso 1: búsqueda en el catálogo de operaciones (`params: { queries?: string[] }`).
   2. `ine_select_multiple_tables` — Paso 2: listado de tablas de una o varias operaciones en paralelo (`params: { operations: [{ operation_id, queries? }], top_n?, geo?, det? }`).
   3. `ine_select_multiple_table_groups` — Paso 3: variables/grupos disponibles en cada tabla (`params: { requests: [{ table_id, query_filter?, top_n? }] }`).
   4. `ine_select_multiple_values` — Paso 4: valores posibles de cada grupo (`params: { requests: [{ table_id, group_id, queries?, top_n? }], det? }`), devolviendo objetos con `FK_Variable` e `Id`.
   5. `ine_select_multiple_table_data` — Paso 5: extracción de observaciones aplicando filtros `tv` en formato `FK_Variable:Id` (`params: { requests: [{ table_id, tv: string[], nult?, date? }], det?, tip? }`). Cada resultado incluye un objeto `source` con la operación, tabla, URL pública en INEbase y filtros aplicados.

3. **Operaciones oficiales confirmadas en `Resources/Catalogue.es.md` (con tablas activas):**
   | ID | Código | Operación Oficial del INE | Ámbito en Ficha de Zona |
   | --- | --- | --- | --- |
   | `353` | `ADRH` | Atlas de distribución de renta de los hogares | Municipio (renta media por persona y hogar) |
   | `22` | `DPOP` | Cifras Oficiales de Población de los Municipios Españoles (Padrón) | Municipio (población y variación demográfica) |
   | `15` | `IPV` | Índice de Precios de la Vivienda (IPV) | Comunidad Autónoma / Nacional |
   | `7` | `ETDP` | Estadística de Transmisión de Derechos de la Propiedad | Provincia / CCAA (compraventas de vivienda) |
   | `40` | `HPT` | Estadística de Hipotecas | Provincia / CCAA (hipotecas constituidas) |

## Decisión
1. **Puerto de dominio desacoplado (`IneDataClient` en `src/domain/`):**
   El dominio y los casos de uso dependen únicamente de la interfaz `IneDataClient`, nunca del SDK MCP ni de red directa. Esto permite ejecutar la suite de pruebas unitarias e integración (Vitest) y los tests E2E (Playwright) al 100% aislados con un adaptador determinista (`StubIneDataClient`), sin depender de la disponibilidad de la API del INE en CI.

2. **Adaptador real sobre `@modelcontextprotocol/sdk` (`IneMcpClient` en `src/infrastructure/`):**
   - Implementa la conexión real al servidor `es-ine/mcp` mediante `StdioClientTransport` (configurable por variables `INE_MCP_COMMAND` e `INE_MCP_ARGS`, y preparado para `StreamableHTTPClientTransport` mediante `INE_MCP_URL` cuando se despliegue en VPS o cuando el INE publique su endpoint alojado).
   - Respeta estrictamente la máquina de estados de 5 pasos (`ine_select_operation` -> `ine_select_multiple_tables` -> `ine_select_multiple_table_groups` -> `ine_select_multiple_values` -> `ine_select_multiple_table_data`) dentro de la misma sesión MCP.
   - Aplica timeouts defensivos, caché TTL en memoria por territorio/operación y registra cada llamada real en una lista de `McpTraceEvent` (herramienta, argumentos, latencia en ms, estado y enlace oficial a INEbase) que alimenta el **Inspector MCP en vivo**.

3. **Cero datos inventados y trazabilidad obligatoria:**
   Todo indicador renderizado en la interfaz incluye el código de operación, el identificador de tabla y la URL verificable devuelta por el INE. Si el servidor MCP local no está instalado o falla la red, la API devuelve un estado degradado explícito (`status: "unavailable"`) con diagnóstico transparente en el Inspector MCP, sin inventar cifras.

## Consecuencias
- **Positivas:**
  - Integración 100% real y auditable con el protocolo MCP oficial del INE.
  - Tests deterministas y rápidos en CI (`0` llamadas de red en Vitest/Playwright, cobertura >= 75%).
  - Transición trivial de desarrollo local (`stdio`) a producción en VPS (`streamable-http` o subproceso aislado) sin tocar el dominio ni la interfaz.
- **Compromisos:**
  - En modo `live`, el primer arranque de un territorio ejecuta los 5 pasos secuenciales exigidos por `FlowState` (mitigado por las llamadas en paralelo por lote que admite `es-ine/mcp` y caché TTL en memoria).
  - La ejecución en modo `live` requiere tener clonado/instalado `es-ine/mcp` en local o accesible por `INE_MCP_URL`.
