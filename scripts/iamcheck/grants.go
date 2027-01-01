package main

import (
	"fmt"
	"strings"
)

// checkTrust exige que cada Allow de la confianza del rol sea la federación OIDC de GitHub con el sub exacto del
// environment production: una sola acción, un solo principal Federated, la audiencia de STS y el sub por StringEquals.
// Las condiciones de IAM se suman con Y, así que una condición extra solo achica el acceso y se acepta.
func (c *config) checkTrust(stmts []statement) {
	for _, st := range stmts {
		if !c.checkEffect(st) {
			continue
		}
		if len(st.actions) != 1 || st.actions[0] != actionAssumeOIDC || len(st.resources) > 0 {
			c.add(st.pos, "IAM-TRUST", "la confianza solo permite sts:AssumeRoleWithWebIdentity, sin resources")
		}
		if len(st.principals) != 1 || st.principals[0].kind != "Federated" || !closedIDs(st.principals[0].identifiers) {
			c.add(st.pos, "IAM-TRUST", "la confianza lleva un único principal Federated, sin comodines")
		}
		if !hasCondition(st, "StringEquals", oidcAudience, stsAudience) {
			c.add(st.pos, "IAM-TRUST", "falta la condición StringEquals de la audiencia sts.amazonaws.com")
		}
		if !hasCondition(st, "StringEquals", oidcSubject, productionSubject) {
			c.add(st.pos, "IAM-TRUST-SUB", "falta la condición StringEquals del sub "+productionSubject)
		}
	}
}

// hasCondition dice si st tiene una condición test/variable con exactamente el valor want.
// Complejidad: O(k); k = condiciones de la declaración.
func hasCondition(st statement, test, variable, want string) bool {
	for _, cond := range st.conditions {
		if cond.test == test && cond.variable == variable && len(cond.values) == 1 && cond.values[0] == want {
			return true
		}
	}
	return false
}

// closedIDs dice si hay al menos un identificador y ninguno tiene comodines ni toma una variable de entrada, que desde
// un tfvars podría valer `*`.
func closedIDs(ids []string) bool {
	for _, id := range ids {
		if strings.Contains(id, "*") || strings.Contains(id, "${var.") {
			return false
		}
	}
	return len(ids) > 0
}

// checkGrants revisa los principales de cada Allow de una política de recurso (bucket o clave KMS): nunca abiertos
// (`*`) ni federados, y un servicio solo con una condición sobre el origen (aws:SourceArn o aws:SourceAccount), porque sin
// ella cualquier distribución de cualquier cuenta entraría como ese servicio.
func (c *config) checkGrants(stmts []statement) {
	for _, st := range stmts {
		if !c.checkEffect(st) {
			continue
		}
		if len(st.principals) == 0 {
			c.add(st.pos, "IAM-PRINCIPAL", "un Allow de una política de recurso nombra a sus principales")
		}
		for _, p := range st.principals {
			switch {
			case (p.kind != "AWS" && p.kind != "Service") || !closedIDs(p.identifiers):
				c.add(st.pos, "IAM-PRINCIPAL", fmt.Sprintf("principal %q %v abierto o no permitido", p.kind, p.identifiers))
			case p.kind == "Service" && !sourceBound(st):
				c.add(st.pos, "IAM-PRINCIPAL", "un principal de servicio exige aws:SourceArn o aws:SourceAccount")
			}
		}
	}
}

// sourceBound dice si st limita el origen con una igualdad sobre aws:SourceArn o aws:SourceAccount.
func sourceBound(st statement) bool {
	for _, cond := range st.conditions {
		if (cond.test == "StringEquals" || cond.test == "ArnEquals") && len(cond.values) > 0 &&
			(cond.variable == "aws:sourcearn" || cond.variable == "aws:sourceaccount") && closedIDs(cond.values) {
			return true
		}
	}
	return false
}

// checkBucket revisa la política del bucket name: los Allow solo dejan leer (s3:GetObject) a principales cerrados, y
// tiene que haber una negación de PutObject sobre releases/* para todos sin If-None-Match. Devuelve si la negación está.
func (c *config) checkBucket(stmts []statement, name string) bool {
	c.checkGrants(stmts)
	found := false
	for _, st := range stmts {
		if st.effect == effectDeny {
			found = found || immutability(st, name)
			continue
		}
		for _, a := range st.actions {
			if a != "s3:getobject" {
				c.add(st.pos, "IAM-ACTION", fmt.Sprintf("acción %q fuera de la lista permitida del bucket", a))
			}
		}
	}
	return found
}

// immutability dice si st es la negación de escritura única: niega s3:PutObject (o más) sobre releases/* (o todo el
// bucket) a cualquier principal, con la única condición Null de s3:if-none-match. Con otra condición la negación
// valdría solo a veces, y con otro principal dejaría afuera a alguien.
func immutability(st statement, name string) bool {
	arn := "${aws_s3_bucket." + name + ".arn}"
	return anyOf(st.actions, "s3:putobject", "s3:*", "*") &&
		anyOf(st.resources, arn+"/releases/*", arn+"/*") &&
		len(st.principals) == 1 && (st.principals[0].kind == "*" || st.principals[0].kind == "AWS") &&
		len(st.principals[0].identifiers) == 1 && st.principals[0].identifiers[0] == "*" &&
		len(st.conditions) == 1 && st.conditions[0].test == "Null" && st.conditions[0].variable == ifNoneMatchKey &&
		len(st.conditions[0].values) == 1 && st.conditions[0].values[0] == "true"
}

// anyOf dice si items contiene alguno de want. Complejidad: O(n·w); n = items, w = want (w ≤ 3, constante).
func anyOf(items []string, want ...string) bool {
	for _, it := range items {
		for _, w := range want {
			if it == w {
				return true
			}
		}
	}
	return false
}
