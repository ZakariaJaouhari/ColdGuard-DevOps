"""Reject incomplete scan reports and CRITICAL vulnerabilities before publication."""
import json
import sys


def check(report):
    if report.get("SchemaVersion") != 2 or not report.get("Results"):
        raise ValueError("Rapport Trivy absent ou incomplet")
    critical = []
    for target in report["Results"]:
        for vuln in target.get("Vulnerabilities", []):
            if vuln["Severity"].upper() == "CRITICAL":
                critical.append(" ".join([
                    vuln["VulnerabilityID"], vuln.get("PkgName", "?"),
                    vuln.get("InstalledVersion", "?"), "correctif",
                    vuln.get("FixedVersion") or "non indiqué",
                ]))
    if critical:
        raise ValueError("Publication bloquée : " + ", ".join(critical))


if __name__ == "__main__":
    with open(sys.argv[1]) as stream:
        check(json.load(stream))
