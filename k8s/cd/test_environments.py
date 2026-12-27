import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import environments
from release import Release


class TestActivation(unittest.TestCase):
    def test_incomplete_prod(self):
        self.assertEqual(len(environments.check_policy("prod", {})), 2)

    def test_protected_prod(self):
        doc = {"deployment_branch_policy":{"custom_branch_policies":True},
               "protection_rules":[{"type":"required_reviewers","reviewers":[{"id":1}]}]}
        self.assertFalse(environments.check_policy("prod", doc))

    def test_no_overwrite(self):
        with patch("environments.api", return_value={"variables":[]}) as fake:
            status = environments.audit(True,123)
            self.assertTrue(status["prod"])
            self.assertTrue(all(len(c.args) == 1 for c in fake.call_args_list))

    def test_tunnel_preserves_hostname(self):
        with patch.dict(os.environ, SSM_TARGET="i-"+"a"*17):
            r = Release("recette","https://recette.example.org")
            self.assertIn("recette.example.org:443:127.0.0.1:18443", r.curl)
            self.assertNotIn("-k",r.curl)
            with self.assertRaises(ValueError):
                Release("prod","https://prod.example.org:8080")

    def test_session_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            binary = Path(directory)/"aws"
            binary.write_text("""#!/bin/bash
echo "Port ${!#} opened" | sed 's/portNumber=.*localPortNumber=//'
exec sleep 15
""")
            binary.chmod(0o700)
            cfg = Path(directory)/"config"
            cfg.touch()
            env = dict(os.environ, PATH=directory+":"+os.environ["PATH"],
                       SSM_TARGET="i-"+"a"*17, KUBECONFIG=str(cfg), CLUSTER="https://127.0.0.1:16443")
            script = Path(__file__).with_name("tunnels.sh")
            subprocess.run(["bash","-euc",'source "$1"; test "${#tunnel_pids[@]}" = 2',"test",str(script)],
                           env=env,check=True,timeout=10)
            self.assertFalse(cfg.exists())
