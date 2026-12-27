#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ns=${1:?dev, recette ou prod}
case "$ns" in dev|recette|prod) ;; *) exit 2 ;; esac
: "${COLDGUARD_CONTEXT:?Indiquer le contexte Kubernetes cible}"
k() { kubectl --context "$COLDGUARD_CONTEXT" "$@"; }
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
host=$(awk '/^  - host: / {print $3}' "$ns/entry.yaml")
[[ -n "$host" ]]
if [[ ${2:-} == --lab ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj "/CN=$host" \
    -addext "subjectAltName=DNS:$host" -keyout "$tmp/key" -out "$tmp/crt" 2>/dev/null
  crt=$tmp/crt
  key=$tmp/key
else
  crt=${TLS_CERT:?Chemin du certificat PEM}
  key=${TLS_KEY:?Chemin de la clé PEM}
  openssl x509 -in "$crt" -checkend 0 -noout
  openssl x509 -in "$crt" -checkhost "$host" -noout | grep -F 'does match certificate'
fi
k -n kube-system rollout status deployment/metrics-server --timeout=180s
k get ingressclass traefik >/dev/null
k get storageclass -o json | python3 -c 'import sys,json
if not any(i["metadata"].get("annotations",{}).get("storageclass.kubernetes.io/is-default-class")=="true" for i in json.load(sys.stdin)["items"]):
    sys.exit("StorageClass par défaut requise")'
existing=$(k get ns "$ns" --ignore-not-found -o 'jsonpath={.metadata.name}')
if [[ -n "$existing" ]]; then
  [[ $(k get ns "$ns" -o 'jsonpath={.metadata.labels.app\.kubernetes\.io/part-of}') == coldguard ]] || {
    echo "Namespace existant non géré par ColdGuard" >&2; exit 1; }
else
  sed '/^---/,$d' "$ns/entry.yaml" | k create --save-config -f -
fi
for name in app-credentials mysql-admin; do
  if [[ -z $(k -n "$ns" get secret "$name" --ignore-not-found -o name) ]]; then
    [[ -z $(k -n "$ns" get pvc data-mysql-0 --ignore-not-found -o name) ]] || {
      echo "Restaurer le Secret $name associé au PVC existant" >&2; exit 1; }
    fields='MYSQL_PASSWORD MQTT_PASSWORD APP_AUTH_TOKEN_SECRET'
    if [[ $name == mysql-admin ]]; then fields=MYSQL_ROOT_PASSWORD; fi
    for field in $fields; do
      value=$(openssl rand -hex 32)
      printf '%s=%s\n' "$field" "$value"
    done > "$tmp/env"
    k -n "$ns" create secret generic "$name" --from-env-file="$tmp/env"
  fi
done
k -n "$ns" create secret tls coldguard-tls --cert="$crt" --key="$key" --dry-run=client -o yaml |
  k -n "$ns" apply --server-side -f -
overlay=$ns
if [[ ${2:-} == --lab && ${COLDGUARD_NATIVE_CI:-0} == 1 && ${COLDGUARD_RUNTIME:-containerd} == containerd ]]; then
  # Ubuntu attaches host profiles by executable name. Request containerd's
  # AppArmor profile explicitly, only on the disposable CI cluster.
  overlay=$tmp/ci
  mkdir "$overlay"
  cp -R base "$ns" "$tmp/"
  cat > "$overlay/kustomization.yaml" <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
- ../$ns
patches:
- target:
    group: apps
    kind: Deployment|StatefulSet
    name: mqtt|mysql
  patch: |-
    - op: add
      path: /spec/template/spec/securityContext/appArmorProfile
      value:
        type: RuntimeDefault
- target:
    kind: StatefulSet
    name: mysql
  patch: |-
    # Test buffered I/O on the runner's local-path volume.
    - op: add
      path: /spec/template/spec/containers/0/args/-
      value: --innodb-use-native-aio=OFF
    - op: add
      path: /spec/template/spec/containers/0/args/-
      value: --innodb-flush-method=fsync
EOF
fi
k apply -k "$overlay"
if [[ $overlay == "$tmp/ci" ]]; then
  # Keep the first startup diagnostics even if multiple restarts replace --previous.
  k -n "$ns" wait --for=create pod/mysql-0 --timeout=60s
  k -n "$ns" wait --for=jsonpath='{.status.phase}'=Running pod/mysql-0 --timeout=120s
  kubectl --context "$COLDGUARD_CONTEXT" -n "$ns" logs -f mysql-0 -c mysql \
    --pod-running-timeout=120s > "$tmp/mysql-startup.log" 2>&1 &
  mysql_logger=$!
  finish_mysql_log() {
    local result=$?
    kill "$mysql_logger" 2>/dev/null || true
    wait "$mysql_logger" 2>/dev/null || true
    if (( result != 0 )); then
      echo "::group::MySQL $ns - premier démarrage"
      if [[ ! -s "$tmp/mysql-startup.log" ]]; then
        echo "Aucun journal MySQL capturé"
      fi
      grep -Ei 'InnoDB|MY-[0-9]+|error|warning|initializ' "$tmp/mysql-startup.log" |
        grep -Eiv 'password|credential|token|secret|identified by' | tail -60 || true
      echo "::endgroup::"
    fi
    rm -rf "$tmp"
  }
  trap finish_mysql_log EXIT
fi
for target in deployment/mqtt statefulset/mysql deployment/backend deployment/frontend; do
  timeout=360s
  if [[ $target == deployment/mqtt ]]; then timeout=90s; fi
  k -n "$ns" rollout status "$target" --timeout="$timeout"
done
