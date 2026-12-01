# Settings profiles

One settings file per way of hosting the backend. Copy one, fill in the `<...>` values, load it as the container's environment, then check it:

    python -m procintel.core.doctor --profile azure

| File | For | Needs |
|---|---|---|
| `local.env.example` | one machine, DuckDB files in a folder | nothing |
| `compose.env.example` | Docker Compose: API, workers, Postgres, Qdrant (`compose.yaml`) | Docker |
| `azure.env.example` | Azure: Container Apps (or a VM), Postgres, Qdrant, files, Key Vault | an Azure subscription |
| `databricks.env.example` | **add to any of the above** to read the data from Databricks instead of the local database | a workspace, a SQL warehouse, a token |

Hosting and data source are two separate choices: any hosting profile works with the local data source or with Databricks.
No file here holds a secret: values that are secrets say where they come from (Key Vault, a variable name). The explanation is in `docs/deployment.md`.
