package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// openStatement es una declaración Allow con un principal abierto, que se siembra en una política de recurso.
const openStatement = `  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.releases.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
  }
`

// serviceWithoutSource es un Allow a CloudFront sin limitar de qué distribución viene.
const serviceWithoutSource = `  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.releases.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
  }
`

// between devuelve el texto de main.tf desde from (incluido) hasta to (excluido), para borrar un bloque entero.
// Parámetros: from y to son textos que aparecen en el main.tf real, con to después de from. Retorno: el tramo, para
// quitarlo de la copia. Errores: falla la prueba si no encuentra los textos en ese orden. Efectos: lee main.tf de realDir.
func between(t *testing.T, from, to string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(realDir, "main.tf"))
	if err != nil {
		t.Fatal(err)
	}
	text := string(data)
	start, end := strings.Index(text, from), strings.Index(text, to)
	if start < 0 || end < start {
		t.Fatalf("no se encontró el bloque entre %q y %q", from, to)
	}
	return text[start:end]
}

// Controles de la confianza: solo el environment production de este repositorio asume el rol.
func TestTrustSeededFailures(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
		want  string
	}{
		{"sub con StringLike", []edit{{subCondition, strings.Replace(subCondition, "StringEquals", "StringLike", 1)}}, "IAM-TRUST-SUB"},
		{"sub de cualquier ref", []edit{{subValue, `values = ["repo:${var.github_repository}:*"]`}}, "IAM-TRUST-SUB"},
		{"sub de una rama", []edit{{subValue, `values = ["repo:${var.github_repository}:ref:refs/heads/gerardo"]`}}, "IAM-TRUST-SUB"},
		{"sub con un segundo valor", []edit{{subValue, `values = ["repo:${var.github_repository}:environment:production", "repo:otro/repo:environment:production"]`}}, "IAM-TRUST-SUB"},
		{"segunda declaración abierta", []edit{{trustDocHead, trustDocHead + `statement {` + "\n" + `actions = ["sts:AssumeRole"]` + "\n" + `principals {` + "\n" + `type = "AWS"` + "\n" + `identifiers = ["*"]` + "\n}\n}\n"}}, "IAM-TRUST"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := codes(seeded(t, tc.edits, nil)); !got[tc.want] {
				t.Fatalf("se esperaba %s y se obtuvo %v", tc.want, got)
			}
		})
	}
}

// Controles de la política del bucket y de la clave: negación de escritura única y principales cerrados.
func TestBucketSeededFailures(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
		want  string
	}{
		{"sin la negación", []edit{{between(t, denyStatement, soloTLS), ""}}, "IAM-IMMUTABLE"},
		{"negación sobre otra carpeta", []edit{{denyResource, strings.Replace(denyResource, "/releases/*", "/updater/*", 1)}}, "IAM-IMMUTABLE"},
		{"negación con otra condición", []edit{{nullCondition, nullCondition + "\n    condition {\n      test = \"Bool\"\n      variable = \"aws:SecureTransport\"\n      values = [\"false\"]\n    }"}}, "IAM-IMMUTABLE"},
		{"negación con el valor invertido", []edit{{nullCondition, strings.Replace(nullCondition, `["true"]`, `["false"]`, 1)}}, "IAM-IMMUTABLE"},
		{"sin política del bucket", []edit{{bucketPolicy, ""}}, "IAM-IMMUTABLE"},
		{"principal abierto en el bucket", []edit{{soloTLS, openStatement + soloTLS}}, "IAM-PRINCIPAL"},
		{"principal AWS * en el bucket", []edit{{cloudFrontLee, strings.Replace(strings.Replace(cloudFrontLee, `"Service"`, `"AWS"`, 1), `"cloudfront.amazonaws.com"`, `"*"`, 1)}}, "IAM-PRINCIPAL"},
		{"servicio sin origen", []edit{{soloTLS, serviceWithoutSource + soloTLS}}, "IAM-PRINCIPAL"},
		{"el bucket deja escribir", []edit{{cloudFrontLee, strings.Replace(cloudFrontLee, `["s3:GetObject"]`, `["s3:GetObject", "s3:DeleteObject"]`, 1)}}, "IAM-ACTION"},
		{"principal tomado de una variable", []edit{{kmsAdmin, `identifiers = ["${var.admin}"]`}}, "IAM-PRINCIPAL"},
		{"clave KMS abierta", []edit{{kmsAdmin, `identifiers = ["*"]`}}, "IAM-PRINCIPAL"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := codes(seeded(t, tc.edits, nil)); !got[tc.want] {
				t.Fatalf("se esperaba %s y se obtuvo %v", tc.want, got)
			}
		})
	}
}

// Lo que el control tiene que seguir permitiendo (L-014): cambios que solo achican el acceso.
func TestNarrowingChangesPass(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
	}{
		{"negación extra en el rol", []edit{{releaseDocHead, releaseDocHead + `statement {` + "\n" + `effect = "Deny"` + "\n" + `actions = ["s3:*"]` + "\n" + `resources = ["*"]` + "\n}\n"}}},
		{"condición extra en la confianza", []edit{{subValue, subValue + "\n    }\n    condition {\n      test = \"StringEquals\"\n      variable = \"token.actions.githubusercontent.com:repository_owner\"\n      values = [\"dbmigrator\"]"}}},
		{"acción en mayúsculas permitida", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["S3:PutObject"]`}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if findings := seeded(t, tc.edits, nil); len(findings) != 0 {
				t.Fatalf("tenía que pasar y dio: %v", findings)
			}
		})
	}
}

func TestRunExitCodes(t *testing.T) {
	var out, errOut bytes.Buffer
	if code := run([]string{realDir}, &out, &errOut); code != exitOK || !strings.Contains(out.String(), "dentro de lo permitido") {
		t.Fatalf("política real: código %d, salida %q %q", code, out.String(), errOut.String())
	}
	if code := run(nil, &out, &errOut); code != exitError {
		t.Fatalf("sin argumentos: código %d", code)
	}
	if code := run([]string{filepath.Join(t.TempDir(), "no-existe")}, &out, &errOut); code != exitError {
		t.Fatalf("directorio inexistente: código %d", code)
	}
	bad := t.TempDir()
	writeFile(t, filepath.Join(bad, "main.tf"), "resource \"x\" {")
	if code := run([]string{bad}, &out, &errOut); code != exitError {
		t.Fatalf("sintaxis inválida: código %d", code)
	}
	open := t.TempDir()
	writeFile(t, filepath.Join(open, "main.tf"), `resource "aws_iam_user" "ci" {`+"\n"+`name = "ci"`+"\n}\n")
	errOut.Reset()
	if code := run([]string{open}, &out, &errOut); code != exitFindings || !strings.Contains(errOut.String(), "main.tf:1: IAM-RESOURCE") {
		t.Fatalf("usuario IAM: código %d, salida %q", code, errOut.String())
	}
}

// Nada que mirar no es un pase (decisión de Gerardo en la reescritura de T037): un directorio vacío falla por no tener
// bucket ni rol de publicación.
func TestEmptyDir(t *testing.T) {
	findings, err := checkDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if got := codes(findings); !got["IAM-MISSING"] || len(findings) != 2 {
		t.Fatalf("directorio vacío: se esperaban dos IAM-MISSING y se obtuvo %v", findings)
	}
}

// Anclas de la política de la clave KMS en main.tf.
const (
	// kmsDocHead es el inicio del data de la política de la clave.
	kmsDocHead = "data \"aws_iam_policy_document\" \"kms\" {\n"
	// cloudFrontDescifra es la declaración de CloudFront sobre la clave, hasta sus acciones.
	cloudFrontDescifra = "sid       = \"CloudFrontDescifra\"\n    actions   = [\"kms:Decrypt\"]"
)

// keyGrantToRole arma una declaración Allow de la clave KMS al rol de publicación con las acciones dadas (ya citadas).
func keyGrantToRole(actions string) string {
	return "  statement {\n    actions   = [" + actions + "]\n    resources = [\"*\"]\n    principals {\n" +
		"      type        = \"AWS\"\n      identifiers = [aws_iam_role.release.arn]\n    }\n  }\n"
}

// cloudFrontKeyActions reemplaza las acciones de CloudFront sobre la clave por las dadas (ya citadas).
func cloudFrontKeyActions(actions string) edit {
	return edit{cloudFrontDescifra, "sid       = \"CloudFrontDescifra\"\n    actions   = [" + actions + "]"}
}

// Fallas sembradas de la clave KMS: fuera de la raíz propia, nadie administra, desactiva ni borra la clave.
func TestKeyPolicySeededFailures(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
	}{
		{"rol programa el borrado", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:ScheduleKeyDeletion"`)}}},
		{"rol desactiva la clave", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:DisableKey"`)}}},
		{"rol cambia la política", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:PutKeyPolicy"`)}}},
		{"rol con kms:*", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:*"`)}}},
		{"rol con *", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"*"`)}}},
		{"rol con un comodín de acción", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:GenerateDataKey*"`)}}},
		{"acción permitida junto a una que no", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:Decrypt", "kms:DisableKey"`)}}},
		{"servicio programa el borrado", []edit{cloudFrontKeyActions(`"kms:ScheduleKeyDeletion"`)}},
		{"servicio desactiva la clave", []edit{cloudFrontKeyActions(`"kms:DisableKey"`)}},
		{"servicio cambia la política", []edit{cloudFrontKeyActions(`"kms:PutKeyPolicy"`)}},
		{"servicio con kms:*", []edit{cloudFrontKeyActions(`"kms:*"`)}},
		// La raíz no presta su permiso: un rol en la misma declaración queda limitado igual.
		{"rol junto a la raíz con kms:*", []edit{{kmsAdmin, `identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root", aws_iam_role.release.arn]`}}},
		{"raíz y rol en dos bloques", []edit{{kmsAdmin, kmsAdmin + "\n    }\n    principals {\n      type        = \"AWS\"\n      identifiers = [aws_iam_role.release.arn]"}}},
		{"otro ARN propio con kms:*", []edit{{kmsAdmin, `identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/admin"]`}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := codes(seeded(t, tc.edits, nil)); !got["IAM-ACTION"] {
				t.Fatalf("se esperaba IAM-ACTION y se obtuvo %v", got)
			}
		})
	}
}

// Lo que la clave tiene que seguir permitiendo (L-014): la raíz administra y el rol solo cifra y descifra.
func TestKeyPolicyAllowedGrantsPass(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
	}{
		{"política real", nil},
		{"rol cifra y descifra", []edit{{kmsDocHead, kmsDocHead + keyGrantToRole(`"kms:GenerateDataKey", "kms:Decrypt"`)}}},
		{"acción en mayúsculas", []edit{cloudFrontKeyActions(`"KMS:Decrypt"`)}},
		{"negación al rol", []edit{{kmsDocHead, kmsDocHead + strings.Replace(keyGrantToRole(`"kms:*"`), "statement {", "statement {\n    effect = \"Deny\"", 1)}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if findings := seeded(t, tc.edits, nil); len(findings) != 0 {
				t.Fatalf("tenía que pasar y dio: %v", findings)
			}
		})
	}
}
