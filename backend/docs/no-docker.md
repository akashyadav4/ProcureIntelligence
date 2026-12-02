# Running PRISM without Docker (Windows, WSL, Linux, macOS)

For machines where Docker is not allowed. Everything runs as ordinary programs of your own user: the API and
(with `-Full` / `--full`) the admin app and the frontend. The Docker way is in [local-stack.md](local-stack.md) and works as before.

| | Windows (PowerShell) | WSL, Linux, macOS |
|---|---|---|
| Script | `scripts\native.ps1` | `scripts/native.sh` |
| Needs | Python 3.13, Node.js 20.9+ (for `-Full`), Git | Python 3.13, Node.js 20.9+ (for `--full`), Git, curl |

## Install first

- **Python 3.13:** python.org, **Install for me only** (no administrator rights), tick *Add python.exe to PATH*. Check: `py -3.13 --version`.
- **Node.js 20.9 or later** (only for the admin app and the frontend): nodejs.org. The Windows **zip** needs no installer or
  administrator rights: unzip it and add its folder to PATH. Check: `node -v`.
- **Git:** to clone the repository.
- **Network:** the setup downloads packages from pypi.org and registry.npmjs.org; running the data build reads the World Bank APIs.
  Nothing else is called (the admin app's map and its interactive API page are off: they would load from outside services). Behind a company proxy set `HTTPS_PROXY` first.
- **Disk and memory:** about 4 GB of disk and 4 GB of free memory. No GPU is needed.
- The model APIs (answer, embedding, judge, and the decision model if you have one): you bring them and enter their endpoints in the admin app
  (Settings, Models). Nothing installs or downloads a model.

## Steps

```powershell
git clone <the repository> ; cd <it> ; git checkout dev
scripts\native.ps1 setup -Full      # once: Python packages, builds the admin app and the frontend (several minutes)
scripts\native.ps1 up -Full         # starts everything and waits until the API answers
```

On WSL, Linux and macOS the same with `scripts/native.sh setup --full` and `... up --full`. Without `-Full` only the API runs
(the admin app and the frontend are then not needed or built).

If PowerShell refuses to run the script: `powershell -ExecutionPolicy Bypass -File scripts\native.ps1 up -Full`.

Then:

1. Open the admin app (http://127.0.0.1:3100) and sign in with the admin user and password the script wrote to `backend\.env`.
2. **Settings, Models:** set the answer model, the judge and the **embedding model** (and the provider keys for hosted models), each
   with its *Test this model* button. **Set the embedding model before step 3**: once passages are embedded it is locked to what the
   stored vectors were made with.
3. **Data page:** switch data intake on, or run `native.ps1 intake on`. A new install starts with intake **off** and no data; switching it
   on builds the data from the live World Bank APIs (the Jobs page shows the progress).
   For a first try make it small: in Settings set **Reports to load first** to 20 before switching intake on (default 120 reports).
4. The frontend is at http://127.0.0.1:3000 and the API at http://127.0.0.1:8100 (its `/docs` page is off; the admin app's API page lists every endpoint).

Other commands: `intake on|off|status`, `status`, `logs [api|admin|frontend]`, `down`.

## What it does and where things are

- `.native\` in the repository (git-ignored) holds `run\` (process ids), caches and
  `logs\` (one log per program; on Windows also `<name>.err.log`, where uvicorn writes).
- Data goes to `backend\data\` as DuckDB files; delete the folder to start from nothing. There is no Postgres and no Qdrant, and the
  background jobs run inside the API process (the Docker stack runs a separate worker). That is simpler, and fine for one user or a demo.
- Everything listens on 127.0.0.1 only. Ports: API 8100, admin app 3100, frontend 3000; change them with
  `PRISM_API_PORT`, `PRISM_ADMIN_PORT`, `PRISM_FRONTEND_PORT` in the environment.
- The first build of each web app can stop once with a Next.js security reminder; the script runs the build again and it continues.

## If something fails

| Message | What to do |
|---|---|
| `Python 3.13 is needed` | Install it as above; the script also accepts `python3.13` or `python` if it is 3.13 |
| `pip install failed` | A proxy (`HTTPS_PROXY`), or a package without a wheel for your Python: note the package name and tell the team |
| `The API did not answer in 3 minutes` | Read `.native\logs\api.err.log` (Windows) or `api.log` |
| A port is taken | Set the `PRISM_*_PORT` variable above and run `up` again |
