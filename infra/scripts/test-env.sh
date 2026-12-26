#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../test"
action=${1:-plan}
case "$action" in
  plan|plan-destroy|apply) ;;
  destroy|recreate)
    [[ ${2:-} == coldguard-test ]] || { echo "Confirmer avec le nom coldguard-test"; exit 2; } ;;
  *) exit 2 ;;
esac
: "${AWS_TEST_ACCOUNT_ID:?Compte AWS de test requis}"
[[ "$AWS_TEST_ACCOUNT_ID" =~ ^[0-9]{12}$ ]] || exit 2
export AWS_REGION=eu-north-1 AWS_DEFAULT_REGION=eu-north-1 TF_WORKSPACE=default
export TF_VAR_account_id="$AWS_TEST_ACCOUNT_ID" TF_IN_AUTOMATION=1
account=$(aws sts get-caller-identity --query Account --output text)
[[ "$account" == "$AWS_TEST_ACCOUNT_ID" ]] || { echo "Compte AWS incorrect"; exit 1; }
bucket="coldguard-tfstate-$account-eu-north-1"
aws s3api head-bucket --bucket "$bucket" --expected-bucket-owner "$account"
terraform init -input=false -reconfigure -backend-config="bucket=$bucket"
terraform validate
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

execute_plan() {
  local mode=$1
  shift
  terraform plan -input=false -lock-timeout=5m -out="$work/change.tfplan" "$@"
  terraform show -json "$work/change.tfplan" | python3 ../scripts/check_plan.py "$mode"
  if [[ "$action" != plan && "$action" != plan-destroy ]]; then
    terraform apply -input=false -lock-timeout=5m "$work/change.tfplan"
  fi
}

if [[ "$action" == plan-destroy || "$action" == destroy || "$action" == recreate ]]; then
  execute_plan destroy -destroy
  if [[ "$action" != recreate ]]; then exit 0; fi
fi
execute_plan apply
if [[ "$action" == plan ]]; then exit 0; fi
instance=$(terraform output -raw instance_id)
volume=$(terraform output -raw volume_id)
aws ec2 wait instance-status-ok --instance-ids "$instance"
aws ec2 wait volume-in-use --volume-ids "$volume"
for i in {1..60}; do
  status=$(aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$instance" --query 'InstanceInformationList[0].PingStatus' --output text)
  if [[ "$status" == Online ]]; then break; fi
  sleep 5
done
[[ "$status" == Online ]] || { echo "Session Manager indisponible"; exit 1; }
command_id=$(aws ssm send-command --instance-ids "$instance" --document-name AWS-RunShellScript \
  --parameters '{"commands":["set -e","cloud-init status --wait","test -f /var/lib/coldguard-ready","mountpoint -q /var/lib/docker","docker info >/dev/null","docker compose version"]}' \
  --query Command.CommandId --output text)
for i in {1..60}; do
  result=$(aws ssm list-command-invocations --command-id "$command_id" --instance-id "$instance" --query 'CommandInvocations[0].Status' --output text)
  case "$result" in
    Success) echo "VM $instance, volume $volume et Docker opérationnels"; exit 0 ;;
    Pending|InProgress|Delayed|None) sleep 5 ;;
    *) echo "Échec du contrôle SSM : $result"; exit 1 ;;
  esac
done
echo "Délai de vérification SSM dépassé"
exit 1
