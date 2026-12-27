#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 -B -m unittest -v test_stack
bash -n install.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
tmp="$work/config"
mkdir "$tmp"
python3 -B - "$tmp" <<'PY'
import json,render,sys
from pathlib import Path
dest=Path(sys.argv[1])
for d in render.build(render.APPS,True)["items"]:
    if d["kind"]=="ConfigMap":
        for key,val in d["data"].items():
            (dest/key).write_text(val)
PY
cp alerts.test.yml "$tmp/"
# Use a dummy URL for syntax validation. No outbound network is needed.
printf 'https://localhost/example' > "$tmp/url"
# The host parent stays private. Only mount the non-secret fixtures so
# each image's unprivileged user can traverse the directory and read them.
chmod 755 "$tmp"
chmod 644 "$tmp"/*
run() {
  docker run --rm --network none -v "$tmp:/config:ro" -v "$tmp:/notify:ro" -w /config "$@"
}
run --entrypoint /bin/promtool prom/prometheus:v3.5.0 check config --syntax-only prometheus.yml
run --entrypoint /bin/promtool prom/prometheus:v3.5.0 test rules alerts.test.yml
run --entrypoint /bin/amtool prom/alertmanager:v0.28.1 check-config alertmanager.yml
run grafana/alloy:v1.10.2 validate /config/config.alloy
run grafana/loki:3.5.5 -config.file=/config/loki.yml -verify-config=true
run prom/blackbox-exporter:v0.27.0 --config.file=/config/probe.yml --config.check
