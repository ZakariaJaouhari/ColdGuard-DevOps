"""Read-only verification through local kubectl port forwards."""

import argparse
import json
import math
import operator
import subprocess
import sys
import time
from urllib.parse import urlencode
from urllib.request import urlopen

OPS = {">=": operator.ge, "<=": operator.le, "<": operator.lt}


def value(expr):
    url = "http://127.0.0.1:19090/api/v1/query?" + urlencode({"query": expr})
    with urlopen(url, timeout=10) as r:
        rows = json.load(r)["data"]["result"]
    if len(rows) != 1:
        return None
    n = float(rows[0]["value"][1])
    return n if math.isfinite(n) else None


def verdict(n, op, threshold):
    if n is None:
        return "DONNÉES INSUFFISANTES"
    return "OK" if OPS[op](n, threshold) else "ÉCHEC"


def checks(ns, slo):
    s = 'job="spring",namespace="' + ns + '"'
    f = 'job="frontend",namespace="' + ns + '"'
    yield "Spring", "up{" + s + "}", ">=", 1
    yield "JVM", "count(jvm_memory_used_bytes{" + s + "})", ">=", 1
    yield "HTTP frontend", "probe_success{" + f + "}", ">=", 1
    yield "Kubelet", 'min(up{job="kubelet"})', ">=", 1
    for m in [
        "container_cpu_usage_seconds_total",
        "container_memory_working_set_bytes",
    ]:
        yield m, "count(" + m + '{job="kubelet",namespace="' + ns + '"})', ">=", 1
    if not slo:
        return
    for metric in ["probe_success{" + f + "}", "up{" + s + "}"]:
        yield "Couverture " + metric, "count_over_time(" + metric + "[15m])", ">=", 30
        yield "Disponibilité " + metric, "avg_over_time(" + metric + "[15m])", ">=", 0.99
    sel = s + ',uri=~"/api/.*"'

    def total(labels):
        return "sum(increase(http_server_requests_seconds_count{" + labels + "}[15m]))"

    yield "Requêtes API", total(sel), ">=", 100
    yield "Taux HTTP 5xx", "(" + total(
        sel + ',status=~"5.."'
    ) + " or vector(0)) / " + total(sel), "<", 0.01
    yield "p95 API (s)", "histogram_quantile(0.95,sum by(le)(rate(http_server_requests_seconds_bucket{" + sel + "}[15m])))", "<=", 0.5


def run(ns, slo):
    ok = True
    for name, expr, op, threshold in checks(ns, slo):
        n = value(expr)
        status = verdict(n, op, threshold)
        print(name, n, op, threshold, status)
        ok &= status == "OK"
    for app in ("frontend", "backend"):
        query = '{namespace="' + ns + '",app="' + app + '"}'
        url = "http://127.0.0.1:13100/loki/api/v1/query_range?" + urlencode(
            dict(query=query, limit=1, since="1h")
        )
        with urlopen(url, timeout=10) as r:
            found = bool(json.load(r)["data"]["result"])
        print("Logs", app, "OK" if found else "aucune ligne sur 1 h")
        ok &= found
    return ok


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("namespace", choices=["dev", "recette", "prod"])
    parser.add_argument("--slo", action="store_true")
    args = parser.parse_args()
    procs = []
    try:
        for service, ports in [("prometheus", "19090:9090"), ("loki", "13100:3100")]:
            procs.append(
                subprocess.Popen(
                    [
                        "/usr/local/bin/kubectl",
                        "--kubeconfig=/etc/rancher/k3s/k3s.yaml",
                        "-n",
                        "monitoring",
                        "port-forward",
                        "--address=127.0.0.1",
                        "svc/" + service,
                        ports,
                    ],
                    stdout=subprocess.DEVNULL,
                )
            )
        for _ in range(30):
            if any(p.poll() is not None for p in procs):
                sys.exit("Échec du port-forward")
            try:
                for port in (19090, 13100):
                    with urlopen(
                        (
                            f"http://127.0.0.1:{port}/ready"
                            if port == 13100
                            else f"http://127.0.0.1:{port}/-/ready"
                        ),
                        timeout=2,
                    ):
                        pass
                break
            except OSError:
                time.sleep(1)
        else:
            sys.exit("Prometheus ou Loki indisponible")
        sys.exit(0 if run(args.namespace, args.slo) else 1)
    finally:
        for p in procs:
            p.terminate()
            p.wait()
