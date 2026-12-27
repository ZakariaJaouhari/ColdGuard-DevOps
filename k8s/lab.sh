#!/usr/bin/env bash
# Disposable integration cluster, isolated from the workstation kubeconfig.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
tmp=$(mktemp -d)
export KUBECONFIG="$tmp/config"
cluster=
native=${COLDGUARD_NATIVE_CI:-0}
if [[ $native == 1 ]]; then
  [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || exit 2
  release=https://github.com/k3s-io/k3s/releases/download/v1.34.6%2Bk3s1
  (
    cd "$tmp"
    curl -fsSL --retry 3 "$release/k3s" -o k3s
    curl -fsSL --retry 3 "$release/sha256sum-amd64.txt" -o sums
    awk '$2=="k3s" || $2=="*k3s"' sums | sha256sum -c -
    chmod 700 k3s
  )
  case ${COLDGUARD_RUNTIME:-containerd} in
    containerd) runtime_args=(--disable=servicelb) ;;
    docker) docker info --format '{{.ServerVersion}}'; runtime_args=(--disable=servicelb --docker) ;;
    *) exit 2 ;;
  esac
  sudo systemd-run --unit=coldguard-lab "$tmp/k3s" server "${runtime_args[@]}" \
    --write-kubeconfig="$tmp/admin.yaml"
else
  cluster=$(docker run -d --privileged --tmpfs /run --tmpfs /var/run \
    -p 127.0.0.1:16443:6443 -p 127.0.0.1:18443:443 \
    rancher/k3s:v1.34.6-k3s1 server --snapshotter=native)
fi
cleanup() {
  if [[ $? != 0 ]]; then
    kubectl get pods -A || true
    for ns in dev recette prod; do
      kubectl get namespace "$ns" >/dev/null 2>&1 || continue
      for app in mqtt mysql; do
        echo "::group::$ns / $app"
        kubectl -n "$ns" get pods -l "app=$app" -o 'custom-columns=POD:.metadata.name,IMAGE:.status.containerStatuses[*].imageID,EXIT:.status.containerStatuses[*].lastState.terminated.exitCode,REASON:.status.containerStatuses[*].lastState.terminated.reason' || true
        for mode in --previous=true --previous=false; do
          kubectl -n "$ns" logs -l "app=$app" -c "$app" "$mode" --tail=60 2>&1 |
            grep -Eiv 'password|credential|token|secret' || true
        done
        echo "::endgroup::"
      done
      kubectl -n "$ns" get pvc || true
    done
    kubectl get events -A --sort-by=.lastTimestamp | tail -35 || true
  fi
  if [[ $native == 1 ]]; then
    if [[ -n ${forward_pid:-} ]]; then kill "$forward_pid" || true; fi
    sudo systemctl stop coldguard-lab || true
  else
    docker rm -fv "$cluster" >/dev/null
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
for attempt in {1..90}; do
  if [[ $native == 1 ]]; then
    sudo cat "$tmp/admin.yaml" > "$KUBECONFIG" 2>/dev/null || true
  else
    docker exec "$cluster" cat /etc/rancher/k3s/k3s.yaml 2>/dev/null |
      sed 's@127.0.0.1:6443@127.0.0.1:16443@' > "$KUBECONFIG" || true
  fi
  if [[ -s "$KUBECONFIG" ]] && kubectl get ingressclass traefik >/dev/null 2>&1; then break; fi
  sleep 3
done
kubectl get ingressclass traefik
kubectl wait --for=condition=Ready node --all --timeout=180s
runtime=$(kubectl get nodes -o jsonpath='{.items[0].status.nodeInfo.containerRuntimeVersion}')
expected=${COLDGUARD_RUNTIME:-containerd}
echo "K3s native=$native : runtime $runtime (attendu $expected)"
[[ "$runtime" == "$expected"://* ]] || exit 1
kubectl get nodes -o 'custom-columns=NODE:.metadata.name,RUNTIME:.status.nodeInfo.containerRuntimeVersion'
export COLDGUARD_CONTEXT
COLDGUARD_CONTEXT=$(kubectl config current-context)
kubectl -n kube-system rollout status deployment/traefik --timeout=180s
kubectl -n kube-system rollout status deployment/local-path-provisioner --timeout=180s
if [[ $native == 1 ]]; then
  kubectl -n kube-system port-forward --address=127.0.0.1 service/traefik 18443:443 &
  forward_pid=$!
fi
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
kubectl -n recette get secret coldguard-tls -o 'jsonpath={.data.tls\.crt}' | base64 -d > "$tmp/ca"
LAB_CA="$tmp/ca" python3 cd/release.py demo recette https://recette.coldguard.test:18443

# Only on the disposable Docker K3s runner. Bound the synthetic CPU load.
if [[ "$native" == 1 && ${COLDGUARD_RUNTIME:-} == docker ]]; then
  kubectl -n dev get hpa frontend
  kubectl -n dev wait --for=jsonpath='{.status.readyReplicas}'=1 deployment/frontend --timeout=120s
  kubectl -n dev exec deployment/frontend -- sh -c 'end=$(($(date +%s)+120)); while [ "$(date +%s)" -lt "$end" ]; do :; done' &
  load_pid=$!
  scaled=false
  for attempt in {1..24}; do
    sleep 5
    kubectl -n dev get hpa frontend
    ready=$(kubectl -n dev get deployment frontend -o jsonpath='{.status.readyReplicas}')
    desired=$(kubectl -n dev get hpa frontend -o jsonpath='{.status.desiredReplicas}')
    if (( ready >= 2 && desired >= 2 )); then scaled=true; break; fi
  done
  wait "$load_pid"
  [[ "$scaled" == true ]] || { echo "HPA : montée non observée"; exit 1; }
  kubectl -n dev wait --for=jsonpath='{.status.desiredReplicas}'=1 hpa/frontend --timeout=480s
  kubectl -n dev wait --for=jsonpath='{.status.readyReplicas}'=1 deployment/frontend --timeout=120s
  kubectl -n dev get hpa,deploy
fi
