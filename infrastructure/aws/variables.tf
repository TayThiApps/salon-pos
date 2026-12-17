variable "aws_region" {
  description = "AWS region. Fixed to us-east-1 for this deployment."
  type        = string
  default     = "us-east-1"

  validation {
    condition     = var.aws_region == "us-east-1"
    error_message = "This deployment is approved for us-east-1 only."
  }
}

variable "project_name" {
  description = "Name prefix and value of the Project tag. The cleanup procedure finds resources by this tag."
  type        = string
  default     = "salon-pos-aws"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,30}$", var.project_name))
    error_message = "Use 3-31 lowercase letters, digits or hyphens, starting with a letter."
  }
}

variable "instance_type" {
  description = "EC2 instance type. Must be x86_64 and Free Plan eligible. Default is the approved candidate; confirm eligibility in the account before apply."
  type        = string
  default     = "m7i-flex.large"

  validation {
    condition     = contains(["m7i-flex.large", "c7i-flex.large", "t3.small", "t3.micro"], var.instance_type)
    error_message = "Allowed (x86_64, Free Plan eligible): m7i-flex.large, c7i-flex.large, t3.small, t3.micro. A smaller type than m7i-flex.large needs the owner's approval."
  }
}

variable "root_volume_gb" {
  description = "Root EBS volume size in GiB (OS and Docker images)."
  type        = number
  default     = 20

  validation {
    condition     = var.root_volume_gb >= 16 && var.root_volume_gb <= 40
    error_message = "root_volume_gb must be between 16 and 40."
  }
}

variable "data_volume_gb" {
  description = "Persistent data EBS volume size in GiB (PostgreSQL data, secrets). Mounted at /data."
  type        = number
  default     = 20

  validation {
    condition     = var.data_volume_gb >= 20 && var.data_volume_gb <= 60
    error_message = "data_volume_gb must be between 20 and 60."
  }
}

variable "vpc_cidr" {
  description = "CIDR of the dedicated VPC."
  type        = string
  default     = "10.60.0.0/16"

  validation {
    condition     = can(cidrhost(var.vpc_cidr, 0))
    error_message = "vpc_cidr must be a valid CIDR block."
  }
}

variable "expires_on" {
  description = "Informational tag only: last day the demo must stay available. Nothing acts on it; cleanup is manual (see cleanup-procedure.md)."
  type        = string
  default     = "2027-02-01"

  validation {
    condition     = can(regex("^\\d{4}-\\d{2}-\\d{2}$", var.expires_on))
    error_message = "expires_on must look like YYYY-MM-DD."
  }
}
