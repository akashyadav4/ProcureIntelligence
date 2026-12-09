# Deploying the PRISM backend to Azure (Bicep)

Infrastructure as code for the target in [docs/azure.md](../../docs/azure.md). Settings and which are secrets: [profiles/azure.env.example](../profiles/azure.env.example).
Status: **written and compiled, never deployed.** `az bicep build` and `az bicep lint` pass (see "Validation"); no subscription was available, so no what-if and no real deployment has run.

## What it creates (one resource group)

| Resource | Notes |
|---|---|
| User-assigned managed identity | `AcrPull` on the registry, `Key Vault Secrets User` on the vault |
| Log Analytics workspace | logs of the Container Apps environment (30 days) |
| Container Registry | new, or an existing one (`createRegistry=false`); admin user off, pulls use the identity |
| Key Vault (RBAC, soft delete, purge protection) | one secret per `[secret]` setting; the apps hold Key Vault references |
| PostgreSQL Flexible Server 17 + database `procintel` | TLS required, password auth, 7-day point-in-time restore |
| Storage account, three Azure Files shares | `appdata` (mounted at `/data`), `seed` (read-only, `/seed`, source data), `qdrant` (Qdrant storage) |
| Container Apps environment | |
| `qdrant` app | image `qdrant/qdrant`, internal ingress only, 1 replica, API key from Key Vault |
| `api` app | external HTTPS ingress, port 8000, 2 to 6 replicas, HTTP concurrency scale rule, probes on `GET /v1/health`, `PROCINTEL_JOBS=external`, `PROCINTEL_DOCS=off` |
| `worker` app | no ingress, `python -m procintel.jobs.worker`, 1 replica |
| `seed` Container Apps **job** | manual trigger; the data load (`db install`, `copy-to-postgres --if-empty`, `vector_index sync`, copy `models/`) |

Outputs: `apiUrl`, `registryName`, `registryLoginServer`, `keyVaultName`, `postgresServer`, `storageAccountName`, `seedJobName`, and the other resource names.

### Network choice (`networkMode`)

* **`public` (default, simplest):** PostgreSQL has a public endpoint, TLS required, and the firewall opens only to "Azure services" (`0.0.0.0`) plus the IPs in `postgresAllowedIps`. The "Azure services" rule lets *any* Azure tenant's service attempt a connection (the password still protects it); that is the price of not owning a fixed outbound IP.
* **`private`:** a VNet is created, PostgreSQL gets no public endpoint (delegated subnet and private DNS zone), and the Container Apps environment runs inside the VNet. The API keeps its public HTTPS address. Storage and Key Vault stay on their public endpoints (the share is mounted with the account key; the vault is RBAC-only). Use this when a security review requires it; you then reach the database only from inside the VNet.

## Prerequisites

* Azure CLI 2.60 or newer and an account that is **Owner** (or Contributor plus Role Based Access Control Administrator) on the subscription or resource group: the template creates role assignments.
* The model deployments exist (Azure OpenAI / AI Foundry), with their endpoint and key.
* The source data (`backend/data`, about 1 GB) ready to upload for the seed job.
* To check the template without Azure: Docker, then `./validate.sh`.

## First deployment, in order

```bash
cd backend/deploy/azure
cp main.parameters.example.json main.parameters.json      # edit: names, models, cors, networkMode ...  (no secrets in it)
RG=prism-rg ; LOC=westeurope ; TAG=$(git rev-parse --short=12 HEAD)

# 1. resource group
az group create -n $RG -l $LOC

# 2. infrastructure WITHOUT the apps (they need an image that does not exist yet)
#    secrets are passed on the command line from your shell / password manager; they end up only in Key Vault
az deployment group create -g $RG -f main.bicep -p @main.parameters.json \
  -p deployApps=false imageTag=$TAG \
     dbPassword="$DB_PASSWORD" adminPassword="$ADMIN_PASSWORD" apiToken="$API_TOKEN" \
     llmApiKey="$LLM_KEY" embedApiKey="$EMBED_KEY" qdrantApiKey="$QDRANT_KEY" databricksToken=""
ACR=$(az deployment group show -g $RG -n main --query properties.outputs.registryName.value -o tsv)

# 3. build and push the image from backend/ (builds in Azure; nothing needs Docker locally)
az acr build -r $ACR -t procintel-api:$TAG ../..

# 4. upload the source data to the `seed` share (folder with prism data, incl. models/)
ST=$(az deployment group show -g $RG -n main --query properties.outputs.storageAccountName.value -o tsv)
az storage file upload-batch --account-name $ST --destination seed --source ../../data --auth-mode key
#    for 1 GB `azcopy` is faster; either way the share must hold the same layout as backend/data

# 5. deploy again WITH the apps (same command as step 2 with deployApps=true)
az deployment group create -g $RG -f main.bicep -p @main.parameters.json \
  -p deployApps=true imageTag=$TAG \
     dbPassword="$DB_PASSWORD" adminPassword="$ADMIN_PASSWORD" apiToken="$API_TOKEN" \
     llmApiKey="$LLM_KEY" embedApiKey="$EMBED_KEY" qdrantApiKey="$QDRANT_KEY" databricksToken=""

# 6. load the data (one time)
az extension add -n containerapp --upgrade
az containerapp job start -g $RG -n $(az deployment group show -g $RG -n main --query properties.outputs.seedJobName.value -o tsv)
az containerapp job execution list -g $RG -n <seed job name> -o table        # wait for Succeeded; logs: Log Analytics, table ContainerAppConsoleLogs_CL

# 7. doctor, in the API app (full check, with connections)
az containerapp exec -g $RG -n <api app name> --command "python -m procintel.core.doctor --profile azure"

# 8. smoke test
URL=$(az deployment group show -g $RG -n main --query properties.outputs.apiUrl.value -o tsv)
curl -fsS $URL/v1/health
curl -fsS -H "Authorization: Bearer $API_TOKEN" $URL/v1/projects | head -c 400
```

The deployment name is `main` when you do not pass `-n`. Step 5 after step 6 is also fine: the seed job exists only from step 5, and the apps start empty until it has run. Run the seed job **before** sending traffic.
After step 6: cut over the admin portal by changing its `API_URL` to `apiUrl` (azure.md, migration steps 8 and 9).

## Update the image

```bash
TAG=$(git rev-parse --short=12 HEAD)
az acr build -r $ACR -t procintel-api:$TAG ../..
az deployment group create ... -p deployApps=true imageTag=$TAG ...        # same command, new tag: a new revision rolls out
```

Faster, without Bicep: `az containerapp update -g $RG -n <api app> --image $ACR.azurecr.io/procintel-api:$TAG` (and the worker). Bicep stays the source of truth, so run the deployment next time anyway.

## Roll back

Tags are immutable on purpose. Re-run the deployment with the previous `imageTag`, or list revisions and re-activate one:
`az containerapp revision list -g $RG -n <api app> -o table`, then `az containerapp ingress traffic set ... --revision-weight <rev>=100` (needs multiple-revision mode; this template uses single-revision mode, so the Bicep re-run is the supported rollback). The database is **not** rolled back by an image rollback: restore PostgreSQL by point-in-time restore if a migration went wrong. The Mac copy of the data is untouched (docs/azure.md), so pointing the portal back at the tunnel is the last-resort rollback.

## What to do with each secret

| Secret (parameter) | Key Vault name | Where it comes from | Notes |
|---|---|---|---|
| `dbPassword` | `procintel-db-password`, and inside `procintel-db-url` | you choose it | the template builds the connection URL (URL-encoded) |
| `adminPassword` | `procintel-admin-password` | you choose it | creates the first admin only when there are no accounts |
| `apiToken` | `procintel-api-token` | you generate, 24+ chars | empty string: no token set. Acts as a planner for other teams' code |
| `llmApiKey`, `embedApiKey` | `procintel-llm-key`, `procintel-embed-key` | model resource, "Keys and endpoint" | |
| `qdrantApiKey` | `procintel-qdrant-key` | you generate | empty: Qdrant runs without a key (internal ingress only). Set: Qdrant gets `QDRANT__SERVICE__API_KEY`, the backend gets `PROCINTEL_VECTOR_API_KEY` |
| `databricksToken` | `procintel-databricks-token` | Databricks PAT or service-principal token | only used when `databricksEnabled=true`; pass `""` otherwise |

* No secret has a default and none is written to a file; keep them in a password manager or in the GitHub environment secrets used by the workflow.
* **Rotate:** put the new value in the deployment and re-run it (the template rewrites the Key Vault secret), or `az keyvault secret set`. Container apps read the vault value when a revision starts: restart the revision (`az containerapp revision restart`) after a change. Changing the PostgreSQL password in the template does reset the server password; rotate it in one deployment.
* **Never** paste a secret into the parameters file; the file is meant to be committed.
* Anyone with the Key Vault Secrets Officer/User role, or Contributor on the group (who can read storage keys and redeploy), can read these; limit those roles.

## Known risks and assumptions (read before production)

* **Settings edited in the admin UI are per process** (docs/azure.md, limit no. 3). The API runs with 2 replicas by default as the plan asks; read that limit before relying on Settings edits.
* **Qdrant on an Azure Files (SMB) share** keeps the template simple, but network file systems are not what Qdrant recommends for storage (locking and latency). The alternatives are a premium NFS share, a disk-backed VM, or Qdrant Cloud (set `PROCINTEL_VECTOR_URL` and the key accordingly). Treat the first load test as the check.
* **DuckDB/SQLite style files on `/data`** (the Debugging tab's per-run files) over SMB: azure.md limit no. 7.
* The mount options for the `/data` share (`uid=1001,gid=1001,file_mode=0770,dir_mode=0770,nobrl`) are an **assumption**: they are meant so the image's non-root user (uid 1001) can write. Not tested; if the API cannot write `/data`, adjust `appVolumeOptions` in `main.bicep`.
* Qdrant is addressed as `https://<app>.internal.<environment domain>` (internal ingress). The form is recalled from Container Apps documentation, **not tested**.
* `AllowAzureServices` (public mode) is broad; see "Network choice".
* The container apps pull their image and Key Vault secrets with the managed identity; the first revision can fail if the role assignments have not propagated yet. Re-run the deployment once if so.
* The registry login server is assumed to be `<name>.azurecr.io` in the workflow's doctor step.
* The Entra ID sign-in and the `azure://` blob adapter in docs/azure.md are not built, so none is configured here (`PROCINTEL_AUTH=local`).

## Validation

```bash
./validate.sh        # az bicep build + az bicep lint in the official mcr.microsoft.com/azure-cli container
```

This checks syntax, types and API-version/schema fit against the resource types bundled in Bicep. It does **not** contact Azure: it cannot say whether names are free, quotas are enough, roles propagate or the apps start. A `what-if` (`az deployment group what-if ...`) needs a subscription: run `az deployment group what-if -g $RG -f main.bicep -p @main.parameters.json -p ...` before the first real deployment.
Docker Desktop on macOS may refuse to mount a folder under `~/Documents` (permission); run `validate.sh` from a copy of this folder elsewhere in your home directory if it does.

## Cost drivers (no prices; look them up in the Azure pricing calculator for your region)

* **Model calls** (Azure OpenAI / Foundry tokens): dominate according to docs/azure.md.
* **Container Apps compute:** API replicas (min 2 always running) x vCPU/GiB x hours, plus worker (min 1) and Qdrant (1), plus the seed job while it runs.
* **PostgreSQL Flexible Server:** compute SKU and hours, provisioned storage, backup storage beyond the free allowance.
* **Azure Files:** provisioned/used capacity of the three shares and transactions (Qdrant and `/data` are chatty).
* **Container Registry:** SKU (Basic/Standard/Premium) and storage.
* **Log Analytics:** ingested GB per day (console logs of every replica).
* **Key Vault:** operations (small).
* **Networking:** outbound data transfer; in `private` mode the VNet and private DNS zone.
* **Databricks** (if enabled): the SQL warehouse time of each sync, billed by Databricks.

## GitHub Actions template

`github-workflow.example.yml` is a template for deploying this with GitHub Actions (OpenID Connect login, no Azure secret in GitHub). It is not active: its header lists the steps to copy it to `.github/workflows/` and fill it in when you deploy for real. It has not been run against a real subscription.
