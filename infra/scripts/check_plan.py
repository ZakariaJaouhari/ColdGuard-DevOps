"""Restrict the lifecycle script to the disposable ColdGuard test stack."""
import json
import sys

ALLOWED = {
    "module.network.aws_vpc.this", "module.network.aws_subnet.this",
    "module.network.aws_internet_gateway.this", "module.network.aws_route_table.this",
    "module.network.aws_route_table_association.this", "module.network.aws_security_group.app",
    "module.network.aws_vpc_security_group_egress_rule.https",
    "module.compute.aws_instance.app", "module.compute.aws_ebs_volume.data",
    "module.compute.aws_volume_attachment.data",
}


def check(plan, mode):
    if mode not in ("plan", "apply", "destroy", "recreate"):
        raise ValueError("Mode inconnu")
    for item in plan["resource_changes"]:
        if item["mode"] == "data":
            continue
        address = item["address"]
        if address not in ALLOWED:
            raise ValueError(f"Ressource hors périmètre : {address}")
        change = item["change"]
        if "delete" not in change["actions"]:
            continue
        if mode not in ("destroy", "recreate"):
            raise ValueError("Remplacement destructif refusé en mode apply")
        if item["type"] not in ("aws_route_table_association", "aws_volume_attachment"):
            tags = change["before"].get("tags_all") or {}
            if tags.get("Environment") != "test" or tags.get("Project") != "ColdGuard":
                raise ValueError(f"Destruction hors test refusée : {address}")


if __name__ == "__main__":
    check(json.load(sys.stdin), sys.argv[1])
