#!/usr/bin/env bash
# Disposable integration cluster, isolated from the workstation kubeconfig.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
tmp=$(mktemp -d)
export KUBECONFIG="$tmp/config"
cluster=$(docker run -d --privileged --tmpfs /run --tmpfs /var/run \
  -p 127.0.0.1:16443:6443 -p 127.0.0.1:18443:443 \
  rancher/k3s:v1.34.6-k3s1 server --snapshotter=native)
cleanup() {
  if [[ $? != 0 ]]; then
    kubectl get pods -A || true
    for ns in dev recette prod; do
      kubectl get namespace "$ns" >/dev/null 2>&1 || continue
      kubectl -n "$ns" get pods -l app=mqtt -o jsonpath='{.items[*].status.containerStatuses[*].lastState}' || true
      echo
      for container in password-file mqtt; do
        kubectl -n "$ns" logs deployment/mqtt -c "$container" --tail=30 || true
      done
      kubectl -n "$ns" logs deployment/mqtt -c mqtt --previous --tail=30 || true
    done
    kubectl get events -A --sort-by=.lastTimestamp | tail -35 || true
  fi
  docker rm -fv "$cluster" >/dev/null
  rm -rf "$tmp"
}
trap cleanup EXIT
for attempt in {1..90}; do
  if docker exec "$cluster" cat /etc/rancher/k3s/k3s.yaml 2>/dev/null |
    sed 's@127.0.0.1:6443@127.0.0.1:16443@' > "$KUBECONFIG" &&
    kubectl get ingressclass traefik >/dev/null 2>&1; then break; fi
  sleep 3
done
kubectl get ingressclass traefik
export COLDGUARD_CONTEXT
COLDGUARD_CONTEXT=$(kubectl config current-context)
kubectl -n kube-system rollout status deployment/traefik --timeout=180s
kubectl -n kube-system rollout status deployment/local-path-provisioner --timeout=180s
for ns in dev recette prod; do
  ./deploy.sh "$ns" --lab
  host="$ns.coldguard.test"
  kubectl -n "$ns" get secret coldguard-tls -o 'jsonpath={.data.tls\.crt}' | base64 -d > "$tmp/ca"
  request=(--cacert "$tmp/ca" --resolve "$host:18443:127.0.0.1" --max-time 12 --retry 6 --retry-all-errors)
  curl -fsS "${request[@]}" "https://$host:18443/" >/dev/null
  status=$(curl -sS "${request[@]}" -o /dev/null -w '%{http_code}' "https://$host:18443/api/fridges")
  [[ $status == 401 ]] || { echo "REST $ns : HTTP $status"; exit 1; }
  kubectl -n "$ns" logs deployment/backend -c backend | grep -F "MQTT subscription active on hospital/$ns/fridges/+/telemetry"
done
./isolation.sh
