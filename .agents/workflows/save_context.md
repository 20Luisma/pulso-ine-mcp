---
description: Actualiza MEMORY.md con los hitos recientes y genera un backup inmutable con timestamp en memory_backups/.
---

1. Actualizar `MEMORY.md` preservando arquitectura, decisiones activas y próximos pasos (sin secretos).
2. Ejecutar `bash .agents/scripts/guardar_memoria.sh` para crear el respaldo en `memory_backups/MEMORY_YYYY-MM-DD_HH-MM.md`.
3. Confirmar la ruta del backup creado.
