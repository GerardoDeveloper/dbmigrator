#!/usr/bin/env bash
# Prueba de scripts/dev/check-claude-deny.py (015 T022, FR-031): un settings.json completo pasa y cada falla sembrada
# (regla de firma o de publicación que falta, regla sin comodín, deny que tapa el ciclo, allow que falta, JSON roto,
# lista mal formada, lista sin líneas de firma o sin control positivo, lista vacía, lista con solo controles positivos)
# hace fallar el control con un mensaje que nombra el comando. Corre en `make verify`.
# Salida: 0 si todos los casos se comportan como se espera; 1 si alguno no.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
check=$here/check-claude-deny.py
list=$here/claude-deny.required
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0

# Reglas que cubren toda la lista: el caso base (control positivo del propio control).
full_deny='"Bash(git tag:*)","Bash(git push --force:*)","Bash(git push -f:*)","Bash(git push * master*)","Bash(git push * develop*)",
"Bash(gh release:*)","Bash(gh workflow run:*)","Bash(scripts/ci/publish-aws.sh:*)","Bash(bash scripts/ci/publish-aws.sh:*)",
"Bash(./scripts/ci/publish-aws.sh:*)","Bash(scripts/ci/smoke-release.sh:*)","Bash(bash scripts/ci/smoke-release.sh:*)",
"Bash(./scripts/ci/smoke-release.sh:*)","Bash(aws:*)","Bash(terraform *apply*)","Bash(terraform *destroy*)",
"Bash(minisign:*)","Bash(signtool:*)","Bash(gpg --sign:*)","Bash(gpg --detach-sign:*)","Bash(gpg --clearsign:*)",
"Bash(cosign:*)","Bash(tauri signer:*)","Bash(npx tauri signer:*)","Bash(cargo tauri signer:*)","Read(./.env)"'
full_allow='"Bash(make verify)","Bash(make test-unit:*)","Bash(make test-e2e:*)","Bash(make dev-web:*)","Bash(make test-aws:*)",
"Bash(docker compose logs:*)","Bash(git diff:*)","Bash(git status)","Bash(git push origin gerardo)","Task(verify-runner)"'

# settings <archivo> <deny> <allow>: escribe un settings.json con esas reglas (cada una, lista JSON sin corchetes).
settings() {
  printf '{"permissions":{"allow":[%s],"deny":[%s]}}\n' "$3" "$2" > "$1"
}

# expect <nombre> <código esperado> <texto esperado en la salida o ""> <settings> [lista]: corre el control y compara.
expect() {
  local name=$1 want=$2 text=$3 file=$4 required=${5:-$list} out rc
  out=$(python3 "$check" "$file" "$required" 2>&1); rc=$?
  if [ "$rc" -ne "$want" ] || { [ -n "$text" ] && ! grep -qF -- "$text" <<< "$out"; }; then
    echo "FALLA: $name (código $rc, esperado $want; se esperaba «$text»)"; echo "    ${out//$'\n'/$'\n'    }"; fails=$((fails + 1))
  else
    echo "ok: $name"
  fi
}

# without <regla>: el deny completo sin esa regla (la regla tiene que aparecer literal en full_deny).
without() {
  # Patrón entre comillas: así `*` es literal y no un comodín de bash.
  local rules=${full_deny//"\"$1\","/}
  [ "$rules" != "$full_deny" ] || { echo "la regla $1 no está en full_deny" >&2; exit 1; }
  printf '%s' "$rules"
}

settings "$tmp/full.json" "$full_deny" "$full_allow"
expect "settings completo pasa" 0 "bloquea publicación y firma" "$tmp/full.json"

settings "$tmp/no-minisign.json" "$(without 'Bash(minisign:*)')" "$full_allow"
expect "sin la regla de minisign falla y la nombra" 1 "«minisign -S -m app.tar.gz» no está bloqueado" "$tmp/no-minisign.json"

settings "$tmp/no-tauri.json" "$(without 'Bash(tauri signer:*)')" "$full_allow"
expect "sin la regla de la clave del updater falla" 1 "«tauri signer sign app.tar.gz» no está bloqueado" "$tmp/no-tauri.json"

settings "$tmp/no-publish.json" "$(without 'Bash(bash scripts/ci/publish-aws.sh:*)')" "$full_allow"
expect "sin una forma de invocar publish-aws.sh falla" 1 "«bash scripts/ci/publish-aws.sh» no está bloqueado" "$tmp/no-publish.json"

# Una regla sin comodín cubre solo el comando exacto: `Bash(git tag)` no bloquea `git tag v1.0.0`.
settings "$tmp/exact-tag.json" "$(without 'Bash(git tag:*)'),\"Bash(git tag)\"" "$full_allow"
expect "regla exacta no cubre argumentos" 1 "«git tag v1.0.0» no está bloqueado" "$tmp/exact-tag.json"

# `Bash(gpg:*)` cubre todas las variantes de gpg (ancho, pero válido: el control pide bloquear, no la forma).
settings "$tmp/gpg-wide.json" "$(without 'Bash(gpg --sign:*)'),\"Bash(gpg:*)\"" "$full_allow"
expect "una regla más ancha también cubre" 0 "" "$tmp/gpg-wide.json"

# Con `:*` la frontera es de palabra: `Bash(aws:*)` no cubre `awsx`, pero sí `aws s3 cp …` (ya en la lista).
printf 'deny|prueba|awsx s3 ls\n' > "$tmp/awsx.required"
expect "frontera de palabra en :*" 1 "«awsx s3 ls» no está bloqueado" "$tmp/full.json" "$tmp/awsx.required"

# Control positivo: un deny que lo tapa todo bloquea también el ciclo.
settings "$tmp/deny-all.json" "$full_deny,\"Bash(*)\"" "$full_allow"
expect "deny que tapa el ciclo falla" 1 "«make verify» (ciclo) queda bloqueado por Bash(*)" "$tmp/deny-all.json"

settings "$tmp/no-allow.json" "$full_deny" '"Bash(make test-unit:*)"'
expect "ciclo fuera de allow falla" 1 "«make verify» (ciclo) no está en permissions.allow" "$tmp/no-allow.json"

printf '{"permissions": {"deny": [' > "$tmp/broken.json"
expect "JSON inválido falla" 1 "no se pudo leer" "$tmp/broken.json"
expect "settings inexistente falla" 1 "no se pudo leer" "$tmp/no-existe.json"

# La lista tiene que traer publicación, firma y control positivo: sin firma no se comprueba la clave del updater.
grep -v '^deny|firma|' "$list" > "$tmp/no-firma.required"
expect "lista sin líneas de firma falla" 1 "falta al menos una línea deny|firma|" "$tmp/full.json" "$tmp/no-firma.required"
grep -v '^allow|' "$list" > "$tmp/no-allow.required"
expect "lista sin control positivo falla" 1 "falta al menos una línea allow|" "$tmp/full.json" "$tmp/no-allow.required"

# Una lista vacía o con solo controles positivos no comprueba ninguna publicación ni firma: no puede aprobar, aunque el
# settings tampoco tenga reglas que la contradigan.
: > "$tmp/empty.required"
settings "$tmp/nothing.json" "" ""
expect "lista vacía con settings sin reglas falla" 1 "falta al menos una línea deny|publicación|" "$tmp/nothing.json" \
  "$tmp/empty.required"
printf 'allow|ciclo|make verify\n' > "$tmp/allow-only.required"
settings "$tmp/allow-only.json" "" '"Bash(make verify)"'
expect "lista con solo allow y deny vacío falla" 1 "falta al menos una línea deny|firma|" "$tmp/allow-only.json" \
  "$tmp/allow-only.required"

printf 'deny|sin-comando|\n' > "$tmp/bad.required"
expect "lista mal formada falla" 1 "formato inválido" "$tmp/full.json" "$tmp/bad.required"

if [ "$fails" -gt 0 ]; then echo "test-check-claude-deny: $fails caso(s) fallaron" >&2; exit 1; fi
echo "test-check-claude-deny: todos los casos pasaron"
