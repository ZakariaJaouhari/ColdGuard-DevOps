terraform {
  required_version = ">= 1.10.0, < 2.0.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
  backend "s3" {
    region       = "eu-north-1"
    key          = "coldguard/test/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}

variable "account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Identifiant AWS à 12 chiffres requis."
  }
}

locals {
  name = "coldguard-test"
  zone = "eu-north-1a"
}

provider "aws" {
  region              = "eu-north-1"
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = { Project = "ColdGuard", Environment = "test", ManagedBy = "Terraform" }
  }
}

data "aws_ssm_parameter" "al2023" {
  name            = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
  with_decryption = false
}

module "network" {
  source = "../modules/network"
  name   = local.name
  zone   = local.zone
  cidr   = "10.42.0.0/16"
}

module "compute" {
  source            = "../modules/compute"
  name              = local.name
  zone              = local.zone
  ami               = data.aws_ssm_parameter.al2023.value
  subnet_id         = module.network.subnet_id
  security_group_id = module.network.security_group_id
  instance_profile  = "coldguard-test-ssm"
}

output "instance_id" {
  value = module.compute.instance_id
}

output "volume_id" {
  value = module.compute.volume_id
}
