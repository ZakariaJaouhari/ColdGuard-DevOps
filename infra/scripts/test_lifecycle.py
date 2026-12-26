"""Offline orchestration tests. Both external commands are stand-ins."""
import os
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import unittest


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.trace = self.root / "trace"
        self.trace.touch()
        self.env = {
            "PATH": str(self.root) + os.pathsep + os.environ["PATH"],
            "TRACE": str(self.trace), "AWS_TEST_ACCOUNT_ID": "123456789012",
        }
        self.stub("aws", """
case "$1 $2" in
  "sts get-caller-identity") echo 123456789012 ;;
  "ssm describe-instance-information") echo Online ;;
  "ssm list-command-invocations") echo "${RESULT:-Success}" ;;
  "ssm send-command") echo command-id ;;
  "ec2 describe-instances") echo "${TARGET:-simulated-id}" ;;
  "ssm get-command-invocation") ;;
  "ec2 wait"|"s3api head-bucket") ;;
  *) exit 12 ;;
esac
""")
        self.stub("terraform", """
echo "$@" >> "$TRACE"
case "$1" in
  show) echo '{"resource_changes":[]}' ;;
  output) echo simulated-id ;;
  init|validate|plan|apply) ;;
  *) exit 13 ;;
esac
""")

    def stub(self, name, body):
        path = self.root / name
        path.write_text("#!/bin/bash\nset -eu\n" + body)
        path.chmod(0o700)

    def execute(self, *args):
        script = Path(__file__).with_name("test-env.sh")
        return run(["bash", str(script), *args], env=self.env, capture_output=True, text=True)

    def test_recreate_runs_two_saved_plans(self):
        result = self.execute("recreate", "coldguard-test")
        self.assertEqual(result.returncode, 0, result.stderr)
        lines = self.trace.read_text().splitlines()
        self.assertEqual([line.split()[0] for line in lines],
                         ["init", "validate", "plan", "show", "apply", "plan", "show", "apply", "output", "output"])
        self.assertIn("-destroy", lines[2])
        self.assertNotIn("-destroy", lines[5])

    def test_plan_only(self):
        result = self.execute("plan")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("apply", self.trace.read_text())

    def test_wrong_account_and_missing_confirmation(self):
        self.assertNotEqual(self.execute("destroy").returncode, 0)
        self.env["AWS_TEST_ACCOUNT_ID"] = "111111111111"
        self.assertNotEqual(self.execute("recreate", "coldguard-test").returncode, 0)
        self.assertFalse(self.trace.read_text())

    def test_destroy_preview_never_applies(self):
        result = self.execute("plan-destroy")
        self.assertEqual(result.returncode, 0, result.stderr)
        lines = self.trace.read_text().splitlines()
        self.assertEqual([line.split()[0] for line in lines], ["init", "validate", "plan", "show"])
        self.assertIn("-destroy", lines[2])

    def test_configure_without_apply(self):
        result = self.execute("configure")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Ansible", result.stdout)
        self.assertNotIn("apply", self.trace.read_text())
        self.assertNotIn("plan", self.trace.read_text())

    def test_wrong_vm_rejected(self):
        self.env["TARGET"] = "None"
        self.assertNotEqual(self.execute("configure").returncode, 0)

    def test_failed_play_fails_pipeline(self):
        self.env["RESULT"] = "Failed"
        self.assertNotEqual(self.execute("configure").returncode, 0)
