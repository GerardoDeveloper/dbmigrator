package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// realDir es la configuración que revisa make verify. Las fallas se siembran sobre una copia de ella, no sobre un
// ejemplo aparte, para que cada prueba negativa siga a la política real.
const realDir = "../../infra/aws"

// Anclas del main.tf real. Si alguna deja de aparecer exactamente una vez, la prueba falla y avisa.
const (
	// subirActions es la declaración SubirArtefactos del rol, con su PutObject.
	subirActions = "sid     = \"SubirArtefactos\"\n    actions = [\"s3:PutObject\"]"
	// leerResources es la lectura de releases/* del rol y el cierre de su declaración.
	leerResources = "actions   = [\"s3:GetObject\"]\n    resources = [\"${aws_s3_bucket.releases.arn}/*\"]\n  }\n  # SSE-KMS"
	// subCondition es la condición StringEquals del sub de la confianza.
	subCondition = "test     = \"StringEquals\"\n      variable = \"token.actions.githubusercontent.com:sub\""
	// subValue es el valor del sub: solo el environment production.
	subValue = "values   = [\"repo:${var.github_repository}:environment:production\"]"
	// denyStatement es el inicio de la negación ReleasesSinSobrescritura.
	denyStatement = "  statement {\n    sid       = \"ReleasesSinSobrescritura\""
	// soloTLS es el inicio de la declaración SoloTLS del bucket.
	soloTLS = "  statement {\n    sid     = \"SoloTLS\""
	// nullCondition es la condición Null de If-None-Match, con el cierre de su bloque.
	nullCondition = "test     = \"Null\"\n      variable = \"s3:if-none-match\"\n      values   = [\"true\"]\n    }"
	// denyResource es el recurso y el principal de la negación sobre releases/*.
	denyResource = "resources = [\"${aws_s3_bucket.releases.arn}/releases/*\"]\n    principals {\n      type        = \"*\""
	// cloudFrontLee es la lectura de CloudFront sobre el bucket, hasta su principal.
	cloudFrontLee = "sid       = \"CloudFrontLee\"\n    actions   = [\"s3:GetObject\"]\n    resources = [\"${aws_s3_bucket.releases.arn}/*\"]\n    principals {\n      type        = \"Service\"\n      identifiers = [\"cloudfront.amazonaws.com\"]"
	// kmsAdmin es el principal raíz de la cuenta propia en la política de la clave KMS.
	kmsAdmin = "identifiers = [\"arn:aws:iam::${data.aws_caller_identity.current.account_id}:root\"]"
	// bucketPolicy es el recurso aws_s3_bucket_policy del bucket.
	bucketPolicy = "resource \"aws_s3_bucket_policy\" \"releases\" {\n  bucket = aws_s3_bucket.releases.id\n  policy = data.aws_iam_policy_document.bucket.json\n}"
	// roleMaxSession es la duración máxima de la sesión del rol.
	roleMaxSession = "max_session_duration = 3600"
	// rolePolicyRef es la referencia a la política de documento del rol.
	rolePolicyRef = "policy = data.aws_iam_policy_document.release.json"
	// releaseDocHead es el inicio del data de la política del rol.
	releaseDocHead = "data \"aws_iam_policy_document\" \"release\" {\n"
	// trustDocHead es el inicio del data de la política de confianza.
	trustDocHead = "data \"aws_iam_policy_document\" \"trust\" {\n"
)

// edit es un cambio de texto sobre main.tf: old tiene que aparecer exactamente una vez.
type edit struct{ old, new string }

// seeded arma una copia de la configuración real con los cambios y los archivos extra, y devuelve sus incumplimientos.
// Parámetros: edits cambian main.tf; extra agrega o reemplaza archivos. Retorno: los incumplimientos de checkDir.
// Efectos: copia la configuración en un directorio temporal de la prueba. Errores: falla la prueba si no puede leer la
// configuración real o si un cambio no tiene su ancla.
func seeded(t *testing.T, edits []edit, extra map[string]string) []finding {
	t.Helper()
	dir := t.TempDir()
	entries, err := os.ReadDir(realDir)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if !strings.HasSuffix(e.Name(), ".tf") {
			continue
		}
		data, err := os.ReadFile(filepath.Join(realDir, e.Name()))
		if err != nil {
			t.Fatal(err)
		}
		text := string(data)
		if e.Name() == "main.tf" {
			text = apply(t, text, edits)
		}
		writeFile(t, filepath.Join(dir, e.Name()), text)
	}
	for name, text := range extra {
		writeFile(t, filepath.Join(dir, name), text)
	}
	findings, err := checkDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	return findings
}

// apply aplica los cambios en orden y falla si un ancla no aparece exactamente una vez.
// Retorno: el texto con todos los cambios. Efectos: ninguno fuera de la prueba.
func apply(t *testing.T, text string, edits []edit) string {
	t.Helper()
	for _, e := range edits {
		if n := strings.Count(text, e.old); n != 1 {
			t.Fatalf("el ancla aparece %d veces en main.tf (¿cambió la política real?): %q", n, e.old)
		}
		text = strings.Replace(text, e.old, e.new, 1)
	}
	return text
}

// writeFile escribe text en path con permisos 0600. Errores: falla la prueba si no puede escribir. Efectos: crea o
// reemplaza el archivo.
func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
}

// codes junta los códigos de los incumplimientos en un conjunto. Así una prueba pregunta si aparece un código, no en
// qué orden. Retorno: el conjunto. Efectos: ninguno.
func codes(findings []finding) map[string]bool {
	out := map[string]bool{}
	for _, f := range findings {
		out[f.code] = true
	}
	return out
}

func TestRealPolicyPasses(t *testing.T) {
	findings, err := checkDir(realDir)
	if err != nil {
		t.Fatal(err)
	}
	if len(findings) != 0 {
		t.Fatalf("la política real tiene que pasar y dio: %v", findings)
	}
}

// Controles del rol de publicación: no borra, sin comodines en acciones ni recursos, sin vías laterales.
func TestRoleSeededFailures(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
		extra map[string]string
		want  string
	}{
		{"s3:DeleteObject en el rol", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["s3:PutObject", "s3:DeleteObject"]`}}, nil, "IAM-ACTION"},
		{"s3:* en el rol", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["s3:*"]`}}, nil, "IAM-ACTION"},
		{"comodín * solo", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["*"]`}}, nil, "IAM-ACTION"},
		{"borrado en mayúsculas", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["S3:DELETEOBJECT"]`}}, nil, "IAM-ACTION"},
		{"comodín de borrado", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["s3:Delete*"]`}}, nil, "IAM-ACTION"},
		{"comodín de escritura", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["s3:Put*"]`}}, nil, "IAM-ACTION"},
		{"recurso *", []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" + `resources = ["*"]` + "\n}\n# SSE-KMS"}}, nil, "IAM-WILDCARD"},
		{"recurso de todos los buckets", []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" + `resources = ["arn:aws:s3:::*"]` + "\n}\n# SSE-KMS"}}, nil, "IAM-WILDCARD"},
		{"comodín pegado al ARN", []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" + `resources = ["${aws_s3_bucket.releases.arn}*"]` + "\n}\n# SSE-KMS"}}, nil, "IAM-WILDCARD"},
		{"recurso con una variable", []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" + `resources = ["${aws_s3_bucket.releases.arn}/${var.prefix}"]` + "\n}\n# SSE-KMS"}}, nil, "IAM-WILDCARD"},
		{"acción con una variable", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = ["s3:${var.action}"]`}}, nil, "IAM-ACTION"},
		{"acciones calculadas", []edit{{subirActions, `sid = "SubirArtefactos"` + "\n" + `actions = concat(["s3:PutObject"], var.extra)`}}, nil, "IAM-UNANALYZABLE"},
		{"not_actions", []edit{{subirActions, subirActions + "\n" + `not_actions = ["s3:GetObject"]`}}, nil, "IAM-UNSUPPORTED"},
		{"statement dinámico", []edit{{releaseDocHead, releaseDocHead + `dynamic "statement" {` + "\n" + `for_each = []` + "\n" + `content {}` + "\n}\n"}}, nil, "IAM-UNSUPPORTED"},
		{"política fuente", []edit{{releaseDocHead, releaseDocHead + `source_policy_documents = [var.extra]` + "\n"}}, nil, "IAM-UNSUPPORTED"},
		{"política en línea", []edit{{rolePolicyRef, `policy = jsonencode({ Statement = [] })`}}, nil, "IAM-UNANALYZABLE"},
		{"políticas gestionadas en el rol", []edit{{roleMaxSession, roleMaxSession + "\n" + `managed_policy_arns = ["arn:aws:iam::aws:policy/AdministratorAccess"]`}}, nil, "IAM-UNSUPPORTED"},
		{"adjunción de política gestionada", nil, map[string]string{"extra.tf": `resource "aws_iam_role_policy_attachment" "admin" {` + "\n" + `role = aws_iam_role.release.id` + "\n" + `policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"` + "\n}\n"}, "IAM-RESOURCE"},
		{"override de la política", nil, map[string]string{"release_override.tf": releaseDocHead + "}\n"}, "IAM-DUPLICATE"},
		{"módulo", nil, map[string]string{"extra.tf": `module "iam" {` + "\n" + `source = "./iam"` + "\n}\n"}, "IAM-BLOCK"},
		{"sintaxis JSON", nil, map[string]string{"extra.tf.json": "{}"}, "IAM-SYNTAX"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := codes(seeded(t, tc.edits, tc.extra)); !got[tc.want] {
				t.Fatalf("se esperaba %s y se obtuvo %v", tc.want, got)
			}
		})
	}
}
