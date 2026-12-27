#!/usr/bin/env bash
# Run on the K3s node via Session Manager.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
export PATH=/usr/local/bin:$PATH
[[ $(id -u) == 0 ]] || { echo "Utiliser sudo bash install.sh ..."; exit 2; }
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
[[ $(kubectl config current-context) == default ]]
case ${1:-} in
  dev|recette|prod) stage=$1 ;;
  *) echo 'Usage: install.sh dev|recette|prod [--slack]'; exit 2 ;;
esac
[[ $# == 1 || ( $# == 2 && $2 == --slack ) ]] || exit 2
kubectl get storageclass local-path >/dev/null
kubectl get deployment backend frontend -n "$stage"
kubectl get namespace monitoring --ignore-not-found -o name | grep -q . || kubectl create namespace monitoring
k() { kubectl -n monitoring "$@"; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [[ -z $(k get secret grafana-admin --ignore-not-found -o name) ]]; then
  openssl rand -hex 24 | tr -d '\n' > "$tmp/password"
  k create secret generic grafana-admin --from-file=password="$tmp/password"
fi
if [[ ${2:-} == --slack ]]; then
  read -rsp 'Webhook Slack privé : ' hook
  echo
  [[ "$hook" =~ ^https://hooks.slack.com/services/[A-Za-z0-9/_-]+$ ]] || exit 2
  printf %s "$hook" > "$tmp/url"
  unset hook
  k create secret generic slack-webhook --from-file=url="$tmp/url" --dry-run=client -o yaml | k apply --server-side -f -
fi
slack=$(k get secret slack-webhook --ignore-not-found -o name)
[[ -n "$slack" ]] || echo "Notifications externes désactivées"
# Preserve the namespaces already enabled, including on repeated installations.
names=()
for ns in dev recette prod; do
  old=$(kubectl -n "$ns" get svc spring-metrics --ignore-not-found -o name)
  if [[ "$ns" == "$stage" || -n "$old" ]]; then names+=("$ns"); fi
done
python3 -B - "$slack" "${names[@]}" <<'PY' > "$tmp/stack.json"
import json,sys,render
print(json.dumps(render.build(sys.argv[2:],bool(sys.argv[1]))))
PY
python3 -B capacity.py "$tmp/stack.json"
kubectl apply --dry-run=server -f "$tmp/stack.json" >/dev/null
kubectl apply -f "$tmp/stack.json"
for name in prometheus alertmanager blackbox loki alloy grafana; do
  k rollout status "deployment/$name" --timeout=300s
done
if [[ ${2:-} == --slack ]]; then
  k rollout restart deployment/alertmanager
  k rollout status deployment/alertmanager --timeout=180s
fi
# One backend at a time. Keep the current release image and its history.
kubectl -n "$stage" set env deployment/backend --containers=backend MANAGEMENT_ADDRESS=0.0.0.0 \
  'SPRING_APPLICATION_JSON={"management":{"metrics":{"distribution":{"percentiles-histogram":{"http.server.requests":true}}}}}'
kubectl -n "$stage" rollout status deployment/backend --timeout=300s
k exec -i deploy/prometheus -- sh -ec 'cd /tmp; cp /config/rules.yml .; cat > alerts.test.yml; promtool test rules alerts.test.yml' < alerts.test.yml
echo "Vérifier les cibles et les logs avec check.py $stage"
