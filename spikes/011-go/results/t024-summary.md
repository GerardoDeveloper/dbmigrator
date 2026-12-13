### spike_wide

| Ruta | n | filas/s (mediana, min-max) | CPU cliente ms (Go + Node) | RSS pico suma MB | CPU PG ms |
|---|---|---|---|---|---|
| direct-binary | 5 | 94805 (59453-103896) | 21226 (21226 + 0) | 47 | 3217 |
| direct-text | 5 | 120977 (77797-123594) | 13430 (13430 + 0) | 24 | 5172 |
| mixed | 5 | 113148 (82250-117467) | 15990 (12401 + 3589) | 172 | 5157 |

directo(binario)/mixta: filas/s 0.84x, CPU 1.33x, RSS 0.27x -> criterio T029: NO cumple (queda en TS)

### spike_lobs

| Ruta | n | filas/s (mediana, min-max) | CPU cliente ms (Go + Node) | RSS pico suma MB | CPU PG ms |
|---|---|---|---|---|---|
| direct-binary | 5 | 3516 (2977-3920) | 5391 (5391 + 0) | 73 | 2706 |
| direct-text | 5 | 2771 (2039-2821) | 6495 (6495 + 0) | 79 | 5311 |
| mixed | 5 | 2765 (2108-3077) | 7503 (5299 + 2343) | 254 | 5153 |

directo(binario)/mixta: filas/s 1.27x, CPU 0.72x, RSS 0.29x -> criterio T029: NO cumple (queda en TS)

