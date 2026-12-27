#!/usr/bin/env bash
# This command never applies a plan.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1 TF_WORKSPACE=default
export AWS_PAGER=""
account=$(aws sts get-caller-identity --query Account --output text)
[[ "$account" =~ ^[0-9]{12}$ && "$account" == "${AWS_TEST_ACCOUNT_ID:?Compte de test requis}" ]]
bucket="coldguard-tfstate-$account-eu-north-1"
aws s3api head-bucket --bucket "$bucket" --expected-bucket-owner "$account"
aws iam get-open-id-connect-provider \
  --open-id-connect-provider-arn "arn:aws:iam::$account:oidc-provider/token.actions.githubusercontent.com" \
  --query 'ClientIDList' --output text | grep -Fw sts.amazonaws.com
test "$(aws ec2 describe-instance-type-offerings --location-type availability-zone \
  --filters Name=instance-type,Values=m7i-flex.large Name=location,Values=eu-north-1a \
  --query 'length(InstanceTypeOfferings)' --output text)" = 1
ami=${K3S_AMI_ID:-$(aws ssm get-parameter --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 --query Parameter.Value --output text)}
export TF_DATA_DIR=${K3S_TF_DATA_DIR:-"/tmp/coldguard-k3s-$UID"}
umask 077
if [[ ! -d "$TF_DATA_DIR" ]]; then mkdir -m700 "$TF_DATA_DIR"; fi
[[ -O "$TF_DATA_DIR" && ! -L "$TF_DATA_DIR" ]]
terraform init -input=false -reconfigure -backend-config="bucket=$bucket"
terraform validate
terraform plan -input=false -lock-timeout=2m -var="account_id=$account" -var="ami_id=$ami" -out=k3s.tfplan
