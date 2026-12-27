mock_provider "aws" {
  mock_data "aws_ssm_parameter" {
    defaults = { value = "ami-0123456789abcdef0" }
  }
  mock_resource "aws_ebs_volume" {
    defaults = { id = "vol-0123456789abcdef0" }
  }
  mock_resource "aws_instance" {
    defaults = { id = "i-0123456789abcdef0" }
  }
  mock_resource "aws_subnet" {
    defaults = { id = "subnet-0123456789abcdef0" }
  }
  mock_resource "aws_vpc" {
    defaults = { id = "vpc-0123456789abcdef0" }
  }
  mock_resource "aws_security_group" {
    defaults = { id = "sg-0123456789abcdef0" }
  }
}

variables {
  account_id = "123456789012"
}

run "test_plan" {
  command = plan
  assert {
    condition     = local.name == "coldguard-test" && local.zone == "eu-north-1a"
    error_message = "Environnement ou zone inattendue."
  }
}

run "test_apply" {
  command = apply
  assert {
    condition     = output.instance_id == "i-0123456789abcdef0" && output.volume_id == "vol-0123456789abcdef0"
    error_message = "La VM et le volume doivent être provisionnés."
  }
}

run "reject_bad_account" {
  command = plan
  variables {
    account_id = "invalid"
  }
  expect_failures = [var.account_id]
}
