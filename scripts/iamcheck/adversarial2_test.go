package main

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"
)

// Segunda ronda de test-breaker sobre iamcheck (015 T037, FR-028): valores por tramos, locales y escala.

// Un ARN propio seguido de una referencia (no de un literal) queda con sufijo "" y pasa: var.x puede valer `*` y
// `arn:aws:s3:::bucket*` alcanza a cualquier bucket con ese prefijo (comodín que el rol no puede tener).
func TestAdversarial2RoleResourceArnFollowedByReference(t *testing.T) {
	mustFlag(t, roleResource("${aws_s3_bucket.releases.arn}${var.region}"), nil)
}

// El mismo hueco en la política del bucket: el recurso de un Allow deja de estar acotado a sus objetos.
func TestAdversarial2BucketAllowResourceArnFollowedByReference(t *testing.T) {
	mustFlag(t, []edit{{cloudFrontLee, strings.Replace(cloudFrontLee,
		`resources = ["${aws_s3_bucket.releases.arn}/*"]`, `resources = ["${aws_s3_bucket.releases.arn}${var.region}"]`, 1)}}, nil)
}

// Y en un principal: un rol declarado seguido de una variable ya no es ese rol.
func TestAdversarial2PrincipalRoleArnFollowedByReference(t *testing.T) {
	mustFlag(t, []edit{{kmsAdmin, `identifiers = ["${aws_iam_role.release.arn}${var.region}"]`}}, nil)
}

// depends_on sobre la política del bucket es el idioma habitual (esperar al public access block) y no concede nada.
func TestAdversarial2LegitBucketPolicyDependsOn(t *testing.T) {
	mustPass(t, []edit{{bucketPolicy, strings.Replace(bucketPolicy, "\n}",
		"\n  depends_on = [aws_s3_bucket_public_access_block.releases]\n}", 1)}}, nil)
}

// chainLocals arma locales l0..l4 donde cada nivel repite fanout veces al anterior: la entrada crece O(fanout).
func chainLocals(fanout int) string {
	var sb strings.Builder
	sb.WriteString("locals {\n  l0 = \"\"\n")
	for i := 1; i <= 4; i++ {
		sb.WriteString(fmt.Sprintf("  l%d = \"%s\"\n", i, strings.Repeat(fmt.Sprintf("${local.l%d}", i-1), fanout)))
	}
	sb.WriteString("}\n")
	return sb.String()
}

// Escala (FR-045): eval declara O(x·A), pero vuelve a leer cada local en cada referencia sin memoria, así que una
// cadena de locales cuesta fanout^profundidad. Con la entrada 10 veces más grande, las operaciones (asignaciones, sin
// reloj) no pueden crecer más de 20 veces. Un .tf malicioso de pocas líneas cuelga el control.
func TestAdversarial2LocalChainScalesLinearly(t *testing.T) {
	cost := func(fanout int) float64 {
		dir := t.TempDir()
		writeFile(t, filepath.Join(dir, "l.tf"), chainLocals(fanout))
		c, err := loadConfig(dir)
		if err != nil {
			t.Fatal(err)
		}
		expr := c.locals["l4"].Expr
		return testing.AllocsPerRun(1, func() { c.eval(expr, 0) })
	}
	small, large := cost(2), cost(20)
	if large > 20*small {
		t.Fatalf("asignaciones con N=2: %.0f; con 10·N: %.0f (%.0f veces)", small, large, large/small)
	}
}
