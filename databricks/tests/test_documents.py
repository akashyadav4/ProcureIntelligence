"""Reading documents and loading them, without Spark or a network."""

import json
import tempfile
import unittest
from pathlib import Path

from prism_data import load
from prism_data.connectors import documents


class DocumentsTest(unittest.TestCase):
    def test_closing_date_of_loans_and_credits(self):
        """Loan lines as four public progress reports print them."""
        for text, expected in (
            ("IDA-60290 Effective 26-Apr-2017 21-Jun-2017 09-Mar-2018 31-Oct-2022 31-Oct-2026", ("2022-10-31", "2026-10-31")),
            ("IBRD-90380 Effective 30-Jan-2020 27-Apr-2021 12-May-2021 30-Sep-2025 31-Jan-2027\n"
             "TF-C8007 Effective 31-Jul-2025 01-Aug-2025 01-Aug-2025 31-Jan-2028 31-Jan-2028", ("2025-09-30", "2027-01-31")),
            ("IBRD-83420 Closed 13-Mar-2014 23-May-2014 20-Nov-2014 30-Sep-2019 31-Oct-2022\n"
             "IBRD-93890 Effective 20-May-2022 09-Jun-2022 30-Nov-2022 31-Dec-2025 30-Jun-2026", ("2025-12-31", "2026-06-30")),
            ("IBRD-12345 Not Effective 30-Jan-2020", None)):
            self.assertEqual(documents.closing_dates(text), expected)

    def test_saving_one_project_keeps_the_others(self):
        path = Path(tempfile.mkdtemp()) / "x.jsonl"
        row = lambda pid, v: {"source": "s", "source_ref": f"{pid}:1", "body": {"project_id": pid, "v": v}}  # noqa: E731
        documents.save(path, ["P1", "P2"], [row("P1", 1), row("P2", 1)])
        documents.save(path, ["P2"], [row("P2", 2)])
        found = [json.loads(line)["body"] for line in path.read_text().splitlines()]
        self.assertEqual(found, [{"project_id": "P1", "v": 1}, {"project_id": "P2", "v": 2}])

    def test_batches_are_small_and_lose_nothing(self):
        values = ["x" * 60_000 + str(n) for n in range(20)] + ["é" * 300_000]
        found = load.batches(values)
        self.assertEqual([v for b in found for v in b], values)
        self.assertTrue(all(len(b) == 1 or sum(map(len, b)) <= load.BATCH_CHARACTERS for b in found))


if __name__ == "__main__":
    unittest.main()
