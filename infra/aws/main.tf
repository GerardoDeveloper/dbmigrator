# Infraestructura de distribución de releases de DBMigrator en AWS.
# Bucket privado (solo CloudFront lo lee, vía OAC) + CDN con HTTPS + rol de GitHub por OIDC
# con el mínimo privilegio. El estado de Terraform va en un backend remoto cifrado (ver backend.tf.example).

terraform {
  required_version = ">= 1.9"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = {
      Project   = "dbmigrator"
      ManagedBy = "terraform"
    }
  }
}

# El WAF de una distribución de CloudFront solo se puede crear en us-east-1.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  default_tags {
    tags = {
      Project   = "dbmigrator"
      ManagedBy = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}

# ---------- Bucket de artefactos ----------

resource "aws_s3_bucket" "releases" {
  bucket = var.bucket_name
}

resource "aws_s3_bucket_public_access_block" "releases" {
  bucket                  = aws_s3_bucket.releases.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "releases" {
  bucket = aws_s3_bucket.releases.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# Versionado: permite volver atrás y protege contra borrados accidentales.
resource "aws_s3_bucket_versioning" "releases" {
  bucket = aws_s3_bucket.releases.id
  versioning_configuration {
    status = "Enabled"
  }
}

# Clave propia (CMK) para cifrar los artefactos: rotación anual, política explícita y uso auditable
# en CloudTrail. Solo la usan la cuenta (administración), el rol de publicación y esta distribución.
resource "aws_kms_key" "releases" {
  description             = "Cifrado de los artefactos de release de DBMigrator"
  enable_key_rotation     = true
  deletion_window_in_days = 30
}

resource "aws_kms_alias" "releases" {
  name          = "alias/${var.bucket_name}"
  target_key_id = aws_kms_key.releases.key_id
}

data "aws_iam_policy_document" "kms" {
  statement {
    sid       = "AdministraLaCuenta"
    actions   = ["kms:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
    }
  }
  # CloudFront descifra solo para esta distribución (OAC con SSE-KMS).
  statement {
    sid       = "CloudFrontDescifra"
    actions   = ["kms:Decrypt"]
    resources = ["*"]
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

resource "aws_kms_key_policy" "releases" {
  key_id = aws_kms_key.releases.id
  policy = data.aws_iam_policy_document.kms.json
}

resource "aws_s3_bucket_server_side_encryption_configuration" "releases" {
  bucket = aws_s3_bucket.releases.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.releases.arn
    }
    # Bucket key: reduce las llamadas a KMS (y su costo) sin perder el cifrado por objeto.
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "releases" {
  bucket = aws_s3_bucket.releases.id
  rule {
    id     = "limpiar-versiones-viejas"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 365
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

# Solo CloudFront (esta distribución) lee; todo lo que no sea TLS se rechaza; releases/ es de escritura única.
data "aws_iam_policy_document" "bucket" {
  statement {
    sid       = "CloudFrontLee"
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
  # Inmutabilidad de releases/: toda escritura tiene que ser condicional (If-None-Match: *), así S3 rechaza pisar una clave
  # existente (412) aunque el que escribe tenga s3:PutObject. Vale para cualquier principal, también el rol de publicación;
  # scripts/ci/publish-aws.sh sube con --if-none-match '*'. Se eligió esto y no Object Lock porque Object Lock solo se
  # activa en buckets nuevos y obligaría a recrear este; el versionado de arriba conserva igual cualquier versión previa.
  statement {
    sid       = "ReleasesSinSobrescritura"
    effect    = "Deny"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.releases.arn}/releases/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Null"
      variable = "s3:if-none-match"
      values   = ["true"]
    }
  }
  statement {
    sid     = "SoloTLS"
    effect  = "Deny"
    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.releases.arn,
      "${aws_s3_bucket.releases.arn}/*",
    ]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "releases" {
  bucket = aws_s3_bucket.releases.id
  policy = data.aws_iam_policy_document.bucket.json
}

# ---------- CDN ----------

resource "aws_cloudfront_origin_access_control" "releases" {
  name                              = "${var.bucket_name}-oac"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_response_headers_policy" "security" {
  name = "dbmigrator-releases-security"
  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = 63072000
      include_subdomains         = true
      preload                    = true
      override                   = true
    }
    content_type_options {
      override = true
    }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "no-referrer"
      override        = true
    }
  }
}

# ---------- WAF ----------

# Delante de la distribución: corta IPs con mala reputación y limita los pedidos por IP, para que nadie
# agote el ancho de banda (y la factura) descargando instaladores en bucle. No usa el conjunto común de
# reglas de AWS porque bloquea pedidos sin User-Agent, y el updater no debe depender de esa cabecera.
resource "aws_wafv2_web_acl" "releases" {
  provider    = aws.us_east_1
  name        = "dbmigrator-releases"
  description = "WAF de la distribución de releases de DBMigrator"
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  rule {
    name     = "reputacion-de-ip"
    priority = 0
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesAmazonIpReputationList"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "dbmigrator-releases-reputacion"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "limite-por-ip"
    priority = 1
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = var.waf_rate_limit
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "dbmigrator-releases-limite"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "dbmigrator-releases"
    sampled_requests_enabled   = true
  }
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

resource "aws_cloudfront_distribution" "releases" {
  enabled         = true
  comment         = "Distribución de releases de DBMigrator"
  price_class     = var.price_class
  http_version    = "http2and3"
  is_ipv6_enabled = true
  aliases         = var.domain_name == "" ? [] : [var.domain_name]
  web_acl_id      = aws_wafv2_web_acl.releases.arn

  origin {
    domain_name              = aws_s3_bucket.releases.bucket_regional_domain_name
    origin_id                = "s3-releases"
    origin_access_control_id = aws_cloudfront_origin_access_control.releases.id
  }

  # Artefactos versionados: inmutables, se cachean mucho tiempo.
  default_cache_behavior {
    target_origin_id           = "s3-releases"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
    compress                   = true
  }

  # El manifiesto del updater nunca se cachea: así un rollback se ve al instante.
  ordered_cache_behavior {
    path_pattern               = "updater/*"
    target_origin_id           = "s3-releases"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = var.acm_certificate_arn == ""
    acm_certificate_arn            = var.acm_certificate_arn == "" ? null : var.acm_certificate_arn
    ssl_support_method             = var.acm_certificate_arn == "" ? null : "sni-only"
    minimum_protocol_version       = var.acm_certificate_arn == "" ? "TLSv1" : "TLSv1.2_2021"
  }
}

# ---------- Identidad de GitHub Actions por OIDC ----------

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.create_oidc_provider ? 1 : 0
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

locals {
  oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : "arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/token.actions.githubusercontent.com"
}

# Solo el environment "production" de ESTE repositorio puede asumir el rol.
data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:environment:production"]
    }
  }
}

resource "aws_iam_role" "release" {
  name                 = "dbmigrator-github-release"
  assume_role_policy   = data.aws_iam_policy_document.trust.json
  max_session_duration = 3600
}

# Mínimo privilegio: escribir y leer en el bucket e invalidar esta distribución. Nada de borrar.
data "aws_iam_policy_document" "release" {
  statement {
    sid       = "ListarBucket"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.releases.arn]
  }
  # Escribir solo donde publica: releases/ (de escritura única, ver la política del bucket) y el manifiesto del updater.
  statement {
    sid     = "SubirArtefactos"
    actions = ["s3:PutObject"]
    resources = [
      "${aws_s3_bucket.releases.arn}/releases/*",
      "${aws_s3_bucket.releases.arn}/updater/latest.json",
    ]
  }
  statement {
    sid       = "LeerArtefactos"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.releases.arn}/*"]
  }
  # SSE-KMS: subir cifra con la CMK y leer descifra con ella.
  statement {
    sid       = "UsarClaveDeCifrado"
    actions   = ["kms:GenerateDataKey", "kms:Decrypt"]
    resources = [aws_kms_key.releases.arn]
  }
  statement {
    sid       = "InvalidarCache"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [aws_cloudfront_distribution.releases.arn]
  }
}

resource "aws_iam_role_policy" "release" {
  name   = "dbmigrator-release-publish"
  role   = aws_iam_role.release.id
  policy = data.aws_iam_policy_document.release.json
}
