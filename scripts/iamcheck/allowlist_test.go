package main

import (
	"strings"
	"testing"
)

// Pruebas de la reescritura de T037 (FR-034): listas de lo permitido en tipos de recurso, atributos, referencias y
// principales, valores con tipo (literal o referencia) y «nada que mirar no es un pase». Cada caso siembra una falla
// sobre la política real y espera su código; los casos legítimos del final tienen que seguir pasando (L-014).

// Anclas propias de estas pruebas sobre el main.tf real.
const (
	// bucketResource es el recurso del bucket releases, con su nombre tomado de una variable.
	bucketResource = "resource \"aws_s3_bucket\" \"releases\" {\n  bucket = var.bucket_name\n}"
	// kmsKeyHead es el inicio del recurso de la clave KMS de releases.
	kmsKeyHead = "resource \"aws_kms_key\" \"releases\" {\n"
	// callerIdentity es el data de la cuenta propia (aws_caller_identity).
	callerIdentity = "data \"aws_caller_identity\" \"current\" {}"
	// trustPrincipal es la línea del principal federado de la confianza, tomado de un local.
	trustPrincipal = "identifiers = [local.oidc_provider_arn]"
	// rolePolicyRole es la línea que liga la política al rol de publicación.
	rolePolicyRole = "role   = aws_iam_role.release.id"
	// rolePolicyBody es el recurso aws_iam_role_policy entero del rol de publicación.
	rolePolicyBody = "resource \"aws_iam_role_policy\" \"release\" {\n  name   = \"dbmigrator-release-publish\"\n" +
		"  role   = aws_iam_role.release.id\n  policy = data.aws_iam_policy_document.release.json\n}"
	// cloudFrontSource es la declaración de CloudFront con su condición de origen (AWS:SourceArn).
	cloudFrontSource = cloudFrontLee + "\n    }\n    condition {\n      test     = \"StringEquals\"\n" +
		"      variable = \"AWS:SourceArn\"\n      values   = [aws_cloudfront_distribution.releases.arn]"
	// ownRoot es el prefijo de un ARN de IAM de la cuenta propia.
	ownRoot = "arn:aws:iam::${data.aws_caller_identity.current.account_id}"
)

// roleResource reemplaza la lista resources de la declaración LeerArtefactos del rol por r; la acción queda en
// s3:GetObject. Parámetros: r es el recurso que va en la lista. Retorno: los cambios para seeded. Efectos: ninguno.
func roleResource(r string) []edit {
	return []edit{{leerResources, `actions = ["s3:GetObject"]` + "\n" + `resources = ["` + r + `"]` + "\n  }\n  # SSE-KMS"}}
}

// extraResource arma un archivo extra con un recurso del tipo kind y un cuerpo mínimo. Parámetros: kind es el tipo de
// recurso; body, sus atributos. Retorno: el mapa de archivo extra para seeded. Efectos: ninguno.
func extraResource(kind, body string) map[string]string {
	return map[string]string{"zz.tf": "resource \"" + kind + "\" \"x\" {\n" + body + "\n}\n"}
}

func TestAllowlistSeededFailures(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
		extra map[string]string
		want  string
	}{
		{"aws_kms_grant", nil, extraResource("aws_kms_grant", `key_id = aws_kms_key.releases.id`), "IAM-RESOURCE"},
		{"aws_s3_bucket_acl", nil, extraResource("aws_s3_bucket_acl", `acl = "public-read"`), "IAM-RESOURCE"},
		{"access point", nil, extraResource("aws_s3_access_point", `bucket = aws_s3_bucket.releases.id`), "IAM-RESOURCE"},
		{"política de access point", nil, extraResource("aws_s3control_access_point_policy", `policy = "{}"`), "IAM-RESOURCE"},
		{"policy en el bucket", []edit{{bucketResource, strings.Replace(bucketResource, "\n}", "\n  policy = \"{}\"\n}", 1)}}, nil, "IAM-UNSUPPORTED"},
		{"policy en la clave", []edit{{kmsKeyHead, kmsKeyHead + "  policy = \"{}\"\n"}}, nil, "IAM-UNSUPPORTED"},
		{"provider en la política del bucket", []edit{{bucketPolicy, strings.Replace(bucketPolicy, "{\n", "{\n  provider = aws.us_east_1\n", 1)}}, nil, "IAM-UNSUPPORTED"},
		{"provider en la identidad", []edit{{callerIdentity, "data \"aws_caller_identity\" \"current\" {\n  provider = aws.us_east_1\n}"}}, nil, "IAM-UNSUPPORTED"},
		{"aprovisionador", nil, extraResource("terraform_data", "provisioner \"local-exec\" {\n command = \"true\"\n}"), "IAM-UNSUPPORTED"},
		{"recurso con tres etiquetas", nil, map[string]string{"zz.tf": "resource \"aws_iam_user\" \"a\" \"b\" {}\n"}, "IAM-BLOCK"},
		{"versión de política ajena", []edit{{releaseDocHead, releaseDocHead + "  version = \"2008-10-17\"\n"}}, nil, "IAM-UNSUPPORTED"},
		{"cuenta literal ajena en KMS", []edit{{kmsAdmin, `identifiers = ["arn:aws:iam::999999999999:root"]`}}, nil, "IAM-PRINCIPAL"},
		{"comodín ? en el principal", []edit{{kmsAdmin, `identifiers = ["` + ownRoot + `:role/?"]`}}, nil, "IAM-PRINCIPAL"},
		{"servicio fuera de la lista", []edit{{cloudFrontLee, strings.Replace(cloudFrontLee, "cloudfront.amazonaws.com", "lambda.amazonaws.com", 1)}}, nil, "IAM-PRINCIPAL"},
		{"origen literal", []edit{{cloudFrontSource, strings.Replace(cloudFrontSource, "[aws_cloudfront_distribution.releases.arn]", `["arn:aws:cloudfront::1:distribution/X"]`, 1)}}, nil, "IAM-PRINCIPAL"},
		{"lectura de otro bucket", []edit{{cloudFrontLee, strings.Replace(cloudFrontLee, `["${aws_s3_bucket.releases.arn}/*"]`, `["arn:aws:s3:::otro/*"]`, 1)}}, nil, "IAM-WILDCARD"},
		{"variable de política en el rol", roleResource("${aws_s3_bucket.releases.arn}/$${aws:username}"), nil, "IAM-WILDCARD"},
		{"recurso del rol de un local", roleResource("${local.todo}"), map[string]string{"zz.tf": "locals {\n  todo = \"*\"\n}\n"}, "IAM-WILDCARD"},
		{"federado de una variable", []edit{{trustPrincipal, "identifiers = [var.region]"}}, nil, "IAM-TRUST"},
		{"negación con recurso condicional", []edit{{denyResource, strings.Replace(denyResource, `["${aws_s3_bucket.releases.arn}/releases/*"]`,
			`[var.region == "x" ? "${aws_s3_bucket.releases.arn}/releases/*" : "${aws_s3_bucket.releases.arn}/otra/*"]`, 1)}}, nil, "IAM-IMMUTABLE"},
		{"negación con valor condicional", []edit{{nullCondition, strings.Replace(nullCondition, `["true"]`, `[var.region == "x" ? "true" : "false"]`, 1)}}, nil, "IAM-IMMUTABLE"},
		{"local en ciclo", []edit{{kmsAdmin, "identifiers = [local.a]"}}, map[string]string{"zz.tf": "locals {\n  a = local.b\n  b = local.a\n}\n"}, "IAM-UNANALYZABLE"},
		{"demasiadas alternativas", []edit{{kmsAdmin, `identifiers = ["${var.a ? "x" : "y"}${var.a ? "x" : "y"}${var.a ? "x" : "y"}${var.a ? "x" : "y"}${var.a ? "x" : "y"}"]`}}, nil, "IAM-UNANALYZABLE"},
		{"sin rol de publicación", []edit{{rolePolicyBody, ""}}, nil, "IAM-MISSING"},
		{"política de rol ligada a otro rol", []edit{{rolePolicyRole, "role = aws_iam_role.otro.id"}}, nil, "IAM-MISSING"},
		{"sin bucket", []edit{{bucketResource, ""}}, nil, "IAM-MISSING"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := codes(seeded(t, tc.edits, tc.extra)); !got[tc.want] {
				t.Fatalf("se esperaba %s y se obtuvo %v", tc.want, got)
			}
		})
	}
}

// kmsUseOnly achica la declaración de administración de la clave a descifrar, para probar otro principal en su lugar.
var kmsUseOnly = edit{`actions   = ["kms:*"]`, `actions   = ["kms:Decrypt"]`}

// Lo que las listas nuevas tienen que seguir permitiendo: principales y orígenes propios escritos de otra forma.
func TestAllowlistLegitimateVariants(t *testing.T) {
	cases := []struct {
		name  string
		edits []edit
		extra map[string]string
	}{
		// Fuera de la raíz, la clave solo concede las acciones de uso (checkKeyPolicy): el principal se prueba con ellas.
		{"rol declarado como principal de KMS", []edit{{kmsAdmin, "identifiers = [aws_iam_role.release.arn]"}, kmsUseOnly}, nil},
		{"rol de la cuenta propia por ARN", []edit{{kmsAdmin, `identifiers = ["` + ownRoot + `:role/dbmigrator-github-release"]`}, kmsUseOnly}, nil},
		{"origen por cuenta propia", []edit{{cloudFrontSource, strings.Replace(strings.Replace(cloudFrontSource, "AWS:SourceArn", "aws:SourceAccount", 1),
			"[aws_cloudfront_distribution.releases.arn]", "[data.aws_caller_identity.current.account_id]", 1)}}, nil},
		{"principal de un local literal propio", []edit{{kmsAdmin, "identifiers = [local.admin]"}},
			map[string]string{"zz.tf": "locals {\n  admin = \"" + ownRoot + ":root\"\n}\n"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if findings := seeded(t, tc.edits, tc.extra); len(findings) != 0 {
				t.Fatalf("tenía que pasar y dio: %v", findings)
			}
		})
	}
}
