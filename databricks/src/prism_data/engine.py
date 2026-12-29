"""Run one SQL statement, on local Spark or on a Databricks SQL warehouse.

This is the only part that differs between the two. Everything else is SQL.
"""

import json
import os
import subprocess
import time


class LocalEngine:
    """Spark with Delta on this computer. Schemas live in Spark's own catalog."""

    def __init__(self, warehouse_dir: str):
        from delta import configure_spark_with_delta_pip
        from pyspark.sql import SparkSession

        os.environ.setdefault("SPARK_LOCAL_IP", "127.0.0.1")
        builder = (
            SparkSession.builder.master("local[2]").appName("prism_data")
            .config("spark.sql.extensions", "io.delta.sql.DeltaSparkSessionExtension")
            .config("spark.sql.catalog.spark_catalog", "org.apache.spark.sql.delta.catalog.DeltaCatalog")
            .config("spark.sql.warehouse.dir", warehouse_dir)
            .config("spark.sql.shuffle.partitions", "4")
            .config("spark.sql.session.timeZone", "UTC")
            .config("spark.sql.parquet.outputTimestampType", "TIMESTAMP_MICROS")   # exports keep the time zone
            .config("spark.ui.enabled", "false")
            .config("spark.ui.showConsoleProgress", "false")
            .config("spark.driver.host", "127.0.0.1")
            .config("spark.driver.bindAddress", "127.0.0.1")
        )
        self.spark = configure_spark_with_delta_pip(builder).getOrCreate()
        self.spark.sparkContext.setLogLevel("ERROR")

    def schema(self, name: str) -> str:
        return name

    def run(self, statement: str) -> list[list]:
        return [list(row) for row in self.spark.sql(statement).collect()]

    def close(self) -> None:
        self.spark.stop()


class DatabricksEngine:
    """A SQL warehouse, through the Databricks command line (which holds the sign-in)."""

    def __init__(self, catalog: str, profile: str, warehouse_id: str):
        self.catalog, self.profile, self.warehouse_id = catalog, profile, warehouse_id

    def schema(self, name: str) -> str:
        return f"{self.catalog}.{name}"

    def _api(self, *args: str, body: str | None = None) -> dict:
        """`body` goes in on standard input: Linux and Windows cap the length of a command line argument."""
        sent = [] if body is None else ["--json", "@-"]
        done = subprocess.run(["databricks", "api", *args, *sent, "--profile", self.profile], input=body,
                              capture_output=True, text=True, encoding="utf-8")
        if done.returncode:
            raise RuntimeError(done.stderr.strip()[:500])
        return json.loads(done.stdout)

    def run(self, statement: str) -> list[list]:
        body = {"warehouse_id": self.warehouse_id, "statement": statement, "wait_timeout": "50s"}
        answer = self._api("post", "/api/2.0/sql/statements", body=json.dumps(body))
        while answer["status"]["state"] in ("PENDING", "RUNNING"):
            time.sleep(3)
            answer = self._api("get", f"/api/2.0/sql/statements/{answer['statement_id']}")
        if answer["status"]["state"] != "SUCCEEDED":
            raise RuntimeError(answer["status"].get("error", {}).get("message", answer["status"]["state"])[:500])
        return answer.get("result", {}).get("data_array") or []

    def close(self) -> None:
        pass
