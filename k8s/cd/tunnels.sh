# Source in the deployment step so the tunnels live exactly as long as kubectl.
[[ "$SSM_TARGET" =~ ^i-[a-f0-9]{17}$ ]]
[[ "$CLUSTER" == https://127.0.0.1:16443 ]]
tunnel_dir=$(mktemp -d)
tunnel_pids=()
close_tunnels() {
  for pid in "${tunnel_pids[@]}"; do
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  rm -f "$KUBECONFIG"
  rm -rf "$tunnel_dir"
}
trap close_tunnels EXIT
for pair in 6443:16443 443:18443; do
  remote=${pair%:*}
  port=${pair#*:}
  aws ssm start-session --region eu-north-1 --target "$SSM_TARGET" \
    --document-name ColdGuard-K3s-Port \
    --parameters "portNumber=$remote,localPortNumber=$port" >"$tunnel_dir/$port" 2>&1 &
  pid=$!
  tunnel_pids+=("$pid")
  for attempt in {1..45}; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "Échec du tunnel SSM vers $remote" >&2
      exit 1
    fi
    if grep -q "Port $port opened" "$tunnel_dir/$port"; then break; fi
    sleep 1
  done
  grep -q "Port $port opened" "$tunnel_dir/$port" || { echo "Tunnel $remote indisponible"; exit 1; }
done
