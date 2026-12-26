#!/usr/bin/env bash
# Only run inside the disposable CI container.
set -euo pipefail
test -f /.dockerenv
dnf install -y ansible-core
export ANSIBLE_NOCOLOR=1 LC_ALL=C.UTF-8
ansible-inventory -i inventory.yml --graph
ansible-playbook -i inventory.yml site.yml --syntax-check
mkdir -p /opt/coldguard/docker
install -m 0600 /dev/null /opt/coldguard/docker/mosquitto.conf
install -m 0644 /dev/null /opt/coldguard/.env
ansible-playbook -i inventory.yml test-files.yml
test "$(stat -c %a /opt/coldguard/docker/mosquitto.conf)" = 644
test "$(stat -c %a /opt/coldguard/.env)" = 600
ansible-playbook -i inventory.yml test-files.yml | tee /tmp/recap
grep -Eq '^localhost +: .*changed=0 +unreachable=0 +failed=0( |$)' /tmp/recap
