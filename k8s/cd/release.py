"""Versioned application releases only. Never change databases, PVCs or Secrets."""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from urllib.parse import urlsplit

APPS = ("backend", "frontend")
HISTORY = "coldguard.io/previous-image"
PREFIX = "ghcr.io/zakariajaouhari/coldguard-"


def image(app, sha):
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("SHA Git complet requis")
    return PREFIX + app + ":" + sha


def report(line):
    print(line, flush=True)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            print(line, file=out)


class Release:
    def __init__(self, ns, endpoint, lab=False):
        url = urlsplit(endpoint)
        if (url.scheme != "https" or not url.hostname or url.username or url.password
                or url.path or url.query or url.fragment):
            raise ValueError("Origine HTTPS attendue, sans chemin")
        self.lab = lab
        self.ns = ns
        self.endpoint = endpoint
        self.curl = ["curl", "-sS", "--max-time", "6"]
        if os.environ.get("SSM_TARGET") and not lab:
            if url.port not in (None, 443):
                raise ValueError("Le tunnel HTTPS attend le port 443")
            self.curl += ["--connect-to", f"{url.hostname}:443:127.0.0.1:18443"]
        if lab:
            if ns != "recette" or endpoint != "https://recette.coldguard.test:18443":
                raise ValueError("Démonstration limitée au laboratoire")
            self.curl += ["--cacert", os.environ["LAB_CA"], "--resolve",
                          "recette.coldguard.test:18443:127.0.0.1"]
        self.deadline = time.monotonic() + 240

    def cmd(self, *args):
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("Délai dépassé")
        return subprocess.check_output(args, text=True, timeout=min(left, 20)).strip()

    def kube(self, *args):
        return self.cmd("kubectl", "--request-timeout=12s", "-n", self.ns, *args)

    def read(self, app):
        return json.loads(self.kube("get", "deployment", app, "-o", "json"))

    @staticmethod
    def current(doc, app):
        c = doc["spec"]["template"]["spec"]["containers"][0]
        if c["name"] != app:
            raise ValueError("Conteneur inattendu")
        return c["image"]

    def patch(self, app, doc, target, history):
        ops = [{"op": "test", "path": "/metadata/generation", "value": doc["metadata"]["generation"]},
               {"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": target}]
        annotations = doc["metadata"].get("annotations", {})
        if not annotations:
            ops.append({"op": "add", "path": "/metadata/annotations", "value": {}})
        key = "/metadata/annotations/coldguard.io~1previous-image"
        if history:
            ops.append({"op": "add", "path": key, "value": history})
        elif HISTORY in annotations:
            ops.append({"op": "remove", "path": key})
        self.kube("patch", "deployment", app, "--type=json", "-p", json.dumps(ops))

    def wait(self, targets):
        for app, expected in targets.items():
            while True:
                doc = self.read(app)
                if self.current(doc, app) != expected:
                    raise RuntimeError("Changement concurrent " + app)
                status = doc.get("status", {})
                count = doc["spec"].get("replicas", 1)
                if (count > 0 and status.get("observedGeneration", 0) >= doc["metadata"]["generation"]
                        and all(status.get(k) == count for k in ("replicas", "updatedReplicas", "availableReplicas"))):
                    break
                if time.monotonic() >= self.deadline:
                    raise TimeoutError(app)
                time.sleep(3)

    def smoke(self):
        for attempt in range(6):
            try:
                page = self.cmd(*self.curl, "-f", self.endpoint + "/")
                code = self.cmd(*self.curl, "-o", "/dev/null", "-w", "%{http_code}",
                                self.endpoint + "/api/fridges")
                if 'id="root"' in page and code == "401":
                    return
            except subprocess.CalledProcessError:
                pass
            time.sleep(2)
        raise RuntimeError("Échec HTTPS, page React ou API protégée")

    def run(self, action, sha=""):
        if action == "demo" and not self.lab:
            raise ValueError("Démonstration hors laboratoire interdite")
        docs = {a: self.read(a) for a in APPS}
        old = {a: self.current(docs[a], a) for a in APPS}
        previous = {a: docs[a]["metadata"].get("annotations", {}).get(HISTORY) for a in APPS}
        for app in APPS:
            if image(app, old[app].split(":")[-1]) != old[app]:
                raise ValueError("Image initiale inattendue")
        if action == "rollback":
            for app in APPS:
                if not previous[app] or image(app, previous[app].split(":")[-1]) != previous[app]:
                    raise ValueError("Historique absent ou invalide")
            target = previous
        elif action == "demo":
            target = dict(old, frontend=PREFIX + "frontend:rollback-test-missing")
        else:
            target = {a: image(a, sha) for a in APPS}
        if action != "rollback":
            self.wait(old)
            self.smoke()
        if target == old:
            if action == "rollback":
                self.wait(old)
                self.smoke()
            report("Images déjà en place, tests HTTPS réussis.")
            return
        start = time.monotonic()
        self.deadline = start + (270 if action == "rollback" else 240)
        injected = False
        try:
            for app in APPS:
                self.patch(app, docs[app], target[app], old[app])
            if action == "demo":
                doc = self.read("frontend")
                if self.current(doc, "frontend") != target["frontend"]:
                    raise RuntimeError("Injection non confirmée")
                # Require a real failed pull before counting the rehearsal.
                self.deadline = start + 90
                while True:
                    pods = json.loads(self.kube("get", "pods", "-l", "app=frontend", "-o", "json"))
                    if any(p["spec"]["containers"][0]["image"] == target["frontend"] and
                           any(c.get("state", {}).get("waiting", {}).get("reason") in
                               ("ErrImagePull", "ImagePullBackOff") for c in p.get("status", {}).get("containerStatuses", []))
                           for p in pods["items"]):
                        injected = True
                        raise RuntimeError("Échec de téléchargement observé")
                    time.sleep(2)
            self.wait(target)
            self.smoke()
        except Exception as error:
            since = time.monotonic()
            self.deadline = since + 270
            report(f"Échec sur {self.ns} ({type(error).__name__}), retour aux images précédentes.")
            for app in APPS:
                doc = self.read(app)
                live = self.current(doc, app)
                if live == target[app]:
                    self.patch(app, doc, old[app], previous[app])
                elif live != old[app]:
                    raise RuntimeError("Rollback interrompu, changement concurrent " + app)
            self.wait(old)
            self.smoke()
            duration = time.monotonic() - since
            report(f"Rollback {self.ns} vérifié en {duration:.1f} s, HTTPS et API OK. Images {old}")
            if duration >= 300:
                raise TimeoutError("Rollback supérieur ou égal à cinq minutes") from error
            if not injected:
                raise
            return
        duration = time.monotonic() - start
        if action == "rollback" and duration >= 300:
            raise TimeoutError("Rollback supérieur ou égal à cinq minutes")
        report(f"{action} {self.ns} validé en {duration:.1f} s. Images {target}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["deploy", "rollback", "demo"])
    parser.add_argument("namespace", choices=["recette", "prod"])
    parser.add_argument("origin")
    parser.add_argument("--sha", default="")
    args = parser.parse_args()
    Release(args.namespace, args.origin, args.action == "demo").run(args.action, args.sha)
