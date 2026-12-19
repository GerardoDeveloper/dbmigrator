# Quickstart: validación de Plugins y mapeo de tipos

1. **Contract tests**: `npm run test:contract` (o `-- --plugin=<motor>`) contra un plugin falso y SQLite/PostgreSQL → todo en verde.
2. **Aislamiento**: introducir `if (engine === 'postgres')` en `src/backend/application` → `npm run check:forbidden` falla.
3. **Mapeo**: migrar una tabla con todos los tipos canónicos entre dos motores con Docker; revisar fidelidad y advertencias.
4. **Pérdida**: forzar una conversión `LOSSY` → el plan exige reconocimiento y el reporte la lista.
5. **Guía**: crear un plugin de ejemplo siguiendo `PLUGIN_GUIDE.md` y comprobar que no toca el núcleo.
