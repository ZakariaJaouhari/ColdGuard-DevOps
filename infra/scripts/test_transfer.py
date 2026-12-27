import os
from pathlib import Path
import subprocess
import tempfile
import unittest


class TransferTest(unittest.TestCase):
    def test_round_trip_with_fake_docker(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            app = root / "app"
            (app / "docker").mkdir(parents=True)
            for name in ("compose.yaml", ".env", "docker/mosquitto.conf"):
                (app / name).write_text("fixture")
            source = Path(__file__).with_name("stack-transfer.sh").read_text()
            script = source.replace("/opt/coldguard", str(app)).replace("$EUID == 0 && ", "")
            for name, body in {
                "mountpoint": "exit 0",
                "curl": "exit 0",
                "docker": """case "$*" in
                  *mysqldump*) echo 'CREATE TABLE fixture (id INT);' ;;
                  *'exec mysql '*) cat > "$RESTORED" ;;
                esac"""
            }.items():
                path = root / name
                path.write_text("#!/bin/bash\n" + body)
                path.chmod(0o700)
            archive = root / "backup.tgz"
            restored = root / "restored.sql"

            def invoke(mode):
                return subprocess.run(["bash", "-c", script, "transfer", mode, str(archive)],
                    env={"PATH": tmp + ":" + os.environ["PATH"], "RESTORED": str(restored)},
                    capture_output=True, text=True)

            result = invoke("backup")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertNotEqual(invoke("backup").returncode, 0)
            self.assertNotEqual(invoke("restore").returncode, 0)
            app.rename(root / "old")
            result = invoke("restore")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(restored.read_text(), "CREATE TABLE fixture (id INT);\n")
            self.assertEqual((app / ".env").read_text(), "fixture")
            self.assertEqual((app / "docker/mosquitto.conf").stat().st_mode & 0o777, 0o644)
            self.assertEqual((app / ".env").stat().st_mode & 0o777, 0o600)
