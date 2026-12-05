# AGENTS.md — Pulso Inmobiliario INE (`pulso-ine-mcp`)

> Protocolo técnico oficial del proyecto. Léelo junto con `MEMORY.md` antes de escribir o modificar código.

## 1. Propósito del Proyecto
**Pulso Inmobiliario INE (`pulso-ine-mcp`)** es una aplicación web **100% local/desplegable, sin datos personales del usuario y sin API keys de pago** pensada para **inmobiliarias, tasadores e inversores en España**.

Conecta en tiempo real como **Cliente MCP oficial** (`@modelcontextprotocol/sdk`) al servidor MCP oficial del **Instituto Nacional de Estadística de España (`github.com/es-ine/mcp`)** para generar una **Ficha de Zona Oficial** con trazabilidad directa a las tablas de INEbase:
- **Nivel Municipio:** Renta media por persona/hogar (*Atlas de Distribución de Renta de los Hogares — ADRH*) y población/tendencia demográfica (*Padrón Continuo*).
- **Nivel Provincia / Comunidad Autónoma:** Índice de Precios de Vivienda (*IPV*, obra nueva vs. segunda mano), compraventas (*ETDP*) e hipotecas constituidas.
- **Inspector MCP en vivo:** panel transparente que muestra cada llamada real al servidor MCP del INE (`tools/list`, `tools/call`, argumentos, latencia en ms y enlace directo verificable a la tabla oficial).

## 2. Stack Tecnológico
- **Backend & Cliente MCP:** Node.js (`>= 20` LTS) + TypeScript (`strict: true`, `exactOptionalPropertyTypes: true`, `noUncheckedIndexedAccess: true`) + `@modelcontextprotocol/sdk` (Cliente MCP conectado a `es-ine/mcp`).
- **Frontend:** HTML5 semántico (`public/`), CSS modular externo con Design Tokens (**estética institucional oficial española** estilo Sede Electrónica / Seguridad Social / INE, modo claro sobrio, WCAG 2.1 AA, sin `<style>` ni `<script>` inline con lógica), JS ES Modules externo (`public/js/`).
- **Calidad y Testing (Arnés ITV 7/7 desde el día 1):** `tsc --noEmit`, Vitest (`--coverage >= 75%` con cliente MCP fake/aislado sin red), Playwright E2E, `npm audit` (0 CVEs), GitHub Actions CI (`.github/workflows/ci.yml`) y hook `.githooks/pre-push`.

## 3. Arquitectura (Clean Architecture Ligera)
- `src/domain/`: tipos puros (`Territorio`, `FichaZonaInmobiliaria`, `McpTraceEvent`, `IneDataClient`), cálculos de variación porcentual y formateo. Sin dependencias de Node/HTTP.
- `src/application/`: casos de uso (`GetMunicipioDossier`, `ListTerritorios`, `CompareZonas`).
- `src/infrastructure/`: `IneMcpClient` (cliente real sobre `@modelcontextprotocol/sdk` hacia `es-ine/mcp` con timeouts, caché en memoria y traza de llamadas), adaptadores de tablas INE y logger estructurado fail-safe.
- `src/interfaces/web/`: servidor HTTP nativo (`node:http`) con cabeceras de endurecimiento (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`, CSP estricta) + endpoints JSON (`/api/health`, `/api/territorios`, `/api/dossier`).

## 4. Restricciones de Negocio y Seguridad
- **Cero datos personales del usuario:** prohibido pedir salarios, emails, login o guardar datos de usuarios. Solo selección de Comunidad Autónoma / Provincia / Municipio.
- **Cero alucinaciones:** toda cifra mostrada en la UI DEBE incluir la referencia exacta de la operación/tabla del INE y su enlace público oficial.
- **Límites de calidad:** ningún archivo >450 líneas ni >75 ramas; separación estricta HTML/CSS/JS; 0 CVEs; cero falsos verdes en CI.
- **ADRs (`docs/adr/`):** documentar toda decisión técnica relevante (conexión MCP, caché, mapeo de tablas INE).

## 5. Design System (Estética Institucional Oficial — Cero "Dark Mode IA")
- **PROHIBIDO el diseño negro genérico de IA** (nada de fondos oscuros neón, gradientes violetas/cian, glassmorphism ni tarjetas futuristas).
- **Identidad visual institucional española (estilo Seguridad Social / SEPE / Sede Electrónica / INE moderno):**
  - **Modo claro oficial de alta legibilidad:** fondo general blanco/gris papel (`#f4f6f9`), superficies de ficha blancas (`#ffffff`), bordes nítidos (`#cbd5e1` / `#d1d5db`), texto principal carbón profundo (`#111827`) y secundario (`#4b5563`).
  - **Paleta institucional:** azul marino oficial en cabecera/barra institucional (`#003366` / `#0b3d69`), azul enlace administrativo (`#005ea2`), franja/acento institucional ocre-dorado sutil (`#c89211`) o burdeos oficial (`#8b1e3f`), semántica sobria (positivo `#166534`, aviso `#92400e`, negativo `#991b1b`), contraste WCAG 2.1 AA estricto.
  - **Estructura administrativa limpia:** franja superior institucional sobria, selector territorial tipo formulario oficial con etiquetas claras, fichas de datos con tipografía tabular (`font-variant-numeric: tabular-nums`), badges de fuente INEbase verificable y bloque desplegable/lateral técnico del Inspector MCP con estética de registro/auditoría oficial.
- Vista preparada para impresión/exportación limpia (`@media print`) de la **Ficha de Zona Oficial** para clientes inmobiliarios.

## 6. Protocolo Obligatorio de Relevo Seguro entre Modelos (Handoff Sin Regresiones)
Al continuar trabajo previo o tras cambio de modelo (`<USER_SETTINGS_CHANGE>`):
1. Leer `MEMORY.md`, `AGENTS.md`, `.agents/AGENTS.md` y correr `git status`, `git log --oneline -5` y `git diff` antes de editar nada.
2. Prohibido `git checkout <commit/tag> -- <archivo>` o `git restore` sin auditar diff línea por línea y pedir permiso explícito a Martín.
3. Verificar integridad de assets/builds antes y después de compilar; cero cambios visuales sin diagnosticar causa raíz.
