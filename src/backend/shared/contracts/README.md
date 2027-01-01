# `shared/contracts/`

**Para quién**: quien agrega o cambia un canal entre la UI y `core`.
**Qué supone**: conocer Zod.

`ipc.ts` es la única fuente de los canales IPC: `canal → { request, response }`. Los tipos y el router salen de ese mapa. Por qué: con un solo lugar, dos listas no se pueden desfasar.

Canales de hoy: `app:getInfo` y `log:write`.

Para sumar uno:

1. Agregá la entrada en `IPC_CONTRACT`.
2. Sumá su handler en `main/ipc/router.ts`. El compilador lo exige.

Reglas:

- Es un cambio de contrato: va por SDD.
- Los esquemas se tienen que poder exportar a JSON Schema: sin `transform`, `bigint` ni `undefined`.
- Los enteros grandes viajan como texto (`BigIntString`). Nunca `Number()`.
- Los errores salen de una lista cerrada. No se reenvía un mensaje recibido.
- Ningún secreto vuelve a la UI.

El shell de Tauri todavía no está en esta rama, así que la UI no usa estos canales. Más en [arquitectura](../../../../documentation/arquitectura.md).
