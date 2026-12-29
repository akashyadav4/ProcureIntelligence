# PRISM data pipeline (Databricks)

Bronze, silver, gold and ops tables from the public data model, loaded by SQL that runs on local Spark and on a
Databricks SQL warehouse. This first part covers country, project, sector, financing and location, shown with one
project: **P156634** (Water and Sanitation Development Project, Kenya).

## What is here

| Folder | Holds |
|---|---|
| `config/` | Load order and sources (`pipeline.json`), and an example of the settings each machine keeps |
| `tables/` | One `CREATE TABLE` per table: bronze, silver, gold, ops |
| `src/prism_data/connectors/` | Fetches the sample from the World Bank's public APIs |
| `src/prism_data/silver/` | One `MERGE` per table, from bronze to silver |
| `src/prism_data/gold/` | One statement per table the backend reads, rebuilt from silver |
| `src/prism_data/checks/` | Keys, links and allowed values, checked after every load |
| `tests/sample/` | The sample rows. Real public data for P156634 |

## Run it on your computer

Needs Java 17 and Python 3.11 or newer.

```sh
python3 -m venv .venv
.venv/bin/pip install "pyspark==4.2.0" "delta-spark==4.5.0"
export JAVA_HOME=...            # your Java 17
PYTHONPATH=src .venv/bin/python -m prism_data.run --target local
PYTHONPATH=src .venv/bin/python -m unittest discover tests
```

## Run it in Databricks

Sign in once with the Databricks command line, copy `config/settings.example.json` to
`config/settings.local.json` (not committed) and fill in your catalog, profile and SQL warehouse ID. Then:

```sh
PYTHONPATH=src python3 -m prism_data.run --target databricks
```

Add `--create-catalog` if the catalog does not exist yet. A rerun adds no duplicate rows.

## Feed the backend locally

```sh
PYTHONPATH=src python -m prism_data.run --target local --export-gold /tmp/prism_gold
cd .. && python run.py sync --parquet /tmp/prism_gold && python run.py up
```

## Refresh the document data

Procurement plans, progress reports and restructuring papers are PDFs. This reads them, and the monthly loan balances,
into `document_facts.jsonl` and `loan_history.jsonl`. It needs `pdfplumber` and a folder outside the repository for the
downloads.

```sh
PYTHONPATH=src python -m prism_data.connectors.documents tests/sample P156634 --cache /path/to/folder
```

Name several projects to read them in one run. Rows of other projects already in the files are kept. Every published plan
is kept too (`plan_version`, `plan_activity_obs`, `plan_milestone_obs`); gold shows the newest line of each activity.

`connectors/site_facts.json` holds statements about physical progress that a person picked from those documents. The run
stops if a quote is not found word for word in its document. Add new statements there after each new report.
`connectors/agency_areas.json` lists the area an agency serves, by country. An agency that is not listed is related to a
place only when a description names the place.

## Not done yet

- Locations come from the v3 projects API as published: they are approximate, and some may be misplaced.
- Bids. Plans, documents, ratings and indicators are loaded for the sample project only.
- Permissions and masking of individuals' names.
- Deployment as jobs (asset bundle). Runs are by hand for now.
- Loans are loaded only for projects already loaded; `effective_date` is empty because the API does not give it.

## Procurement tables

Notices and contract awards build notices, contracts, suppliers and packages (joined by the procurement reference; links
are suggestions). Project teams are our addition to the data model; themes follow data model v2. Procurement plans,
with their planned dates, come from the document data above.

The fetcher drops contact details, notice text and the names of individuals, and replaces team lead names with made-up
ones unless `--with-team-names` is given. Never commit data fetched with that option.
