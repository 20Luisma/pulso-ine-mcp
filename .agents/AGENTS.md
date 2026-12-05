# Workspace Rules — Pulso Inmobiliario INE (`pulso-ine-mcp`)

- Leer siempre `AGENTS.md` y `MEMORY.md` en la raíz antes de tocar código.
- Cero datos personales del usuario (sin formularios de salario, sin login, sin tracking).
- **Diseño institucional oficial (modo claro):** estética sobria estilo Seguridad Social / SEPE / INE (fondo `#f4f6f9`, fichas `#ffffff`, azul marino oficial `#003366`, tipografía tabular, WCAG 2.1 AA). PROHIBIDO dark mode negro/neón con estética genérica de IA.
- Mantener separación estricta: `src/domain` sin dependencias de Node/HTTP; `public/` con HTML semántico, CSS modular externo y JS externo (sin `<style>` ni `<script>` inline con lógica).
- Toda cifra oficial mostrada en la UI debe enlazar a su operación/tabla real del INE (cero datos inventados).
- **Cláusula obligatoria de Relevo Seguro (Handoff):** al continuar trabajo previo o tras cambio de modelo, leer `MEMORY.md`, `AGENTS.md`, correr `git status`, `git log --oneline -5` y `git diff`; prohibido `git checkout <commit/tag> -- <archivo>` o `git restore` sin auditar diff y pedir permiso explícito a Martín.
