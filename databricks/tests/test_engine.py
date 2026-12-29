import json
import subprocess
import unittest
from unittest import mock

from prism_data.engine import DatabricksEngine


class Statement(unittest.TestCase):
    def test_is_not_passed_on_the_command_line(self):
        """Linux and Windows refuse a long argument, so a large statement must go in on standard input."""
        statement = "SELECT '" + "x" * 250_000 + "'"
        answer = subprocess.CompletedProcess([], 0, stdout=json.dumps({"status": {"state": "SUCCEEDED"}}))
        with mock.patch("subprocess.run", return_value=answer) as run:
            DatabricksEngine("catalog", "profile", "warehouse").run(statement)
        self.assertLess(max(len(part) for part in run.call_args.args[0]), 100)
        self.assertEqual(json.loads(run.call_args.kwargs["input"])["statement"], statement)
