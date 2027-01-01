package main

import (
	"fmt"
)

// productionSubject es el sub exacto: solo el environment production de este repositorio. La variable queda como
// referencia, así un `$${var.github_repository}` escapado no coincide. StringEquals no expande comodines.
var productionSubject = join(join(literal("repo:"), reference("var", "github_repository")), literal(":environment:production"))

// Condiciones exactas que exigen la confianza del rol y la negación de escritura única del bucket.
var (
	audienceCondition = condition{test: "StringEquals", variable: oidcAudience, values: []value{literal(stsAudience)}}
	subjectCondition  = condition{test: "StringEquals", variable: oidcSubject, values: []value{productionSubject}}
	nullIfNoneMatch   = condition{test: "Null", variable: ifNoneMatchKey, values: []value{literal("true")}}
)

// checkTrust exige que cada Allow de la confianza del rol sea la federación OIDC de GitHub con el sub exacto del
// environment production: una sola acción, un solo principal Federated (el proveedor declarado o su ARN en la cuenta
// propia), la audiencia de STS y el sub por StringEquals. Como las condiciones repetidas se marcan al leerlas, las demás
// se suman con Y: una condición extra solo achica el acceso y se acepta. Efectos: agrega IAM-TRUST e IAM-TRUST-SUB a
// c.findings. Una negación (Deny) no se revisa: solo quita acceso.
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) checkTrust(stmts []statement) {
	for _, st := range stmts {
		if !c.grants(st) {
			continue
		}
		if len(st.actions) != 1 || st.actions[0] != actionAssumeOIDC || len(st.resources) > 0 {
			c.add(st.pos, "IAM-TRUST", "la confianza solo permite sts:AssumeRoleWithWebIdentity, sin resources")
		}
		if len(st.principals) != 1 || st.principals[0].kind != "Federated" || !all(st.principals[0].ids, c.federatedID) {
			c.add(st.pos, "IAM-TRUST", "la confianza lleva un único principal Federated: el proveedor OIDC de GitHub propio")
		}
		if !hasCondition(st, audienceCondition) {
			c.add(st.pos, "IAM-TRUST", "falta la condición StringEquals de la audiencia sts.amazonaws.com")
		}
		if !hasCondition(st, subjectCondition) {
			c.add(st.pos, "IAM-TRUST-SUB", "falta la condición StringEquals del sub "+productionSubject.String())
		}
	}
}

// federatedID dice si v es el ARN del proveedor OIDC declarado o el del proveedor de GitHub en la cuenta propia.
// Retorno: true si v es el ARN sin sufijo de un aws_iam_openid_connect_provider declarado, o el ARN de GitHub dentro de la
// cuenta propia. Efectos: ninguno.
func (c *config) federatedID(v value) bool {
	if _, suffix, ok := c.arnOf(v, oidcTypes); ok {
		return suffix == ""
	}
	rest, ok := c.ownAccount(v)
	return ok && rest == oidcProviderPath
}

// hasCondition dice si st tiene una condición igual a want (ver exact). Parámetros: st es la declaración; want, la
// condición exigida. Retorno: true si la encuentra. Efectos: ninguno.
// Complejidad: O(k); k = condiciones de la declaración.
func hasCondition(st statement, want condition) bool {
	for _, cond := range st.conditions {
		if exact(cond, want) {
			return true
		}
	}
	return false
}

// exact dice si cond es want con un único valor igual y sin alternativas (un condicional la cumpliría solo a veces).
func exact(cond, want condition) bool {
	return cond.test == want.test && cond.variable == want.variable && len(cond.values) == 1 &&
		!cond.values[0].alt && cond.values[0].same(want.values[0])
}

// checkGrants revisa cada Allow de una política de recurso (bucket o clave KMS): principales de la lista y recursos que
// cumplen resourceOK. Efectos: agrega IAM-PRINCIPAL e IAM-WILDCARD a c.findings. Un Deny no se revisa.
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) checkGrants(stmts []statement, resourceOK func(value) bool) {
	for _, st := range stmts {
		if !c.grants(st) {
			continue
		}
		if len(st.principals) == 0 {
			c.add(st.pos, "IAM-PRINCIPAL", "un Allow de una política de recurso nombra a sus principales")
		}
		for _, p := range st.principals {
			c.checkPrincipal(st, p)
		}
		for _, r := range st.resources {
			if !resourceOK(r) {
				c.add(st.pos, "IAM-WILDCARD", fmt.Sprintf("recurso %q fuera de lo permitido en la política de recurso", r))
			}
		}
	}
}

// keyUseActions son las únicas acciones que la política de la clave KMS puede conceder a un principal que no sea la
// raíz de la cuenta propia: las que usa hoy infra/aws (CloudFront descifra; el rol cifra al subir y descifra al leer).
// Sin comodines: `kms:*` o `kms:GenerateDataKey*` abrirían acciones que nadie pidió.
var keyUseActions = set("kms:decrypt", "kms:generatedatakey")

// checkKeyPolicy revisa la política de la clave KMS: los Allow pasan por checkGrants con recurso `*` (en una política de
// clave, `*` es la propia clave) y, salvo que todos sus principales sean la raíz de la cuenta propia, solo conceden
// acciones de keyUseActions. La raíz queda con `kms:*` porque sin ella la clave no se administra (ni se borra) nunca;
// a un rol o a un servicio, en cambio, `kms:ScheduleKeyDeletion`, `kms:DisableKey` o `kms:PutKeyPolicy` le dejarían
// destruir la clave o quedarse con ella, y con la clave, con los artefactos cifrados. Parámetros: stmts son las
// declaraciones de la política. Efectos: agrega IAM-PRINCIPAL, IAM-WILDCARD e IAM-ACTION a c.findings. Un Deny no se
// revisa: solo quita acceso.
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) checkKeyPolicy(stmts []statement) {
	c.checkGrants(stmts, func(v value) bool { s, ok := v.text(); return ok && s == "*" })
	for _, st := range stmts {
		// grants ya marcó un efecto raro en checkGrants; acá solo se salta la negación, sin volver a marcarlo.
		if st.effect == effectDeny || c.rootOnly(st) {
			continue
		}
		for _, a := range st.actions {
			if !keyUseActions[a] {
				c.add(st.pos, "IAM-ACTION", fmt.Sprintf("acción %q fuera de la lista permitida de la clave KMS", a))
			}
		}
	}
}

// rootOnly dice si todos los principales de st son la raíz de la cuenta propia (`arn:aws:iam::${cuenta}:root`). Sin
// principales da false, así una declaración sin principal no hereda el permiso de la raíz.
// Complejidad: O(p + e); p = principales, e = sus identificadores.
func (c *config) rootOnly(st statement) bool {
	for _, p := range st.principals {
		if p.kind != "AWS" || !all(p.ids, c.isOwnRoot) {
			return false
		}
	}
	return len(st.principals) > 0
}

// isOwnRoot dice si v es exactamente el ARN de la raíz de la cuenta propia, sin alternativas de un condicional.
func (c *config) isOwnRoot(v value) bool {
	rest, ok := c.ownAccount(v)
	return ok && !v.alt && rest == "root"
}

// checkPrincipal acepta un principal AWS de la cuenta propia (un ARN de IAM con su account_id o un rol declarado) o un
// servicio de la lista limitado por su origen, porque sin aws:SourceArn o aws:SourceAccount cualquier distribución de
// cualquier cuenta entraría como ese servicio. Nada abierto (`*`, `?`), ni una cuenta literal ajena, ni una variable.
// Parámetros: st es la declaración y p, uno de sus principales. Efectos: agrega IAM-PRINCIPAL a c.findings si no cumple.
func (c *config) checkPrincipal(st statement, p principal) {
	switch {
	case p.kind == "AWS" && all(p.ids, c.accountPrincipal):
	case p.kind == "Service" && all(p.ids, serviceID):
		if !c.sourceBound(st) {
			c.add(st.pos, "IAM-PRINCIPAL", "un principal de servicio exige aws:SourceArn o aws:SourceAccount")
		}
	default:
		c.add(st.pos, "IAM-PRINCIPAL", fmt.Sprintf("principal %q %v abierto o no permitido", p.kind, p.ids))
	}
}

// accountPrincipal dice si v es un ARN de IAM de la cuenta propia o el ARN de un rol declarado.
func (c *config) accountPrincipal(v value) bool {
	if _, ok := c.ownAccount(v); ok {
		return true
	}
	_, suffix, ok := c.arnOf(v, rolePrincipals)
	return ok && suffix == ""
}

// serviceID dice si v es un servicio literal de allowedServices. Retorno: true si es un texto de esa lista. Efectos: ninguno.
func serviceID(v value) bool {
	s, ok := v.text()
	return ok && allowedServices[s]
}

// sourceBound dice si st limita el origen con una igualdad sobre aws:SourceArn (solo ARN de distribuciones declaradas)
// o aws:SourceAccount (solo la cuenta propia). Complejidad: O(k + e); k = condiciones, e = sus valores.
func (c *config) sourceBound(st statement) bool {
	for _, cond := range st.conditions {
		if cond.test != "StringEquals" && cond.test != "ArnEquals" {
			continue
		}
		switch {
		case cond.variable == "aws:sourcearn" && all(cond.values, c.distributionARN):
			return true
		case cond.variable == "aws:sourceaccount" && all(cond.values, c.accountValue):
			return true
		}
	}
	return false
}

// distributionARN dice si v es exactamente el ARN de una distribución declarada.
func (c *config) distributionARN(v value) bool {
	_, suffix, ok := c.arnOf(v, distributionTypes)
	return ok && suffix == ""
}

// accountValue dice si v es exactamente el account_id de la cuenta propia.
func (c *config) accountValue(v value) bool {
	return len(v.parts) == 1 && c.accountRef(v.parts[0])
}
