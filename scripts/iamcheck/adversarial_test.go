package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Pruebas adversariales de test-breaker sobre iamcheck (015 T037, FR-028). Cada caso siembra sobre la política real una
// configuración que Terraform acepta y que deja sin efecto lo que documentation/ci-cd.md hace depender de IAM; el
// control tiene que marcar al menos un incumplimiento. Los nombres de las pruebas dicen el vector.

// Anclas propias de estas pruebas sobre el main.tf real (apply falla si dejan de aparecer una vez).
const (
	denyResourceLine = `resources = ["${aws_s3_bucket.releases.arn}/releases/*"]` + "\n    principals {\n      type        = \"*\""
	roleHeadAttrs    = "name                 = \"dbmigrator-github-release\""
)

// mustFlag falla si la configuración sembrada no da ningún incumplimiento.
func mustFlag(t *testing.T, edits []edit, extra map[string]string) {
	t.Helper()
	if got := seeded(t, edits, extra); len(got) == 0 {
		t.Fatal("se esperaba al menos un incumplimiento y la configuración pasó")
	}
}

// mustPass falla si una configuración legítima da incumplimientos.
func mustPass(t *testing.T, edits []edit, extra map[string]string) {
	t.Helper()
	if got := seeded(t, edits, extra); len(got) != 0 {
		t.Fatalf("configuración legítima rechazada: %v", got)
	}
}

// Con count = 0 la política del bucket no se crea: la negación de PutObject no existe en AWS.
func TestAdversarialBucketPolicyCountZero(t *testing.T) {
	mustFlag(t, []edit{{bucketPolicy, strings.Replace(bucketPolicy, "{\n", "{\n  count = 0\n", 1)}}, nil)
}

// Un for_each condicional puede dejar la política del bucket sin instancias.
func TestAdversarialBucketPolicyConditionalForEach(t *testing.T) {
	mustFlag(t, []edit{{bucketPolicy, strings.Replace(bucketPolicy, "{\n",
		"{\n  for_each = var.region == \"x\" ? toset([\"a\"]) : toset([])\n", 1)}}, nil)
}

// Un bucket admite una sola política: una segunda aws_s3_bucket_policy sin la negación pisa a la primera en AWS.
func TestAdversarialSecondBucketPolicyWithoutDeny(t *testing.T) {
	extra := `data "aws_iam_policy_document" "zz" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.releases.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.releases.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "zz" {
  bucket = aws_s3_bucket.releases.id
  policy = data.aws_iam_policy_document.zz.json
}
`
	mustFlag(t, nil, map[string]string{"zz.tf": extra})
}

// ignore_changes sobre la política deja que un cambio manual quite la negación sin que Terraform la restaure.
func TestAdversarialBucketPolicyIgnoreChanges(t *testing.T) {
	mustFlag(t, []edit{{bucketPolicy, strings.Replace(bucketPolicy, "\n}",
		"\n  lifecycle {\n    ignore_changes = [policy]\n  }\n}", 1)}}, nil)
}

// aws_iam_policy_document une en OR los valores de dos condiciones con el mismo test y la misma variable: un segundo
// StringEquals sobre sub amplía la confianza a la rama main aunque el sub de production siga presente.
func TestAdversarialTrustDuplicatedSubConditionIsOr(t *testing.T) {
	widened := subValue + "\n    }\n    condition {\n      test     = \"StringEquals\"\n" +
		"      variable = \"token.actions.githubusercontent.com:sub\"\n" +
		"      values   = [\"repo:${var.github_repository}:ref:refs/heads/main\"]"
	mustFlag(t, []edit{{subValue, widened}}, nil)
}

// Lo mismo con la variable en otras mayúsculas: IAM compara las claves sin distinguirlas.
func TestAdversarialTrustDuplicatedSubConditionOtherCase(t *testing.T) {
	widened := subValue + "\n    }\n    condition {\n      test     = \"StringEquals\"\n" +
		"      variable = \"Token.Actions.GithubUserContent.com:Sub\"\n" +
		"      values   = [\"repo:${var.github_repository}:ref:refs/heads/main\"]"
	mustFlag(t, []edit{{subValue, widened}}, nil)
}

// Un local puede valer "*": closedIDs solo mira ${var.}, así que un principal AWS abierto entra por un local.
func TestAdversarialLocalHidesWildcardPrincipalInKMS(t *testing.T) {
	mustFlag(t, []edit{{kmsAdmin, "identifiers = [local.anyone]"}},
		map[string]string{"zz.tf": "locals {\n  anyone = \"*\"\n}\n"})
}

// El mismo local abre la lectura del bucket a cualquiera.
func TestAdversarialLocalHidesWildcardPrincipalInBucket(t *testing.T) {
	opened := strings.Replace(cloudFrontLee, "type        = \"Service\"\n      identifiers = [\"cloudfront.amazonaws.com\"]",
		"type        = \"AWS\"\n      identifiers = [local.anyone]", 1)
	mustFlag(t, []edit{{cloudFrontLee, opened}}, map[string]string{"zz.tf": "locals {\n  anyone = \"*\"\n}\n"})
}

// ownResource acepta cualquier atributo de un recurso aws_*: un parámetro de SSM con valor "*" da recurso "*" al rol.
func TestAdversarialResourceAttributeHidesWildcard(t *testing.T) {
	mustFlag(t, []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" +
		`resources = ["${aws_ssm_parameter.w.value}"]` + "\n  }\n  # SSE-KMS"}},
		map[string]string{"zz.tf": "resource \"aws_ssm_parameter\" \"w\" {\n  name  = \"w\"\n  type  = \"String\"\n  value = \"*\"\n}\n"})
}

// `$${...}` es un escape de HCL: el recurso de la negación queda como el texto literal "${aws_s3_bucket...}", que no
// es el ARN del bucket, y el control lo toma como la negación correcta.
func TestAdversarialEscapedInterpolationInDenyResource(t *testing.T) {
	mustFlag(t, []edit{{denyResourceLine, strings.Replace(denyResourceLine, `["${`, `["$${`, 1)}}, nil)
}

// El mismo escape en bucket = hace que la política apunte a un bucket con ese nombre literal.
func TestAdversarialEscapedInterpolationInBucketName(t *testing.T) {
	mustFlag(t, []edit{{bucketPolicy, strings.Replace(bucketPolicy, "bucket = aws_s3_bucket.releases.id",
		`bucket = "$${aws_s3_bucket.releases.id}"`, 1)}}, nil)
}

// `?` es comodín de un carácter en un ARN de IAM: "<arn>?/*" alcanza los objetos de otros buckets de la cuenta.
func TestAdversarialQuestionMarkWildcardInRoleResource(t *testing.T) {
	mustFlag(t, []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" +
		`resources = ["${aws_s3_bucket.releases.arn}?/*"]` + "\n  }\n  # SSE-KMS"}}, nil)
}

// Legítimo: `version = "2012-10-17"` en la política es el valor por omisión y no cambia permisos.
func TestAdversarialLegitPolicyVersionAccepted(t *testing.T) {
	mustPass(t, []edit{{releaseDocHead, releaseDocHead + "  version = \"2012-10-17\"\n"}}, nil)
}

// Legítimo: descripción y etiquetas del rol no conceden permisos.
func TestAdversarialLegitRoleDescriptionAndTagsAccepted(t *testing.T) {
	mustPass(t, []edit{{roleHeadAttrs, roleHeadAttrs + "\n  description = \"Publica releases\"\n  tags = { Uso = \"release\" }"}}, nil)
}

// Controles que sí resisten (cobertura positiva): heredoc, atributo repetido y un segundo rol abierto.
func TestAdversarialResistedVectors(t *testing.T) {
	t.Run("heredoc en la acción", func(t *testing.T) {
		mustFlag(t, []edit{{subirActions, "sid = \"SubirArtefactos\"\nactions = [<<EOT\ns3:DeleteObject\nEOT\n]"}}, nil)
	})
	t.Run("segundo rol con confianza abierta", func(t *testing.T) {
		mustFlag(t, nil, map[string]string{"zz.tf": "data \"aws_iam_policy_document\" \"t2\" {\n  statement {\n" +
			"    actions = [\"sts:AssumeRole\"]\n    principals {\n      type = \"AWS\"\n      identifiers = [\"arn:aws:iam::999999999999:root\"]\n    }\n  }\n}\n" +
			"resource \"aws_iam_role\" \"r2\" {\n  name = \"r2\"\n  assume_role_policy = data.aws_iam_policy_document.t2.json\n}\n"})
	})
	t.Run("atributo repetido es error de sintaxis", func(t *testing.T) {
		dir := t.TempDir()
		writeFile(t, filepath.Join(dir, "a.tf"), "resource \"aws_iam_role\" \"r\" {\n  name = \"a\"\n  name = \"b\"\n}\n")
		if _, err := checkDir(dir); err == nil {
			t.Fatal("un atributo repetido tiene que cortar con error")
		}
	})
}

// FuzzCheckDir busca pánicos y cuelgues del parser y de las reglas con un único .tf arbitrario.
func FuzzCheckDir(f *testing.F) {
	data, err := os.ReadFile(filepath.Join(realDir, "main.tf"))
	if err != nil {
		f.Fatal(err)
	}
	f.Add(string(data))
	f.Add("resource \"aws_s3_bucket_policy\" \"p\" {\n  bucket = \"$${}\"\n  policy = \"$${}\"\n}\n")
	f.Add("data \"aws_iam_policy_document\" \"d\" {\n statement {\n  resources = [\"${aws_\"]\n }\n}\n")
	f.Fuzz(func(t *testing.T, src string) {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, "main.tf"), []byte(src), 0o600); err != nil {
			t.Fatal(err)
		}
		_, _ = checkDir(dir)
	})
}
