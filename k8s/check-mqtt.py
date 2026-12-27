"""Exercise the rendered broker command with Docker before launching K3s."""
from pathlib import Path
import secrets
import subprocess
import tempfile
import yaml

root = Path(__file__).resolve().parent
docs = list(yaml.safe_load_all(subprocess.check_output(["kubectl", "kustomize", str(root / "dev")])))
pod = next(x for x in docs if x["kind"] == "Deployment" and
           x["metadata"]["name"] == "mqtt")["spec"]["template"]["spec"]
broker = pod["containers"][0]
cfg = next(x["data"]["mosquitto.conf"] for x in docs if x["kind"] == "ConfigMap"
           and "mosquitto.conf" in x["data"])
cmd = list(broker["command"])
# Keep the real broker in the foreground until an authenticated publish succeeds.
cmd[-1] = cmd[-1].replace('exec mosquitto -c "$config"', '''
mosquitto -c "$config" &
pid=$!
for i in 1 2 3 4 5; do
  sleep 1
  kill -0 "$pid"
  if mosquitto_pub -h 127.0.0.1 -u coldguard -P "$test_password" -t health -q 1 -m ok; then
    kill "$pid"
    wait "$pid"
    exit 0
  fi
done
exit 1
''')
cmd[-1] = 'test_password="$MQTT_PASSWORD"\n' + cmd[-1]
with tempfile.TemporaryDirectory() as tmp:
    config = Path(tmp) / "mosquitto.conf"
    config.write_text(cfg)
    config.chmod(0o644)
    result = subprocess.run(["docker", "run", "--rm", "--network=none", "--user=1883:1883",
                    "--cap-drop=ALL", "--security-opt=no-new-privileges",
                    "--tmpfs=/mosquitto/runtime:uid=1883,gid=1883,mode=0770",
                    "-v", f"{config}:/mosquitto/config/mosquitto.conf:ro",
                    "-e", "MQTT_PASSWORD=" + secrets.token_hex(32),
                    "--entrypoint", cmd[0], broker["image"], *cmd[1:]], timeout=120)
    raise SystemExit(result.returncode)
