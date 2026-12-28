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
| `tests/sample/` | The sample rows. Projects and loans are real public data; **locations are made up** |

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

## Not done yet

- Locations: the projects API returns none, so they need the World Bank's locations file.
- Gold views, notices, bids, contracts, plans, documents, ratings and indicators.
- Permissions and masking of individuals' names.
- Deployment as jobs (asset bundle). Runs are by hand for now.
- Loans are loaded only for projects already loaded; `effective_date` is empty because the API does not give it.

## Procurement tables

Notices and contract awards build notices, contracts, suppliers and packages (joined by the procurement reference; links
are suggestions). Project teams are our addition to the data model; themes follow data model v2. Procurement plans are not
loaded, so there are no planned milestone dates.

The fetcher drops contact details, notice text and the names of individuals, and replaces team lead names with made-up
ones unless `--with-team-names` is given. Never commit data fetched with that option.
