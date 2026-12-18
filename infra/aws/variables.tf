variable "region" {
  description = "Región de AWS del bucket (CloudFront es global)."
  type        = string
  default     = "sa-east-1"
}

variable "bucket_name" {
  description = "Nombre único global del bucket de releases."
  type        = string
}

variable "github_repository" {
  description = "Repositorio con formato dueño/nombre que puede publicar."
  type        = string
  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "Usá el formato dueño/nombre."
  }
}

variable "create_oidc_provider" {
  description = "Crear el proveedor OIDC de GitHub (false si la cuenta ya lo tiene)."
  type        = bool
  default     = true
}

variable "domain_name" {
  description = "Dominio propio (ej. releases.ejemplo.com). Vacío usa el de CloudFront."
  type        = string
  default     = ""
}

variable "acm_certificate_arn" {
  description = "Certificado ACM en us-east-1 para el dominio propio. Vacío si no hay dominio."
  type        = string
  default     = ""
}

variable "price_class" {
  description = "Clase de precio de CloudFront (PriceClass_All incluye Sudamérica)."
  type        = string
  default     = "PriceClass_All"
}

variable "waf_rate_limit" {
  description = "Pedidos máximos por IP en una ventana de 5 minutos antes de que el WAF bloquee (mínimo de AWS: 10)."
  type        = number
  default     = 300
  validation {
    condition     = var.waf_rate_limit >= 10
    error_message = "AWS exige un límite de al menos 10 pedidos cada 5 minutos."
  }
}
