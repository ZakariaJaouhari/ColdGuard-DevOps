import unittest

from check_plan import check


def plan(address="module.compute.aws_ebs_volume.data", stage="test", action="delete"):
    return {"resource_changes": [{
        "mode": "managed", "address": address, "type": "aws_ebs_volume",
        "change": {"actions": [action], "before": {"tags_all": {
            "Project": "ColdGuard", "Environment": stage
        }}}
    }]}


class TestPlan(unittest.TestCase):
    def test_create(self):
        check(plan(action="create"), "apply")

    def test_destroy_and_recreate(self):
        for operation in ("destroy", "recreate"):
            check(plan(), operation)

    def test_protected_environments(self):
        for stage in ("prod", "recette", ""):
            with self.assertRaises(ValueError):
                check(plan(stage=stage), "destroy")

    def test_excludes_bootstrap(self):
        with self.assertRaises(ValueError):
            check(plan(address="aws_s3_bucket.state"), "recreate")

    def test_no_implicit_replacement(self):
        item = plan()
        item["resource_changes"][0]["change"]["actions"] = ["delete", "create"]
        with self.assertRaises(ValueError):
            check(item, "apply")
