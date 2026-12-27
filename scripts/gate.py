"""Reject incomplete scan reports and CRITICAL vulnerabilities before publication."""
import json
import sys


def check(report):
    if report.get("SchemaVersion") != 2 or not report.get("Results"):
        raise ValueError("Rapport Trivy absent ou incomplet")
    for target in report["Results"]:
        for vuln in target.get("Vulnerabilities", []):
            if vuln["Severity"].upper() == "CRITICAL":
                raise ValueError("Publication bloquée : " + vuln["VulnerabilityID"])


if __name__ == "__main__":
    with open(sys.argv[1]) as stream:
        check(json.load(stream))
