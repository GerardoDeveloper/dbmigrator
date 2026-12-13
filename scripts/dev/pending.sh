#!/usr/bin/env bash
# Falla a propósito un target de `make` cuyo código todavía no existe: nunca simula éxito.
# Uso: pending.sh <target> <tareas que lo habilitan>
# Salida: siempre 1 con un mensaje en español que dice qué tarea lo habilita.
echo "make $1 todavía no está habilitado: lo habilita ${2:?falta la tarea}. No hay nada que correr hasta entonces; este fallo es intencional (no se simula éxito)." >&2
exit 1
