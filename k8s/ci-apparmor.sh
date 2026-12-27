#!/usr/bin/env bash
# Add the container image paths to the Ubuntu host profiles in the disposable VM.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${COLDGUARD_RUNTIME:-} == containerd ]] || exit 2
cd /etc/apparmor.d
extend_profile() {
  local service=$1 profile
  for profile in "usr.sbin.$service" "$service"; do
    [[ -f $profile ]] || continue
    # Insert rules inside the outer profile, leaving existing restrictions intact.
    python3 -c '
from pathlib import Path
import sys
source = Path(sys.argv[1]).read_text()
body, end, tail = source.rpartition("}")
if not end or tail.strip():
    sys.exit("Unexpected AppArmor profile structure")
print(body + "\n" + sys.stdin.read() + end + tail)
' "$profile" | sudo apparmor_parser -r -T
    echo "Profil $profile adapté pour le test containerd"
    return
  done
  echo "Aucun profil hôte pour $service"
}
extend_profile mosquitto <<'RULES'
  /mosquitto/config/mosquitto.conf r,
  /mosquitto/runtime/private/passwords r,
RULES
extend_profile mysqld <<'RULES'
  /etc/my.cnf r,
  /etc/my.cnf.d/ r,
  /etc/my.cnf.d/*.cnf r,
  /etc/pki/tls/openssl.cnf r,
  /etc/pki/tls/openssl.d/ r,
  /etc/pki/tls/openssl.d/*.cnf r,
  /etc/crypto-policies/back-ends/openssl*.config r,
  /usr/share/mysql-8.4/** r,
RULES
