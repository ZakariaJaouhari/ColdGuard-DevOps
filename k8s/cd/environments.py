"""Audit GitHub environments or create missing policies without relaxing existing ones."""
import argparse
import getpass
import json
import os
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen

REPO = "ZakariaJaouhari/ColdGuard-DevOps"
TARGETS = {"recette": {"develop", "release", "main"}, "prod": {"main"}}
REQUIRED = {"KUBE_SERVER", "KUBE_CA_B64", "COLDGUARD_URL"}


def api(path, method="GET", body=None, optional=False):
    headers = {"Authorization": "Bearer " + TOKEN, "Accept": "application/vnd.github+json",
               "Content-Type": "application/json"}
    data = None if body is None else json.dumps(body).encode()
    try:
        with urlopen(Request("https://api.github.com" + path, data, headers, method=method), timeout=15) as response:
            return json.loads(response.read() or b"{}")
    except HTTPError as exc:
        if optional and exc.code == 404:
            return None
        raise SystemExit(f"GitHub HTTP {exc.code} pour {method} {path}") from None


def check_policy(ns, config):
    issues = []
    if not (config.get("deployment_branch_policy") or {}).get("custom_branch_policies"):
        issues.append("sélection explicite des branches requise")
    if ns == "prod" and not any(r["type"] == "required_reviewers" and r.get("reviewers")
                                for r in config.get("protection_rules", [])):
        issues.append("approbateur obligatoire manquant")
    return issues


def audit(create=False, reviewer=None):
    repo = "/repos/" + REPO
    result = {}
    for ns, expected in TARGETS.items():
        path = repo + "/environments/" + ns
        config = api(path, optional=True)
        if config is None and create:
            payload = {"deployment_branch_policy":{"protected_branches":False, "custom_branch_policies":True}}
            if ns == "prod":
                if not reviewer:
                    raise ValueError("Approbateur requis")
                payload["reviewers"] = [{"type":"User", "id":reviewer}]
            config = api(path, "PUT", payload)
        if config is None:
            result[ns] = ["environnement absent"]
            continue
        issues = check_policy(ns, config)
        if not issues:
            policies = path + "/deployment-branch-policies"
            rules = api(policies + "?per_page=100")
            present = {p["name"] for p in rules["branch_policies"] if p.get("type","branch") == "branch"}
            if present - expected or rules["total_count"] != len(present):
                issues.append("règles supplémentaires, vérifier les branches et tags dans GitHub")
            elif create:
                for name in sorted(expected - present):
                    api(policies, "POST", {"name":name,"type":"branch"})
            elif expected != present:
                issues.append("branches manquantes " + ", ".join(sorted(expected - present)))
        variables = api(path + "/variables?per_page=100")["variables"]
        missing = REQUIRED - {v["name"] for v in variables if v.get("value")}
        if missing:
            issues.append("variables manquantes " + ", ".join(sorted(missing)))
        result[ns] = issues
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--create", metavar="LOGIN", help="créer les règles manquantes avec cet approbateur prod")
    args = parser.parse_args()
    TOKEN = os.getenv("GH_TOKEN") or getpass.getpass("Jeton GitHub local (saisie masquée) : ")
    reviewer = None
    if args.create:
        if not re.fullmatch("[A-Za-z0-9-]{1,39}", args.create):
            parser.error("Login GitHub incorrect")
        toggle = api("/repos/" + REPO + "/actions/variables/COLDGUARD_CD_ENABLED", optional=True)
        if toggle and toggle["value"].lower() == "true":
            parser.error("Désactiver le CD avant de modifier les protections")
        reviewer = api("/users/" + args.create)["id"]
        audit(True, reviewer)
    status = audit()
    for name, errors in status.items():
        print(name, ", ".join(errors) or "règles et variables présentes")
    raise SystemExit(int(any(status.values())))
