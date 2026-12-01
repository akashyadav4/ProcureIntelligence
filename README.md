# PRISM

PRISM helps World Bank procurement teams plan their purchases. It shows how long similar purchases took, what went wrong in past
projects, and what to watch out for. Every answer points to the record it came from. PRISM suggests; it never decides for you.

[Live demo](https://procureintelligence.vercel.app/) · [Documents](docs/README.md)

## Run it on your computer

**1. Install two free programs (once).** Skip any you already have.

- Python 3.13: https://www.python.org/downloads/
- Node.js (the "LTS" version): https://nodejs.org

**2. Copy one line, paste it in a terminal, press Enter.**

Mac or Linux (open the Terminal app):

```sh
curl -fsSL https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.sh | bash
```

Windows (open PowerShell):

```powershell
irm https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.ps1 | iex
```

The first time it takes a few minutes. It puts everything in a folder called `prism` in your home folder and starts it. Nothing else
is needed: no Docker, no Git.

Scripts not allowed on your computer? With Python 3.13 and Node installed, run `python scripts/run.py setup` and then `python scripts/run.py up` from the project folder, or type the steps yourself: [scripts/manual.md](scripts/manual.md).

**What you will see:** lines of progress scroll by while it downloads and sets things up. That is normal. If something you need is
missing, it says what to install and stops; install it and run the same line again. When it is finished, the last thing in the terminal
is a box with your **admin username and password**, like this:

```
==============================================================
 YOUR LOGIN FOR THE ADMIN PAGE. Please copy it now:
   Address:   http://127.0.0.1:3100
   Username:  admin
   Password:  (a long random password, different for everyone)
==============================================================
```

**Copy the username and password before you close the window.** You will need them in step 3.

**3. Copy your login, then open PRISM.** When it is done, the terminal prints a box with your admin **username and password**. Copy them
now. (Lost them? They are also in the file `prism/backend/.env`, on the line `PROCINTEL_ADMIN_PASSWORD=`, or run
`scripts/native.sh password` in the `prism` folder; Windows: `scripts\native.ps1 password`.)

- Admin page: http://localhost:3100. Sign in with that username and password.
- The app itself: http://localhost:3000

**4. Set it up (first time only), in the admin page.**

1. Go to **Settings**, then **Models**. Fill in the three AI models (answer, search, check). Use the "Test this model" button on each.
2. Go to the **Data** page and switch **data intake** on. PRISM then loads the real World Bank data. This takes a while, and you can
   watch it on the **Jobs** page.

That is all. To try it quickly first, set **Reports to load first** to 20 in **Settings** before you switch data intake on.

**Stop it:** open a terminal in the `prism` folder and run `scripts/native.sh down` (Windows: `scripts\native.ps1 down`).
**Start it again:** `scripts/native.sh up --full` (Windows: `scripts\native.ps1 up -Full`). Your data stays.

**Something went wrong, or you want the details?** [scripts/README.md](scripts/README.md) explains every step and message.
**Docker instead?** [scripts/docker.md](scripts/docker.md).
**Scripts not allowed on your computer?** [scripts/manual.md](scripts/manual.md) has the few commands to type by hand.

## What is in this repository

| Folder | What it is |
|---|---|
| [`frontend/`](frontend/) | The app people use: planning, evidence, answers ([README](frontend/README.md)) |
| [`backend/`](backend/) | The engine behind it: World Bank data, forecasts, cited answers ([README](backend/README.md)) |
| [`admin/`](admin/) | The admin page: models, data, accounts, quality checks ([README](admin/README.md)) |
| [`scripts/`](scripts/) | Start everything on one computer ([README](scripts/README.md)) |
| [`docs/`](docs/) | Shared documents: architecture, data, samples ([README](docs/README.md)) |

## For developers

Each app can also run on its own:

```sh
cd frontend && npm ci && npm run dev                                 # http://localhost:3000, uses the hosted demo unless PROCINTEL_API_URL is set (frontend/.env.example)
cd admin && npm ci && API_URL=http://127.0.0.1:8100 npm run dev      # http://localhost:3100, needs a running backend
cd backend && python3.13 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt && PYTHONPATH=src .venv/bin/python -m pytest -q tests
```

Work on a branch and open a pull request into `dev`. `dev` is merged into `main` when it is ready. Never commit secrets: `backend/.env`
and `frontend/.env.local` stay on your computer.

## How PRISM fits together

```
World Bank sources ──► backend: ingest ──► data model ──► forecasts · risk flags · cited answers ──► API ──► frontend
(projects, notices,         (raw, then          (projects, packages,    (with evidence for every           (planning, review)
 contract awards, ICRs)      cleaned)            contracts, suppliers)    claim)
```

The full end-state design is in [docs/architecture/](docs/architecture/) and
[backend/docs/data/](backend/docs/data/).

