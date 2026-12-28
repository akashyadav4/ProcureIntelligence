#!/usr/bin/env python3
"""Run the PRISM backend on your own computer. Standard library only; works on Windows, macOS and Linux.

    python run.py setup     once: backend/.env (with an admin password) and the Python packages in backend/.venv
    python run.py sample    load the one-project sample (P156634) that comes with the repository: no Databricks needed
    python run.py sync      copy the gold tables into the backend (source: PROCINTEL_DATA_SOURCE in backend/.env)
    python run.py sync --parquet FOLDER     ... from a folder of gold Parquet files instead (no Databricks needed)
    python run.py up        start the API on port 8100 (PRISM_API_PORT); documentation at /docs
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
PID_FILE, LOG_FILE = NATIVE / "api.pid", NATIVE / "api.log"
PORT = os.environ.get("PRISM_API_PORT", "8100")
URL = f"http://127.0.0.1:{PORT}"


def stop(message):
    sys.exit(message)


def venv_python():
    for p in (BACKEND / ".venv" / "Scripts" / "python.exe", BACKEND / ".venv" / "bin" / "python"):
        if p.exists():
            return str(p)
    stop("run `python run.py setup` first")


def environment(extra=None):
    """This process's environment plus backend/.env (a value already set in the shell wins)."""
    env = dict(os.environ)
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            line = line.split(" #", 1)[0].strip()
            if line and not line.startswith("#") and "=" in line:
                name, value = line.split("=", 1)
                env.setdefault(name.strip(), value.strip().strip("\"'"))
    env["PYTHONPATH"] = str(BACKEND / "src")
    env.update(extra or {})
    return env


def setup():
    if not ENV_FILE.exists():
        password = secrets.token_urlsafe(12)
        text = (BACKEND / ".env.example").read_text()
        text = text.replace("# PROCINTEL_ADMIN_USER=", "PROCINTEL_ADMIN_USER=admin #")
        text = text.replace("# PROCINTEL_ADMIN_PASSWORD=", f"PROCINTEL_ADMIN_PASSWORD={password}")
        ENV_FILE.write_text(text)
        ENV_FILE.chmod(0o600)
        print("wrote backend/.env (the admin password is in it)")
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


def answering():
    try:
        with urllib.request.urlopen(URL + "/health", timeout=2) as r:
            return b'"hasData"' in r.read()
    except OSError:
        return False


def up():
    if answering():
        stop(f"already running at {URL}")
    NATIVE.mkdir(exist_ok=True)
    detach = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {"start_new_session": True}
    with LOG_FILE.open("ab") as log:
        process = subprocess.Popen([venv_python(), "-m", "uvicorn", "procintel.api.app:app", "--port", PORT],
                                   cwd=BACKEND, env=environment(), stdout=log, stderr=log, **detach)
    PID_FILE.write_text(str(process.pid))
    for _ in range(60):
        if process.poll() is not None:
            stop(f"the API stopped while starting; see {LOG_FILE}")
        if answering():
            print(f"API running at {URL} (documentation: {URL}/docs)")
            return
        time.sleep(0.5)
    stop(f"the API did not answer; see {LOG_FILE}")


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
    commands = {"setup": setup, "up": up, "down": down, "status": status,
                "sample": lambda: sync(["--parquet", str(BACKEND / "sample")])}
    name, rest = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if name == "sync":
        sync(rest)
    elif name in commands and not rest:
        commands[name]()
    else:
        stop(__doc__)
