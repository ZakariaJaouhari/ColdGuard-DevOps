variable "name" { type = string }
variable "zone" { type = string }
variable "cidr" { type = string }

resource "aws_vpc" "this" {
  cidr_block           = var.cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = var.name }
}

resource "aws_subnet" "this" {
  vpc_id                  = aws_vpc.this.id
  availability_zone       = var.zone
  cidr_block              = cidrsubnet(var.cidr, 8, 1)
  map_public_ip_on_launch = false
  tags                    = { Name = "${var.name}-app" }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = var.name }
}

resource "aws_route_table" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = var.name }
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }
}

resource "aws_route_table_association" "this" {
  subnet_id      = aws_subnet.this.id
  route_table_id = aws_route_table.this.id
}

resource "aws_security_group" "app" {
  name_prefix = "${var.name}-"
  description = "Session Manager only, no inbound ports"
  vpc_id      = aws_vpc.this.id
  tags        = { Name = var.name }
}

resource "aws_vpc_security_group_egress_rule" "https" {
  security_group_id = aws_security_group.app.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
  tags              = { Name = "${var.name}-https" }
}

output "subnet_id" {
  value      = aws_subnet.this.id
  depends_on = [aws_route_table_association.this]
}

output "security_group_id" {
  value      = aws_security_group.app.id
  depends_on = [aws_vpc_security_group_egress_rule.https]
}
