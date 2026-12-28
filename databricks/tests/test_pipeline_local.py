"""The whole pipeline on local Spark, with the sample data.

    PYTHONPATH=src python -m unittest discover tests
"""

import json
import shutil
import tempfile
import unittest
from pathlib import Path

from prism_data import run
from prism_data.engine import LocalEngine

SAMPLE = Path(__file__).parent / "sample"


class PipelineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = LocalEngine(tempfile.mkdtemp(prefix="prism_test_"))
        run.create_tables(cls.engine)
        run.load_bronze(cls.engine, run.config()["bronze"], SAMPLE)
        run.build_silver(cls.engine)
        run.build_gold(cls.engine)

    @classmethod
    def tearDownClass(cls):
        cls.engine.close()

    def rows(self, statement):
        return [list(r) for r in self.engine.run(statement)]

    def test_1_loads_the_sample(self):
        counts = run.counts(self.engine)
        self.assertEqual(counts["silver.project"], 1)
        self.assertEqual(counts["silver.financing"], 2)
        self.assertEqual(counts["silver.location"], 18)
        self.assertEqual(counts["silver.project_sector"], 3)
        self.assertEqual(self.rows("SELECT sum(share_percent) = 100 FROM silver.project_sector"), [[True]])
        self.assertEqual(self.rows("SELECT count(*) FROM silver.project WHERE closing_date IS NULL"), [[0]])
        self.assertEqual(self.rows("SELECT count(*) FROM silver.financing WHERE balance_as_of IS NULL"), [[0]])

    def test_1b_gold_project_profile(self):
        self.assertEqual(self.rows("SELECT project_id, country_name, sector, commitment_usd FROM gold.project_profile"),
                         [["P156634", "Kenya", "Water Supply", 300000000.0]])

    def test_1c_procurement(self):
        counts = run.counts(self.engine)
        self.assertEqual(counts["silver.notice"], 399)
        self.assertEqual(counts["silver.award_obs"], 283)
        self.assertEqual(counts["silver.contract"], 259)
        self.assertGreater(counts["silver.package"], 100)
        self.assertEqual(counts["gold.package_view"], counts["silver.package"])
        self.assertEqual(counts["gold.contract_view"], 259)
        self.assertEqual(counts["gold.project_team"], 2)
        self.assertGreater(counts["gold.project_theme"], 3)
        self.assertEqual(counts["gold.location_view"], 18)
        self.assertEqual(self.rows("SELECT count(*) FROM silver.notice_obs WHERE published_on IS NULL"), [[0]])
        self.assertEqual(self.rows("SELECT count(*) FROM silver.contract WHERE signed_on IS NULL"), [[0]])

    def test_1e_documents(self):
        counts = run.counts(self.engine)
        self.assertEqual(counts["gold.plan_activity"], 286)
        self.assertEqual(counts["gold.site_progress"], 15)
        self.assertEqual(self.rows("SELECT count(DISTINCT report_no) FROM gold.project_rating"), [[20]])
        self.assertEqual(self.rows("SELECT CAST(max(new_closing_date) AS STRING) FROM gold.project_change"), [["2026-10-31"]])
        self.assertEqual(self.rows("SELECT count(*) FROM gold.plan_activity WHERE description IS NOT NULL "
                                   "AND method = 'Individual Consultant Selection'"), [[0]])

    def test_2_checks_pass(self):
        self.assertEqual([c for c in run.check(self.engine) if c[1] == "error" and c[2]], [])

    def test_3_a_second_run_changes_nothing(self):
        stamps = "SELECT project_id, _ingested_at, _row_hash FROM silver.project ORDER BY project_id"
        before, counts = self.rows(stamps), run.counts(self.engine)
        run.load_bronze(self.engine, run.config()["bronze"], SAMPLE)
        run.build_silver(self.engine)
        run.build_gold(self.engine)
        after = run.counts(self.engine)
        self.assertEqual(self.rows(stamps), before)
        self.assertEqual(after.pop("ops.source_load"), counts.pop("ops.source_load") + 7)  # each load is recorded
        self.assertEqual(after, counts)

    def test_1d_a_point_at_zero_zero_has_no_coordinates(self):
        folder = Path(tempfile.mkdtemp(prefix="prism_zero_"))
        shutil.copytree(SAMPLE, folder, dirs_exist_ok=True)
        row = json.loads((folder / "locations.jsonl").read_text().splitlines()[0])
        row["source_ref"] = "zero"
        row["body"].update({"GEO Loc ID": "zero", "GEO Loc Name": "MADE-UP zero", "GEO Latitude Number": "0",
                            "GEO Longitude Number": "0"})
        with (folder / "locations.jsonl").open("a") as f:
            f.write(json.dumps(row) + "\n")
        engine = LocalEngine(tempfile.mkdtemp(prefix="prism_test_"))
        self.addCleanup(shutil.rmtree, folder)
        run.create_tables(engine)
        run.load_bronze(engine, run.config()["bronze"], folder)
        run.build_silver(engine)
        found = engine.run("SELECT latitude, longitude FROM silver.location WHERE name = 'MADE-UP zero'")
        self.assertEqual([list(r) for r in found], [[None, None]])

    def test_4_checks_notice_a_bad_row(self):
        self.engine.run("UPDATE silver.project SET status = 'Unknown', country_code = 'ZZ' WHERE project_id = 'P156634'")
        failed = {c[0] for c in run.check(self.engine) if c[2]}
        self.assertIn("project.status is an allowed value", failed)
        self.assertIn("project.country_code exists in country", failed)


if __name__ == "__main__":
    unittest.main()
