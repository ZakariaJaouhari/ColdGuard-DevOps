import base64
import json
import os
import unittest
from unittest.mock import patch
import oidc
from release import Release, image, HISTORY, APPS

OLD = "a"*40
NEW = "b"*40


class Fake(Release):
    def __init__(self):
        super().__init__("recette", "https://example.test")
        self.live = {a:image(a, OLD) for a in APPS}
        self.history = {}
        self.smokes = 0
        self.fail_at = 0
        self.fail_frontend = False

    def kube(self, verb, kind, *args):
        if kind == "pods":
            return json.dumps({"items":[{"spec":{"containers":[{"image":self.live["frontend"]}]},
                "status":{"containerStatuses":[{"state":{"waiting":{"reason":"ErrImagePull"}}}]}}]})
        app = args[0]
        if verb == "get":
            return json.dumps({"spec":{"template":{"spec":{"containers":[{"name":app,"image":self.live[app]}]}}},
                "metadata":{"generation":1, "annotations":{HISTORY:self.history.get(app)}},
                "status":{"observedGeneration":1,"replicas":1,"updatedReplicas":1,"availableReplicas":1}})
        if verb != "patch":
            raise AssertionError(verb)
        operations = json.loads(args[-1])
        if self.fail_frontend and app == "frontend":
            raise RuntimeError("patch refusé")
        self.live[app] = operations[1]["value"]
        self.history[app] = operations[-1].get("value")

    def smoke(self):
        self.smokes += 1
        if self.smokes == self.fail_at:
            raise RuntimeError("smoke")


class Tests(unittest.TestCase):
    def setUp(self):
        self.r = Fake()
        self.initial = self.r.live.copy()
        self.summary = patch("release.report").start()
        self.addCleanup(patch.stopall)

    def test_promotion_noop_and_manual_rollback(self):
        self.r.run("deploy", NEW)
        self.assertEqual(self.r.live, {a:image(a,NEW) for a in APPS})
        self.r.run("deploy", NEW)
        self.assertEqual(self.r.history, self.initial)
        self.r.run("rollback")
        self.assertEqual(self.r.live, self.initial)

    def test_smoke_failure_restores_both_and_fails(self):
        self.r.fail_at = 2
        with self.assertRaisesRegex(RuntimeError,"smoke"):
            self.r.run("deploy", NEW)
        self.assertEqual(self.r.live, self.initial)
        self.assertEqual(self.r.smokes, 3)

    def test_partial_deploy(self):
        self.r.fail_frontend = True
        with self.assertRaisesRegex(RuntimeError,"patch"):
            self.r.run("deploy", NEW)
        self.assertEqual(self.r.live, self.initial)

    def test_rehearsal(self):
        self.r.lab = True
        self.r.run("demo")
        self.assertEqual(self.r.live, self.initial)
        self.assertIn("Rollback", self.summary.call_args.args[0])

    def test_too_slow_fails(self):
        self.r.lab = True
        with patch("release.time.monotonic", side_effect=[0, 10, 311]):
            with self.assertRaises(TimeoutError):
                self.r.run("demo")

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            self.r.run("deploy","latest")
        with self.assertRaises(ValueError):
            self.r.run("rollback")
        with self.assertRaises(ValueError):
            Release("prod","https://recette.coldguard.test:18443",True)
        self.assertEqual(self.r.live,self.initial)

    def test_credentials(self):
        ca = base64.b64encode(b"-----BEGIN CERTIFICATE-----").decode()
        with patch.dict(os.environ, CLUSTER="https://test.cluster",CA=ca):
            data = oidc.config()
            self.assertNotIn("token",data["users"][0]["user"])
            self.assertNotIn("insecure-skip-tls-verify",data["clusters"][0]["cluster"])
        with patch.dict(os.environ, CLUSTER="http://test.cluster",CA=ca):
            with self.assertRaises(ValueError):
                oidc.config()

    def test_http_checks(self):
        with patch.object(self.r,"cmd",side_effect=['<div id="root">','401']):
            Release.smoke(self.r)
        with patch.object(self.r,"cmd",side_effect=['<div id="root">','200']*6), patch("release.time.sleep"):
            with self.assertRaises(RuntimeError):
                Release.smoke(self.r)
