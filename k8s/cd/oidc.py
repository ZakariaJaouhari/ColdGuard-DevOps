"""kubectl exec credential plugin. Only the public CA is stored in kubeconfig."""
import base64
import datetime
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def config():
    server = os.environ["CLUSTER"]
    url = urlsplit(server)
    ca = os.environ["CA"]
    if (url.scheme != "https" or not url.hostname or url.username or url.password or
            url.query or url.fragment or url.path not in ("", "/") or
            b"BEGIN CERTIFICATE" not in base64.b64decode(ca, validate=True)):
        raise ValueError("Serveur HTTPS et CA du cluster requis")
    return {"apiVersion": "v1", "kind": "Config", "current-context": "cd",
            "clusters": [{"name": "k3s", "cluster": {"server": server, "certificate-authority-data": ca}}],
            "contexts": [{"name": "cd", "context": {"cluster": "k3s", "user": "github"}}],
            "users": [{"name": "github", "user": {"exec": {
                "apiVersion": "client.authentication.k8s.io/v1", "interactiveMode": "Never",
                "command": sys.executable, "args": [str(Path(__file__).resolve()), "token"]}}}]}


def credential():
    endpoint = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    req = Request(endpoint + ("&" if "?" in endpoint else "?") + "audience=coldguard-k3s",
                  headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urlopen(req, timeout=8) as response:
        token = json.load(response)["value"]
    claims = json.loads(base64.urlsafe_b64decode(token.split(".")[1] + "==="))
    expiry = datetime.datetime.fromtimestamp(claims["exp"], datetime.timezone.utc)
    return {"apiVersion": "client.authentication.k8s.io/v1", "kind": "ExecCredential",
            "status": {"token": token, "expirationTimestamp": expiry.strftime("%Y-%m-%dT%H:%M:%SZ")}}


if __name__ == "__main__":
    print(json.dumps({"config": config, "token": credential}[sys.argv[1]]()))
