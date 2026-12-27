"""Validate the K3s configuration embedded in cloud-init."""
from pathlib import Path
import yaml

script = Path(__file__).with_name("install.sh").read_text()
config = yaml.safe_load(script.split("<<'CONFIG'\n", 1)[1].split("\nCONFIG\n", 1)[0])
args = config["kube-apiserver-arg"]
if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
    raise ValueError("Chaque argument kube-apiserver-arg doit être une chaîne YAML")
if "oidc-username-prefix=github:" not in args:
    raise ValueError("Préfixe OIDC incompatible avec les RoleBindings")
print("Configuration YAML K3s valide")

root = Path(__file__).resolve().parents[2]
subject = "repo:ZakariaJaouhari@133804406/ColdGuard-DevOps@1511708458:environment:"
trust = (root / "infra/k3s/tunnel.tf").read_text()
if subject + "${ns}" not in trust:
    raise ValueError("Sujet OIDC IAM incompatible avec le dépôt")
for ns in ("recette", "prod"):
    binding = yaml.safe_load((root / "k8s/cd" / f"{ns}.yaml").read_text())
    expected = [{"kind": "User", "apiGroup": "rbac.authorization.k8s.io",
                 "name": "github:" + subject + ns}]
    if binding["metadata"]["namespace"] != ns or binding["subjects"] != expected:
        raise ValueError(f"Sujet OIDC incorrect pour {ns}")
print("Sujets OIDC IAM et Kubernetes cohérents")
