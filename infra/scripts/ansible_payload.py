"""Package only the reviewed playbook files for AWS-RunShellScript."""
import base64
import io
import json
from pathlib import Path
import tarfile


def payload():
    root = Path(__file__).resolve().parent.parent / "ansible"
    files = ["inventory.yml", "site.yml", "run.sh", "roles/acces/tasks/fichiers.yml"]
    files.extend(f"roles/{role}/tasks/main.yml" for role in ("systeme", "conteneurs", "acces"))
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as archive:
        for name in files:
            if not (root / name).is_file() or (root / name).is_symlink():
                raise ValueError(name)
            archive.add(root / name, arcname=name, recursive=False)
    encoded = base64.b64encode(buf.getvalue()).decode()
    return {"executionTimeout": ["1200"], "commands": [
        "set -eu", "umask 077", "cloud-init status --wait",
        "test -f /var/lib/coldguard-ready", "mountpoint -q /var/lib/docker",
        "work=$(mktemp -d /var/tmp/coldguard.XXXXXXXX)",
        """trap 'rm -rf "$work"' EXIT""", 'cd "$work"',
        f"echo {encoded} | base64 -d | tar -xz", "bash run.sh",
    ]}


if __name__ == "__main__":
    print(json.dumps(payload()))
