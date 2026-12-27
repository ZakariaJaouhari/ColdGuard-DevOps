import unittest
from pathlib import Path
import yaml
from gate import check


class Gate(unittest.TestCase):
    def test_scan(self):
        for report in ({}, {"SchemaVersion": 2, "Results": []}):
            with self.assertRaises(ValueError):
                check(report)
        finding = {"Severity": "HIGH", "VulnerabilityID": "TEST-001"}
        report = {"SchemaVersion": 2, "Results": [{"Vulnerabilities": [finding]}]}
        check(report)
        finding["Severity"] = "CRITICAL"
        with self.assertRaisesRegex(ValueError, "TEST-001"):
            check(report)

    def test_dependencies(self):
        path = Path(__file__).resolve().parents[1] / ".github/workflows/verification.yml"
        jobs = yaml.safe_load(path.read_text())["jobs"]
        self.assertEqual(set(jobs["publish"]["needs"]), {"backend", "frontend", "docker"})
        self.assertEqual(jobs["recette"]["needs"], "publish")
        for name in ("backend", "frontend", "docker", "publish", "recette"):
            job = jobs[name]
            self.assertFalse(job.get("continue-on-error"))
            self.assertNotRegex(job.get("if", ""), r"(always|failure|cancelled)\(")
        steps = jobs["docker"]["steps"]
        gate = next(i for i,s in enumerate(steps) if "scripts/gate.py" in s.get("run",""))
        self.assertFalse(steps[gate].get("continue-on-error"))
        self.assertNotIn("if", steps[gate])
        self.assertLess(gate, next(i for i,s in enumerate(steps) if "upload-artifact" in s.get("uses","")))
