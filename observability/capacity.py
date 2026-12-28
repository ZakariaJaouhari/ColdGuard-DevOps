"""Conservative preflight for the single-node K3s lab."""

import json
import shutil
import subprocess
import sys
from decimal import Decimal


def units(q):
    for suffix, factor in [
        ("Ki", 1024),
        ("Mi", 1024**2),
        ("Gi", 1024**3),
        ("Ti", 1024**4),
        ("m", Decimal("0.001")),
        ("n", Decimal("0.000000001")),
    ]:
        if q.endswith(suffix):
            return Decimal(q[: -len(suffix)]) * factor
    return Decimal(q)


def request(spec, key):
    def get(c):
        return units(c.get("resources", {}).get("requests", {}).get(key, "0"))

    return max(
        sum(map(get, spec["containers"])),
        max(map(get, spec.get("initContainers", [])), default=0),
    ) + units(spec.get("overhead", {}).get(key, "0"))


def kube(kind):
    return json.loads(
        subprocess.check_output(["kubectl", "get", kind, "-A", "-o", "json"])
    )["items"]


def preflight(stack):
    (node,) = kube("nodes")
    pods = [
        p for p in kube("pods") if p["status"]["phase"] not in ("Succeeded", "Failed")
    ]
    deployments = {d["metadata"]["name"]: d for d in stack if d["kind"] == "Deployment"}
    specs = [
        p["spec"]
        for p in pods
        if not (
            p["metadata"]["namespace"] == "monitoring"
            and p["metadata"].get("labels", {}).get("app") in deployments
        )
    ]
    specs.extend(d["spec"]["template"]["spec"] for d in deployments.values())
    for key in ("cpu", "memory"):
        required = sum(request(spec, key) for spec in specs)
        available = units(node["status"]["allocatable"][key])
        print(key, "réservations prévues", round(100 * required / available, 1), "%")
        if required > available:
            sys.exit("Capacité insuffisante pour les réservations " + key)
    if shutil.disk_usage("/var/lib/rancher/k3s").free < 12 * 1024**3:
        sys.exit("Moins de 12 Gio disponibles sur le disque K3s")


if __name__ == "__main__":
    with open(sys.argv[1]) as src:
        preflight(json.load(src)["items"])
