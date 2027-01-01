package main

import (
	"fmt"
	"strings"

	"github.com/hashicorp/hcl/v2/hclsyntax"
)

// shape es la lista de lo permitido en un bloque: nombres de atributos y de sub-bloques de primer nivel.
type shape struct {
	attrs, blocks map[string]bool
}

// set arma un conjunto de nombres. Parámetros: names son los nombres. Retorno: un mapa con cada nombre en true.
// Efectos: ninguno.
func set(names ...string) map[string]bool {
	out := make(map[string]bool, len(names))
	for _, n := range names {
		out[n] = true
	}
	return out
}

// dependsOn es el meta-argumento que ordena la creación entre recursos; lo admiten todas las formas cerradas.
const dependsOn = "depends_on"

// resourceShapes son los tipos de recurso que infra/aws usa hoy entre los que tocan IAM, S3, KMS o CloudFront. Un tipo
// con esos prefijos que no está aquí falla hasta que alguien lo sume a mano (aws_kms_grant, aws_s3_bucket_acl, los
// access points). Los recursos con política, el bucket y la clave tienen forma cerrada: sin `count`, `for_each`,
// `provider`, `lifecycle` ni un atributo como `policy` o `acl` que conceda permisos por otra vía, pero con `depends_on`,
// que solo ordena la creación y no concede nada; nil es un tipo permitido cuyos atributos no conceden permisos y no se
// revisan.
var resourceShapes = map[string]*shape{
	"aws_iam_role":                    {attrs: set("name", "assume_role_policy", "max_session_duration", "description", "tags", dependsOn)},
	"aws_iam_role_policy":             {attrs: set("name", "role", "policy", dependsOn)},
	"aws_iam_openid_connect_provider": {attrs: set("count", "url", "client_id_list", dependsOn)},
	"aws_s3_bucket":                   {attrs: set("bucket", dependsOn)},
	"aws_s3_bucket_policy":            {attrs: set("bucket", "policy", dependsOn)},
	"aws_kms_key":                     {attrs: set("description", "enable_key_rotation", "deletion_window_in_days", dependsOn)},
	"aws_kms_key_policy":              {attrs: set("key_id", "policy", dependsOn)},

	"aws_kms_alias":                                      nil,
	"aws_s3_bucket_public_access_block":                  nil,
	"aws_s3_bucket_ownership_controls":                   nil,
	"aws_s3_bucket_versioning":                           nil,
	"aws_s3_bucket_server_side_encryption_configuration": nil,
	"aws_s3_bucket_lifecycle_configuration":              nil,
	"aws_cloudfront_origin_access_control":               nil,
	"aws_cloudfront_response_headers_policy":             nil,
	"aws_cloudfront_distribution":                        nil,
}

// dataShapes son los data con forma cerrada. aws_caller_identity no lleva nada: con `provider` daría la cuenta de otro
// proveedor, y su account_id es la cuenta propia que aceptan los principales.
var dataShapes = map[string]shape{"aws_caller_identity": {}}

// restrictedPrefixes son los prefijos de tipos que tocan IAM, S3 (también s3control), KMS o CloudFront.
var restrictedPrefixes = []string{"aws_iam_", "aws_s3", "aws_kms_", "aws_cloudfront"}

// restricted dice si el tipo de recurso kind toca IAM, S3, KMS o CloudFront.
func restricted(kind string) bool {
	for _, p := range restrictedPrefixes {
		if strings.HasPrefix(kind, p) {
			return true
		}
	}
	return false
}

// checkShape marca los atributos y sub-bloques de b que no están en s, con IAM-UNSUPPORTED. Parámetros: b es el bloque a
// revisar; s, su forma permitida. Efectos: agrega incumplimientos a c.
// Complejidad: O(a + k); atributos y bloques de b.
func (c *config) checkShape(b *hclsyntax.Block, s shape) {
	for name, attr := range b.Body.Attributes {
		if !s.attrs[name] {
			c.add(attr.SrcRange, "IAM-UNSUPPORTED", fmt.Sprintf("atributo %q no permitido en %s", name, describe(b)))
		}
	}
	for _, inner := range b.Body.Blocks {
		if !s.blocks[inner.Type] {
			c.add(inner.DefRange(), "IAM-UNSUPPORTED", fmt.Sprintf("bloque %q no permitido en %s", inner.Type, describe(b)))
		}
	}
}

// noProvisioners marca los bloques provisioner y connection de un recurso. Se usa en los tipos sin forma cerrada (nil en
// resourceShapes): sus atributos no se revisan, pero un `local-exec` podría cambiar una política con la CLI de AWS sin
// pasar por Terraform. Efectos: agrega IAM-UNSUPPORTED a c.
func (c *config) noProvisioners(b *hclsyntax.Block) {
	for _, inner := range b.Body.Blocks {
		if inner.Type == "provisioner" || inner.Type == "connection" {
			c.add(inner.DefRange(), "IAM-UNSUPPORTED", fmt.Sprintf("bloque %q no permitido en %s", inner.Type, describe(b)))
		}
	}
}

// describe nombra un bloque para un mensaje: su tipo y sus etiquetas unidas por punto, por ejemplo
// «resource aws_s3_bucket.releases». Retorno: el texto. Efectos: ninguno.
func describe(b *hclsyntax.Block) string {
	return strings.TrimSpace(b.Type + " " + strings.Join(b.Labels, "."))
}
