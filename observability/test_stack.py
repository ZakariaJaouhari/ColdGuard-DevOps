import unittest
import json
import yaml
import render
import check


class Stack(unittest.TestCase):
    def test_namespace_scope(self):
        for names in [["dev"], render.APPS]:
            docs = render.build(names)["items"]
            index = {
                (d["kind"], d["metadata"].get("namespace"), d["metadata"]["name"]): d
                for d in docs
            }
            self.assertEqual(len(index), len(docs))
            self.assertEqual(
                set(names), {ns for kind, ns, name in index if kind == "RoleBinding"}
            )
            for ns in names:
                for target, src, port in [
                    ("backend", "prometheus", 9090),
                    ("frontend", "blackbox", 8080),
                ]:
                    rule = index["NetworkPolicy", ns, "metrics-" + target]["spec"][
                        "ingress"
                    ][0]
                    self.assertEqual(rule["from"], [render.peer(src)])
                    self.assertEqual(rule["ports"][0]["port"], port)
            for doc in docs:
                if doc["kind"] == "Service":
                    self.assertEqual(doc["spec"].get("type", "ClusterIP"), "ClusterIP")
                if doc["kind"] in ["Role", "ClusterRole"]:
                    for rule in doc["rules"]:
                        self.assertNotIn("secrets", rule["resources"])
                        self.assertLessEqual(
                            set(rule["verbs"]), {"get", "list", "watch"}
                        )
            data = index["ConfigMap", "monitoring", "alloy"]["data"]["config.alloy"]
            self.assertIn("names = " + json.dumps(names), data)

    def test_stack(self):
        docs = render.build(render.APPS, True)["items"]
        pods = [
            d["spec"]["template"]["spec"] for d in docs if d["kind"] == "Deployment"
        ]
        self.assertEqual(len(pods), 6)
        total = 0
        for pod in pods:
            c = pod["containers"][0]
            total += int(c["resources"]["requests"]["cpu"][:-1])
            self.assertTrue(pod["securityContext"]["runAsNonRoot"])
            self.assertNotIn(":latest", c["image"])
            self.assertEqual(
                {m["name"] for m in c["volumeMounts"]},
                {v["name"] for v in pod["volumes"]},
            )
        self.assertEqual(total, 115)
        for doc in docs:
            if doc["kind"] == "ConfigMap":
                for file, s in doc["data"].items():
                    if file.endswith((".yml", ".yaml", ".json")):
                        self.assertTrue(yaml.safe_load(s))
        self.assertNotIn("hooks.slack.com", json.dumps(docs))
        self.assertIn("api_url_file", json.dumps(docs))
        self.assertNotIn("api_url_file", json.dumps(render.build(["dev"])))
        self.assertEqual(len(render.dashboards()), 2)

    def test_performance_bounds(self):
        for val, op, target, result in [
            (None, "<", 0.01, "DONNÉES INSUFFISANTES"),
            (0.01, "<", 0.01, "ÉCHEC"),
            (0.99, ">=", 0.99, "OK"),
            (0.5, "<=", 0.5, "OK"),
            (0.501, "<=", 0.5, "ÉCHEC"),
        ]:
            self.assertEqual(check.verdict(val, op, target), result)

    def test_capacity(self):
        from capacity import units, request

        spec = dict(
            containers=[dict(resources=dict(requests=dict(cpu="250m")))] * 2,
            initContainers=[dict(resources=dict(requests=dict(cpu="300m")))],
        )
        self.assertEqual(request(spec, "cpu"), units("500m"))
        self.assertEqual(units("1Gi"), units("1024Mi"))
