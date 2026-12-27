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
    key          = "coldguard/k3s/terraform.tfstate"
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

variable "ami_id" {
  description = "AMI Amazon Linux 2023 x86_64 vérifiée et fixée avant le plan"
  type        = string
  validation {
    condition     = can(regex("^ami-[0-9a-f]{17}$", var.ami_id))
    error_message = "AMI AWS incorrecte."
  }
}

provider "aws" {
  region              = "eu-north-1"
  allowed_account_ids = [var.account_id]
  default_tags {
    tags = { Project = "ColdGuard", Environment = "k3s", ManagedBy = "Terraform" }
  }
}

module "network" {
  source = "../modules/network"
  name   = "coldguard-k3s"
  zone   = "eu-north-1a"
  cidr   = "10.60.0.0/16"
}

resource "aws_iam_role" "node" {
  name = "coldguard-k3s-node"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.node.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "node" {
  name = aws_iam_role.node.name
  role = aws_iam_role.node.name
}

resource "aws_instance" "node" {
  ami                         = var.ami_id
  instance_type               = "m7i-flex.large"
  subnet_id                   = module.network.subnet_id
  associate_public_ip_address = true
  vpc_security_group_ids      = [module.network.security_group_id]
  iam_instance_profile        = aws_iam_instance_profile.node.name
  user_data                   = file("${path.module}/install.sh")
  user_data_replace_on_change = true
  tags                        = { Name = "coldguard-k3s" }
  depends_on                  = [aws_iam_role_policy_attachment.ssm]
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  root_block_device {
    encrypted   = true
    volume_type = "gp3"
    volume_size = 50
  }
  lifecycle {
    prevent_destroy = true
  }
}

output "instance_id" {
  value = aws_instance.node.id
}
