#!/usr/bin/env python3
"""Run the PRISM backend on your own computer. Standard library only; works on Windows, macOS and Linux.

    python run.py setup     once: backend/.env (with an admin password) and the Python packages in backend/.venv
                            (`up` does this itself on a first run)
    python run.py sample    load the one-project sample (P156634) and example items: no Databricks needed
    python run.py sync      copy the gold tables into the backend (source: PROCINTEL_DATA_SOURCE in backend/.env)
    python run.py sync --parquet FOLDER     ... from a folder of gold Parquet files instead (no Databricks needed)
    python run.py up        start the API on port 8100 (PRISM_API_PORT), print the address and login, then show the logs
                            live (Ctrl+C leaves them; the API keeps running). --no-logs returns to the prompt instead
    python run.py up --gateway     ... with the company AI gateway: its settings are in their own file, backend/.env.company
                            (made on the first run), and are checked with one test request
    python run.py logs [--follow]  the last lines of the log, or the live log
    python run.py password  show the admin login again
    python run.py status    is it running
    python run.py down      stop it
"""
import os
import secrets
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
NATIVE = ROOT / ".native"
ENV_FILE = BACKEND / ".env"
COMPANY_FILE = BACKEND / ".env.company"    # the company gateway's settings, read only by `up --gateway`
PID_FILE, LOG_FILE = NATIVE / "api.pid", NATIVE / "api.log"
PORT = os.environ.get("PRISM_API_PORT", "8100")
URL = f"http://127.0.0.1:{PORT}"
# What `setup` and `up` add to backend/.env, so that only the key is left to fill in. Change them there for another provider.
# Groq is a public service: public data only. `up --gateway` does not use these.
MODEL_DEFAULTS = {"PROCINTEL_GATEWAY_TOKEN": "",
                  "PROCINTEL_GATEWAY_CHAT_URL": "https://api.groq.com/openai/v1/chat/completions",
                  "PROCINTEL_GATEWAY_LLM_MODEL": "openai/gpt-oss-120b"}
MODEL_SETTINGS = ("PROCINTEL_GATEWAY_", "PROCINTEL_CHAT_TOOLS")
company = False    # set by `up --gateway`


def stop(message):
    sys.exit(message)


def venv_python():
    for p in (BACKEND / ".venv" / "Scripts" / "python.exe", BACKEND / ".venv" / "bin" / "python"):
        if p.exists():
            return str(p)
    stop("run `python run.py setup` first")


def read_env(path=None):
    path = path or ENV_FILE
    values = {}
    for line in path.read_text().splitlines() if path.exists() else []:
        line = line.split(" #", 1)[0].strip()
        if line and not line.startswith("#") and "=" in line:
            name, value = line.split("=", 1)
            values[name.strip()] = value.strip().strip("\"'")
    return values


def environment(extra=None):
    """This process's environment plus backend/.env (a value already set in the shell wins). With --gateway, the model
    settings come from backend/.env.company instead, so that a company token never goes to the address in .env."""
    values = read_env()
    if company:
        values = {k: v for k, v in values.items() if not k.startswith(MODEL_SETTINGS)}
        values.update(read_env(COMPANY_FILE))
    env = dict(os.environ)
    for name, value in values.items():
        env.setdefault(name, value)
    env["PYTHONPATH"] = str(BACKEND / "src")
    env.update(extra or {})
    return env


def write_env():
    """backend/.env, made from the example when it is not there, with the AI model's three lines."""
    if not ENV_FILE.exists():
        password = secrets.token_urlsafe(12)
        text = (BACKEND / ".env.example").read_text()
        text = text.replace("# PROCINTEL_ADMIN_USER=", "PROCINTEL_ADMIN_USER=admin #")
        text = text.replace("# PROCINTEL_ADMIN_PASSWORD=", f"PROCINTEL_ADMIN_PASSWORD={password}")
        ENV_FILE.write_text(text)
        ENV_FILE.chmod(0o600)
        print("wrote backend/.env (the admin password is in it)")
    have = read_env()
    if absent := [f"{name}={value}" for name, value in MODEL_DEFAULTS.items() if name not in have]:
        with ENV_FILE.open("a") as f:
            f.write("\n# The AI model for chat (the company gateway has its own file: backend/.env.company)\n" + "\n".join(absent) + "\n")


def write_company_env():
    """backend/.env.company, made from the example when it is not there."""
    if COMPANY_FILE.exists():
        return
    text = (BACKEND / ".env.company.example").read_text()
    # Company settings filled into backend/.env before this file existed are copied over, never test settings.
    old = {k: v for k, v in read_env().items() if k.startswith(MODEL_SETTINGS) and v}
    if old.get("PROCINTEL_GATEWAY_CHAT_URL") not in (None, MODEL_DEFAULTS["PROCINTEL_GATEWAY_CHAT_URL"]):
        text = "\n".join(line + old.get(line[:-1], "") if line.endswith("=") else line for line in text.splitlines()) + "\n"
        print("copied the company settings from backend/.env")
    COMPANY_FILE.write_text(text)
    COMPANY_FILE.chmod(0o600)
    print("wrote backend/.env.company (for the company gateway's settings)")


def setup():
    write_env()
    if not (BACKEND / ".venv").exists():
        subprocess.check_call([sys.executable, "-m", "venv", str(BACKEND / ".venv")])
    subprocess.check_call([venv_python(), "-m", "pip", "install", "-q", "-r", str(BACKEND / "requirements.lock")])
    print("done. Next: python run.py sample (or sync), then python run.py up")


def sync(args):
    command, extra = [venv_python(), "-m", "procintel.datasource.sync", "--apply"], {}
    if args[:1] == ["--parquet"]:
        if len(args) != 2 or not Path(args[1]).is_dir():
            stop("give the folder of gold Parquet files: python run.py sync --parquet FOLDER")
        command += ["--source", "parquet"]
        extra["PROCINTEL_PARQUET_DIR"] = str(Path(args[1]).resolve())
    sys.exit(subprocess.call(command, cwd=BACKEND, env=environment(extra)))


def sample():
    """The sample data, then a few example items so that no workspace screen starts empty."""
    try:
        sync(["--parquet", str(BACKEND / "sample")])
    except SystemExit as done:
        if done.code:
            raise
    sys.exit(subprocess.call([venv_python(), "-m", "procintel.workspace.examples"], cwd=BACKEND, env=environment()))


def gateway_missing():
    """The names of the model settings still empty, as the backend sees them."""
    code = "from procintel.core import gateway; print(' '.join(gateway.missing()))"
    return subprocess.check_output([venv_python(), "-c", code], cwd=BACKEND, env=environment(), text=True).split()


def check_gateway():
    """Sends one request through the company gateway. Never prints a value."""
    if missing := gateway_missing():
        stop(f"The company AI gateway is not set up. Fill in these in {COMPANY_FILE} and run this again:\n   "
             + "\n   ".join(missing) + "\n(A ready token in PROCINTEL_GATEWAY_TOKEN replaces the four login lines.)")
    print("Checking the company AI gateway ...", flush=True)
    if subprocess.call([venv_python(), "-m", "procintel.core.gateway"], cwd=BACKEND, env=environment()):
        stop(f"The gateway is not working. Fill in or correct the lines in {COMPANY_FILE} and run this again.")


def show_password():
    values = read_env()
    if not values.get("PROCINTEL_ADMIN_PASSWORD"):
        stop("no admin password in backend/.env: run `python run.py setup` first")
    print(f"   Username   {values.get('PROCINTEL_ADMIN_USER', 'admin')}")
    print(f"   Password   {values['PROCINTEL_ADMIN_PASSWORD']}")


def ensure_token():
    """Gives this install its own random API token, once. It is never a fixed value: the code is public."""
    if len(environment().get("PROCINTEL_API_TOKEN", "").strip()) >= 24:
        return False
    if os.environ.get("PROCINTEL_API_TOKEN") or read_env().get("PROCINTEL_API_TOKEN"):
        stop("PROCINTEL_API_TOKEN is shorter than 24 characters, so the API would ignore it: make it longer or remove it")
    lines = [l for l in ENV_FILE.read_text().splitlines() if not l.startswith("PROCINTEL_API_TOKEN=")] if ENV_FILE.exists() else []
    ENV_FILE.write_text("\n".join(lines + [f"PROCINTEL_API_TOKEN={secrets.token_urlsafe(32)}"]) + "\n")
    ENV_FILE.chmod(0o600)
    return True


def show_token():
    token = environment().get("PROCINTEL_API_TOKEN", "").strip()
    curl = "curl.exe" if os.name == "nt" else "curl"
    print(f"\n   API token  {token}")
    print("\n   Try it (works without signing in, with the rights of a planner):")
    print(f'   {curl} -H "Authorization: Bearer {token}" "{URL}/v1/portfolio?view=ttl&projectId=P156634"')


def show_ready(gateway):
    with urllib.request.urlopen(URL + "/health", timeout=5) as r:
        has_data = b'"hasData":true' in r.read().replace(b" ", b"")
    print("\n" + "=" * 62)
    print(" PRISM API IS READY\n")
    print(f"   API        {URL}/v1")
    print(f"   Documents  {URL}/docs")
    show_password()
    print(f"   Data       {'loaded' if has_data else 'none yet: run `python run.py sample` (or sync)'}")
    missing = [] if gateway else gateway_missing()
    if gateway:
        print("   AI model   connected (the chat uses it)")
    elif missing:
        print("   AI model   NOT SET: chat cannot answer until these are filled in")
    else:
        print("   AI model   filled in, not checked (`up --gateway` sends a test request)")
    show_token()
    if missing:
        values = environment()
        print(f"\n   Please set the AI model in {ENV_FILE}")
        print("   Paste your API key:")
        print("      PROCINTEL_GATEWAY_TOKEN=<your key>")
        for name in ("PROCINTEL_GATEWAY_CHAT_URL", "PROCINTEL_GATEWAY_LLM_MODEL"):
            if name in missing:
                print(f"      {name}=   (empty)")
        if values.get("PROCINTEL_GATEWAY_CHAT_URL") and values.get("PROCINTEL_GATEWAY_LLM_MODEL"):
            print(f"   It is used with {values['PROCINTEL_GATEWAY_LLM_MODEL']} at {values['PROCINTEL_GATEWAY_CHAT_URL']}")
            print("   (change those two lines to use another provider; for the company gateway run `up --gateway`)")
        print("   Then: python run.py down, and python run.py up")
    print("\n   Stop:      python run.py down")
    print("=" * 62, flush=True)


def follow(start):
    """Prints what the API writes to its log from `start` on, until Ctrl+C. The API keeps running."""
    print("\nLive log. Ctrl+C leaves it; the API keeps running.\n", flush=True)
    try:
        with LOG_FILE.open("rb") as log:
            log.seek(start)
            while True:
                if chunk := log.read():
                    sys.stdout.write(chunk.decode("utf-8", errors="replace"))
                    sys.stdout.flush()
                else:
                    time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nLeft the log. The API is still running (python run.py logs --follow to see it again).")


def logs(args):
    if not LOG_FILE.exists():
        stop("no log yet: run `python run.py up` first")
    if args == ["--follow"]:
        follow(max(0, LOG_FILE.stat().st_size - 2000))
    elif not args:
        print("\n".join(LOG_FILE.read_text(errors="replace").splitlines()[-60:]))
    else:
        stop(__doc__)


def answering():
    try:
        with urllib.request.urlopen(URL + "/health", timeout=2) as r:
            return b'"hasData"' in r.read()
    except OSError:
        return False


def start_api(log_start):
    NATIVE.mkdir(exist_ok=True)
    detach = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {"start_new_session": True}
    env = environment()
    env.setdefault("PROCINTEL_COOKIE_SECURE", "0")   # plain http on this computer, so that sign-in sticks
    env["PYTHONUNBUFFERED"] = "1"                    # a log line is in the file as soon as it is written
    with LOG_FILE.open("ab") as log:
        process = subprocess.Popen([venv_python(), "-m", "uvicorn", "procintel.api.app:app", "--port", PORT],
                                   cwd=BACKEND, env=env, stdout=log, stderr=log, **detach)
    PID_FILE.write_text(str(process.pid))
    for _ in range(60):
        if process.poll() is not None:
            print(LOG_FILE.read_bytes()[log_start:].decode("utf-8", errors="replace"))
            stop(f"the API stopped while starting; see {LOG_FILE}")
        if answering():
            return
        time.sleep(0.5)
    stop(f"the API did not answer; see {LOG_FILE}")


def up(args):
    if set(args) - {"--gateway", "--no-logs"}:
        stop(__doc__)
    global company
    write_env()
    if not (BACKEND / ".venv").exists():
        print("first run: installing the packages ...", flush=True)
        setup()
    gateway = company = "--gateway" in args
    if gateway:
        if answering():
            stop("The API is already running without these settings: run `python run.py down`, then `up --gateway`.")
        write_company_env()
        check_gateway()
    new_token = ensure_token()
    log_start = LOG_FILE.stat().st_size if LOG_FILE.exists() else 0
    if answering():
        print("already running")
        if new_token:
            print("a new API token was made: run `python run.py down`, then `up`, for the API to accept it")
    else:
        start_api(log_start)
    show_ready(gateway)
    if "--no-logs" not in args and sys.stdout.isatty():   # not when a script reads the output: it would wait for ever
        follow(log_start)


def down():
    if not PID_FILE.exists():
        print("nothing to stop")
        return
    try:
        os.kill(int(PID_FILE.read_text()), signal.SIGTERM)
        for _ in range(40):                  # it finishes open requests first
            if not answering():
                break
            time.sleep(0.25)
        print("still answering; it may need another moment" if answering() else "stopped")
    except (OSError, ValueError):
        print("it was not running")
    PID_FILE.unlink()


def status():
    print(f"running at {URL}" if answering() else "not running")


if __name__ == "__main__":
    commands = {"setup": setup, "down": down, "status": status, "password": show_password,
                "sample": sample}
    name, rest = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    with_arguments = {"sync": sync, "up": up, "logs": logs}
    if name in with_arguments:
        with_arguments[name](rest)
    elif name in commands and not rest:
        commands[name]()
    else:
        stop(__doc__)
