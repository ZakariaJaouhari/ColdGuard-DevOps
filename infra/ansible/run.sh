#!/usr/bin/env bash
set -euo pipefail
umask 022
export LC_ALL=C.UTF-8 ANSIBLE_NOCOLOR=1
rpm -q ansible-core >/dev/null || dnf install -y ansible-core
ansible-playbook -i inventory.yml site.yml
ansible-playbook -i inventory.yml site.yml | tee recap
grep -Eq '^localhost +: .*changed=0 +unreachable=0 +failed=0( |$)' recap || {
  echo "Le second passage Ansible doit réussir sans modification" >&2
  exit 1
}
