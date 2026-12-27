"""Validate the three rendered Kustomize overlays without a cluster."""
from pathlib import Path
import subprocess
import yaml

root = Path(__file__).resolve().parent
for ns in ("dev", "recette", "prod"):
    docs = list(yaml.safe_load_all(subprocess.check_output(["kubectl", "kustomize", str(root / ns)])))
    index = {(d["kind"], d["metadata"]["name"]): d for d in docs}
    assert len(index) == len(docs)
    assert ("Namespace", ns) in index
    assert all(d["metadata"].get("namespace") == ns for d in docs if d["kind"] != "Namespace")
    assert not any(d["kind"] == "Secret" for d in docs)
    config = next(d["data"] for d in docs if d["metadata"]["name"].startswith("settings-"))
    assert config["SPRING_PROFILES_ACTIVE"] == ns
    assert config["MYSQL_DATABASE"] == "hospital_fridge_" + ns
    assert config["MQTT_TOPIC"] == f"hospital/{ns}/fridges/+/telemetry"
    ingress = index["Ingress", "coldguard"]["spec"]
    host = ingress["rules"][0]["host"]
    assert config["CORS_ALLOWED_ORIGINS"] == "https://" + host
    assert ingress["tls"] == [{"hosts": [host], "secretName": "coldguard-tls"}]
    assert index["RoleBinding", "coldguard-reader"]["subjects"][0]["namespace"] == ns
    assert index["NetworkPolicy", "deny-all"]["spec"] == dict(podSelector={}, policyTypes=["Ingress","Egress"])
    assert index["HorizontalPodAutoscaler", "frontend"]["spec"]["scaleTargetRef"]["name"] == "frontend"
    assert index["StatefulSet", "mysql"]["spec"]["volumeClaimTemplates"]
    for name in ("frontend","backend","mysql","mqtt"):
        spec = index["StatefulSet" if name == "mysql" else "Deployment",name]["spec"]
        assert index["Service",name]["spec"]["selector"] == spec["template"]["metadata"]["labels"]
        pod = spec["template"]["spec"]
        assert not pod["automountServiceAccountToken"]
        assert not pod["enableServiceLinks"]  # MYSQL_PORT must remain numeric
        for c in pod["containers"] + pod.get("initContainers", []):
            for key in ("requests","limits"):
                assert {"cpu","memory"} <= c["resources"][key].keys()
        assert {"startupProbe","livenessProbe","readinessProbe"} <= pod["containers"][0].keys()
        policy = index["NetworkPolicy",name]["spec"]
        for rule in policy.get("ingress",[]) + policy.get("egress",[]):
            for peer in rule.get("from",[]) + rule.get("to",[]):
                assert "podSelector" in peer
                if "namespaceSelector" in peer:
                    assert name in ("frontend","backend")
                    assert peer["namespaceSelector"]["matchLabels"]["kubernetes.io/metadata.name"] == "kube-system"

    mqtt = index["Deployment", "mqtt"]["spec"]["template"]["spec"]
    broker = mqtt["containers"][0]
    volumes = {v["name"]: v for v in mqtt["volumes"]}
    assert volumes["runtime"]["emptyDir"]["medium"] == "Memory"
    mounts = {m["name"]: m for m in broker["volumeMounts"]}
    assert mounts["config"] == dict(name="config", mountPath="/mosquitto/config/mosquitto.conf",
                                    subPath="mosquitto.conf", readOnly=True)
    assert mounts["runtime"]["mountPath"] == "/mosquitto/runtime"
    startup = broker["command"][-1]
    config = index["ConfigMap", volumes["config"]["configMap"]["name"]]["data"]["mosquitto.conf"]
    assert "password_file /mosquitto/runtime/private/passwords" in config
    assert "allow_anonymous false" in config
    assert "unset MQTT_PASSWORD" in startup and "mosquitto_passwd -U passwords" in startup
    subprocess.run(["sh", "-n", "-c", startup], check=True)
    print(ns, len(docs), "ressources validées")
