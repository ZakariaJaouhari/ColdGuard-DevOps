variable "name" { type = string }
variable "zone" { type = string }
variable "ami" { type = string }
variable "subnet_id" { type = string }
variable "security_group_id" { type = string }
variable "instance_profile" { type = string }

resource "aws_ebs_volume" "data" {
  availability_zone = var.zone
  type              = "gp3"
  size              = 20
  encrypted         = true
  tags              = { Name = "${var.name}-data" }
}

resource "aws_instance" "app" {
  ami                         = var.ami
  instance_type               = "c7i-flex.large"
  subnet_id                   = var.subnet_id
  associate_public_ip_address = true
  vpc_security_group_ids      = [var.security_group_id]
  iam_instance_profile        = var.instance_profile
  user_data_replace_on_change = true
  user_data = templatefile("${path.module}/init.sh.tftpl", {
    serial = replace(aws_ebs_volume.data.id, "-", "")
  })
  tags = { Name = var.name }

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  root_block_device {
    encrypted             = true
    volume_type           = "gp3"
    volume_size           = 24
    delete_on_termination = true
  }
}

resource "aws_volume_attachment" "data" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.data.id
  instance_id = aws_instance.app.id
}

output "instance_id" {
  value = aws_instance.app.id
}

output "volume_id" {
  value = aws_ebs_volume.data.id
}
