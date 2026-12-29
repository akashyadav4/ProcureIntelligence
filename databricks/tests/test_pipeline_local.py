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

    def test_1f_every_plan_version_is_kept(self):
        counts = run.counts(self.engine)
        self.assertGreater(counts["silver.plan_activity_obs"], counts["gold.plan_activity"])
        self.assertEqual(self.rows("SELECT count(*) FROM gold.plan_activity g JOIN silver.plan_activity_obs o "
                                   "ON o.project_id = g.project_id AND o.activity_ref = g.activity_ref "
                                   "WHERE o.plan_date > g.plan_date"), [[0]])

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
        self.assertEqual(after.pop("ops.source_load"), counts.pop("ops.source_load") + 8)  # each load is recorded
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

    def test_3b_a_newer_document_replaces_the_older_one(self):
        """New plans and papers arrive with new ids, while bronze keeps the rows of the old ones."""
        folder = Path(tempfile.mkdtemp(prefix="prism_newer_"))
        self.addCleanup(shutil.rmtree, folder)
        rows = [json.loads(line) for line in (SAMPLE / "document_facts.jsonl").read_text().splitlines()]
        kind = lambda name: [r for r in rows if r["body"]["kind"] == name]  # noqa: E731
        plan = next(r for r in kind("plan_activity") if len(r["body"]["milestones"]) > 2)
        ref, activities = plan["body"]["activity_ref"], run.counts(self.engine)["gold.plan_activity"]
        new = []

        def add(row, doc, **changes):
            new.append({**row, "source_ref": f"P156634:{doc}:{row['body']['kind']}:{len(new) + 1}",
                        "body": {**row["body"], "doc_id": doc, **changes}})
        for doc in ("newer-plan", "newer-paper", "older-plan", "same-report"):
            add(kind("document")[0], doc)
        add(plan, "newer-plan", plan_date="2027-01-15", status="Terminated")
        add(plan, "older-plan", plan_date="2019-01-15", status="Under Review")
        for year in kind("disbursement_plan"):
            add(year, "newer-paper", reported_on="2027-02-01", revised_usd=1.0)
        for fact in kind("result_indicator") + kind("project_rating"):
            if fact["body"]["report_no"] == 20:
                add(fact, "same-report", reported_on="2027-03-01")
        (folder / "document_facts.jsonl").write_text("".join(json.dumps(r) + "\n" for r in new))
        run.load_bronze(self.engine, run.config()["bronze"], folder)
        run.build_silver(self.engine)
        run.build_gold(self.engine)
        self.assertEqual([c for c in run.check(self.engine) if c[1] == "error" and c[2]], [])
        self.assertEqual(self.rows(f"SELECT status, doc_id FROM gold.plan_activity WHERE activity_ref = '{ref}'"),
                         [["Terminated", "newer-plan"]])
        self.assertEqual(self.rows(f"SELECT DISTINCT doc_id FROM gold.plan_milestone WHERE activity_ref = '{ref}'"), [["newer-plan"]])
        self.assertEqual(run.counts(self.engine)["gold.plan_activity"], activities)
        self.assertEqual(self.rows("SELECT DISTINCT doc_id, revised_usd FROM gold.disbursement_plan"), [["newer-paper", 1.0]])
        self.assertEqual(self.rows("SELECT DISTINCT doc_id FROM gold.result_indicator WHERE report_no = 20"), [["same-report"]])

    def test_3c_one_document_of_two_projects(self):
        row = json.loads((SAMPLE / "document_facts.jsonl").read_text().splitlines()[0])
        folder = Path(tempfile.mkdtemp(prefix="prism_shared_"))
        self.addCleanup(shutil.rmtree, folder)
        doc = row["body"]["doc_id"]
        row = {**row, "source_ref": f"P000001:{doc}:document:1", "body": {**row["body"], "project_id": "P000001"}}
        (folder / "document_facts.jsonl").write_text(json.dumps(row) + "\n")
        run.load_bronze(self.engine, run.config()["bronze"], folder)
        run.build_silver(self.engine)
        self.assertEqual(self.rows(f"SELECT count(*) FROM silver.document WHERE doc_id = '{doc}'"), [[2]])

    def test_4_checks_notice_a_bad_row(self):
        self.engine.run("UPDATE silver.project SET status = 'Unknown', country_code = 'ZZ' WHERE project_id = 'P156634'")
        failed = {c[0] for c in run.check(self.engine) if c[2]}
        self.assertIn("project.status is an allowed value", failed)
        self.assertIn("project.country_code exists in country", failed)


if __name__ == "__main__":
    unittest.main()
