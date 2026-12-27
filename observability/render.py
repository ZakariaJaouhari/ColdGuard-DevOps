"""Generate a Kubernetes List using only Python's standard library."""

import hashlib
import json
import sys
from pathlib import Path

BASE = Path(__file__).parent
NS = "monitoring"
APPS = ["dev", "recette", "prod"]
items = []


def add(kind, name, ns=NS, api="v1", **fields):
    meta = dict(name=name, labels={"app.kubernetes.io/part-of": "coldguard-monitoring"})
    if ns:
        meta["namespace"] = ns
    items.append(dict(apiVersion=api, kind=kind, metadata=meta, **fields))


def peer(name, ns=NS):
    return dict(
        namespaceSelector=dict(matchLabels={"kubernetes.io/metadata.name": ns}),
        podSelector=dict(matchLabels=dict(app=name)),
    )


def ingress(ns, target, port, clients):
    add(
        "NetworkPolicy",
        "metrics-" + target,
        ns,
        "networking.k8s.io/v1",
        spec=dict(
            podSelector=dict(matchLabels=dict(app=target)),
            policyTypes=["Ingress"],
            ingress=[{"from": clients, "ports": [dict(port=port, protocol="TCP")]}],
        ),
    )


def access(sa, namespace, resources):
    prefix = "" if namespace else "Cluster"
    name = "coldguard-" + sa
    api = "rbac.authorization.k8s.io/v1"
    add(
        prefix + "Role",
        name,
        namespace,
        api,
        rules=[
            dict(apiGroups=[""], resources=[r], verbs=verbs)
            for r, verbs in resources.items()
        ],
    )
    add(
        prefix + "RoleBinding",
        name,
        namespace,
        api,
        roleRef=dict(
            kind=prefix + "Role", name=name, apiGroup="rbac.authorization.k8s.io"
        ),
        subjects=[dict(kind="ServiceAccount", name=sa, namespace=NS)],
    )


def service(name, port, ns=NS, target=None):
    add(
        "Service",
        name,
        ns,
        spec=dict(
            selector=dict(app=target or name),
            ports=[dict(name="http", port=port, targetPort=port)],
        ),
    )


def workload(
    name,
    image,
    port,
    path,
    uid,
    cpu,
    memory,
    files,
    args,
    storage=0,
    env=None,
    secrets=None,
    clients=None,
):
    labels = dict(app=name)
    volumes, mounts = [], []
    if name in ("prometheus", "alloy"):
        add("ServiceAccount", name)
    pod = dict(
        automountServiceAccountToken=name in ("prometheus", "alloy"),
        enableServiceLinks=False,
        volumes=volumes,
        securityContext=dict(
            runAsNonRoot=True,
            runAsUser=uid,
            fsGroup=uid,
            seccompProfile=dict(type="RuntimeDefault"),
        ),
    )
    if pod["automountServiceAccountToken"]:
        pod["serviceAccountName"] = name
    for key, dest in (secrets or {}).items():
        volumes.append(dict(name=key, secret=dict(secretName=key)))
        mounts.append(dict(name=key, mountPath=dest, readOnly=True))
    for key, dest, data in files:
        add("ConfigMap", key, data=data)
        volumes.append(dict(name=key, configMap=dict(name=key)))
        mounts.append(dict(name=key, mountPath=dest, readOnly=True))
    vol = dict(emptyDir={})
    if storage:
        add(
            "PersistentVolumeClaim",
            name,
            spec=dict(
                storageClassName="local-path",
                accessModes=["ReadWriteOnce"],
                resources=dict(requests=dict(storage=f"{storage}Gi")),
            ),
        )
        vol = dict(persistentVolumeClaim=dict(claimName=name))
    volumes.append(dict(name="data", **vol))
    mounts.append(dict(name="data", mountPath="/data"))
    probe = dict(httpGet=dict(path=path, port=port), timeoutSeconds=4, periodSeconds=10)
    pod["containers"] = [
        dict(
            name=name,
            image=image,
            args=args,
            volumeMounts=mounts,
            ports=[dict(containerPort=port)],
            env=env or [],
            securityContext=dict(
                allowPrivilegeEscalation=False, capabilities=dict(drop=["ALL"])
            ),
            startupProbe=dict(**probe, failureThreshold=30),
            readinessProbe=probe,
            resources=dict(
                requests=dict(cpu=f"{cpu}m", memory=f"{memory}Mi"),
                limits=dict(cpu="700m", memory=f"{memory*3}Mi"),
            ),
        )
    ]
    digest = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()
    add(
        "Deployment",
        name,
        NS,
        "apps/v1",
        spec=dict(
            replicas=1,
            strategy=dict(type="Recreate"),
            selector=dict(matchLabels=labels),
            template=dict(
                metadata=dict(
                    labels=labels, annotations={"coldguard.io/config": digest}
                ),
                spec=pod,
            ),
        ),
    )
    service(name, port)
    if clients:
        ingress(NS, name, port, [peer(c) for c in clients])


def dashboards():
    result = {}
    for uid, title, panels in [
        (
            "resources",
            "CPU et mémoire",
            [
                (
                    "CPU par pod",
                    "cores",
                    'sum by (namespace,pod) (rate(container_cpu_usage_seconds_total{job="kubelet",namespace=~"dev|recette|prod"}[5m]))',
                ),
                (
                    "Mémoire active par pod",
                    "bytes",
                    'sum by (namespace,pod) (container_memory_working_set_bytes{job="kubelet",namespace=~"dev|recette|prod"})',
                ),
                ("CPU du nœud", "cores", "rate(node_cpu_usage_seconds_total[5m])"),
                ("Mémoire active du nœud", "bytes", "node_memory_working_set_bytes"),
            ],
        ),
        (
            "http",
            "HTTP et disponibilité",
            [
                ("Latence API p95", "s", "coldguard:http_p95:seconds5m"),
                ("Erreurs API 5xx", "percentunit", "coldguard:http_5xx:ratio5m"),
                ("Débit API", "reqps", "coldguard:http_requests:rate5m"),
                (
                    "Disponibilité de la collecte Spring sur 15 min",
                    "percentunit",
                    'avg_over_time(up{job="spring"}[15m])',
                ),
                (
                    "Disponibilité HTTP du frontend sur 15 min",
                    "percentunit",
                    'avg_over_time(probe_success{job="frontend"}[15m])',
                ),
            ],
        ),
    ]:
        board = dict(
            uid="coldguard-" + uid,
            title="ColdGuard · " + title,
            schemaVersion=39,
            refresh="30s",
            time={"from": "now-1h", "to": "now"},
            panels=[],
        )
        for i, (label, unit, expr) in enumerate(panels):
            board["panels"].append(
                dict(
                    id=i + 1,
                    title=label,
                    type="timeseries",
                    datasource=dict(type="prometheus", uid="prom"),
                    gridPos=dict(x=i % 2 * 12, y=i // 2 * 9, w=12, h=9),
                    fieldConfig=dict(defaults=dict(unit=unit), overrides=[]),
                    targets=[
                        dict(
                            refId="A",
                            expr=expr,
                            legendFormat="{{namespace}} {{pod}} {{instance}}",
                        )
                    ],
                )
            )
        result[uid + ".json"] = json.dumps(board)
    return result


def build(names, slack=False):
    items.clear()
    add("Namespace", NS, None)
    add(
        "NetworkPolicy",
        "private",
        NS,
        "networking.k8s.io/v1",
        spec=dict(podSelector={}, policyTypes=["Ingress"], ingress=[]),
    )
    access(
        "prometheus",
        None,
        {"nodes": ["get", "list", "watch"], "nodes/metrics": ["get"]},
    )
    for ns in names:
        access("alloy", ns, {"pods": ["get", "list", "watch"], "pods/log": ["get"]})
        service("spring-metrics", 9090, ns, "backend")
        ingress(ns, "backend", 9090, [peer("prometheus")])
        ingress(ns, "frontend", 8080, [peer("blackbox")])
    token = "/var/run/secrets/kubernetes.io/serviceaccount/"
    spring = [
        dict(targets=[f"spring-metrics.{ns}.svc:9090"], labels=dict(namespace=ns))
        for ns in names
    ]
    web = [
        dict(targets=[f"http://frontend.{ns}.svc:8080/"], labels=dict(namespace=ns))
        for ns in names
    ]
    prom = {
        "global": dict(scrape_interval="30s", evaluation_interval="30s"),
        "rule_files": ["/config/rules.yml"],
        "alerting": dict(
            alertmanagers=[dict(static_configs=[dict(targets=["alertmanager:9093"])])]
        ),
        "scrape_configs": [
            dict(
                job_name="spring",
                metrics_path="/actuator/prometheus",
                static_configs=spring,
            ),
            dict(
                job_name="frontend",
                metrics_path="/probe",
                params=dict(module=["http"]),
                static_configs=web,
                relabel_configs=[
                    dict(source_labels=["__address__"], target_label="__param_target"),
                    dict(source_labels=["__param_target"], target_label="instance"),
                    dict(target_label="__address__", replacement="blackbox:9115"),
                ],
            ),
            dict(
                job_name="kubelet",
                scheme="https",
                metrics_path="/metrics/resource",
                kubernetes_sd_configs=[dict(role="node")],
                tls_config=dict(ca_file=token + "ca.crt"),
                authorization=dict(credentials_file=token + "token"),
            ),
        ],
    }

    def config(name, data):
        return [(name, "/config", data)]

    workload(
        "prometheus",
        "prom/prometheus:v3.5.0",
        9090,
        "/-/ready",
        65534,
        35,
        256,
        config(
            "prometheus",
            {
                "prometheus.yml": json.dumps(prom),
                "rules.yml": (BASE / "rules.yml").read_text(),
            },
        ),
        [
            "--config.file=/config/prometheus.yml",
            "--storage.tsdb.path=/data",
            "--storage.tsdb.retention.time=48h",
            "--storage.tsdb.retention.size=2GB",
        ],
        3,
        clients=["grafana"],
    )
    workload(
        "blackbox",
        "prom/blackbox-exporter:v0.27.0",
        9115,
        "/metrics",
        65534,
        5,
        32,
        config(
            "blackbox",
            {
                "probe.yml": "modules: {http: {prober: http, timeout: 5s, http: {preferred_ip_protocol: ip4, valid_status_codes: [200]}}}"
            },
        ),
        ["--config.file=/config/probe.yml"],
        clients=["prometheus"],
    )
    am = dict(
        route=dict(
            receiver="ops",
            group_by=["alertname", "namespace"],
            group_wait="15s",
            group_interval="2m",
            repeat_interval="4h",
        ),
        receivers=[dict(name="ops")],
    )
    if slack:
        am["receivers"][0]["slack_configs"] = [
            dict(
                api_url_file="/notify/url",
                send_resolved=True,
                title="[{{ .Status }}] {{ .CommonLabels.alertname }} · {{ .CommonLabels.namespace }}",
                text="{{ range .Alerts }}{{ .Annotations.summary }}{{ end }}",
            )
        ]
    workload(
        "alertmanager",
        "prom/alertmanager:v0.28.1",
        9093,
        "/-/ready",
        65534,
        10,
        48,
        config("alertmanager", {"alertmanager.yml": json.dumps(am)}),
        [
            "--config.file=/config/alertmanager.yml",
            "--storage.path=/data",
            "--cluster.listen-address=",
        ],
        1,
        secrets={"slack-webhook": "/notify"} if slack else {},
        clients=["prometheus"],
    )
    workload(
        "loki",
        "grafana/loki:3.5.5",
        3100,
        "/ready",
        10001,
        30,
        256,
        config("loki", {"loki.yml": (BASE / "loki.yml").read_text()}),
        ["-config.file=/config/loki.yml"],
        4,
        clients=["alloy", "grafana"],
    )
    alloy = (
        (BASE / "config.alloy").read_text().replace(json.dumps(APPS), json.dumps(names))
    )
    workload(
        "alloy",
        "grafana/alloy:v1.10.2",
        12345,
        "/-/ready",
        473,
        20,
        128,
        config("alloy", {"config.alloy": alloy}),
        [
            "run",
            "--server.http.listen-addr=0.0.0.0:12345",
            "--storage.path=/data",
            "/config/config.alloy",
        ],
    )
    ds = [
        dict(
            name="Prometheus",
            type="prometheus",
            uid="prom",
            url="http://prometheus:9090",
            isDefault=True,
        ),
        dict(name="Loki", type="loki", uid="logs", url="http://loki:3100"),
    ]
    dirs = "/etc/grafana/provisioning/"
    provider = dict(name="ColdGuard", type="file", options=dict(path="/boards"))
    workload(
        "grafana",
        "grafana/grafana:12.1.1",
        3000,
        "/api/health",
        472,
        15,
        128,
        [
            (
                "datasources",
                dirs + "datasources",
                {"data.yaml": json.dumps(dict(apiVersion=1, datasources=ds))},
            ),
            (
                "dashboards",
                dirs + "dashboards",
                {"files.yaml": json.dumps(dict(apiVersion=1, providers=[provider]))},
            ),
            ("boards", "/boards", dashboards()),
        ],
        [],
        1,
        env=[
            dict(name="GF_PATHS_DATA", value="/data"),
            dict(name="GF_USERS_ALLOW_SIGN_UP", value="false"),
            dict(
                name="GF_SECURITY_ADMIN_PASSWORD__FILE", value="/credentials/password"
            ),
        ],
        secrets={"grafana-admin": "/credentials"},
    )
    return dict(apiVersion="v1", kind="List", items=items.copy())


if __name__ == "__main__":
    print(json.dumps(build(APPS, "--slack" in sys.argv)))
