# Estos valores se cargan como variables (no secretos) del environment "production" en GitHub.

output "AWS_RELEASE_ROLE_ARN" {
  value = aws_iam_role.release.arn
}

output "RELEASES_BUCKET" {
  value = aws_s3_bucket.releases.bucket
}

output "CLOUDFRONT_DISTRIBUTION_ID" {
  value = aws_cloudfront_distribution.releases.id
}

output "RELEASES_BASE_URL" {
  value = var.domain_name == "" ? "https://${aws_cloudfront_distribution.releases.domain_name}" : "https://${var.domain_name}"
}
