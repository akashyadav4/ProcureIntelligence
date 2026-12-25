#!/usr/bin/env python3
"""Run PRISM on your own computer with one Python file: no PowerShell or shell script, no containers, nothing downloaded except
packages. For a computer where the install scripts are not allowed to run (a company policy). Windows, macOS and Linux.

    python run.py setup        once: backend/.env from the example, Python packages for the backend, then npm install and build for the admin
                               app and the frontend
    python run.py up           start the backend, the admin app and the frontend, wait until the API answers, then show their logs live
                               (Ctrl+C leaves the logs; the programs keep running). "up --no-logs" returns to the prompt instead
    python run.py up --api-only    start only the API (no admin app, no frontend, no Node.js); "setup --api-only" skips the builds too
    python run.py up --gateway     use the company AI gateway: it adds the empty PROCINTEL_GATEWAY_* lines to backend/.env, and stops and
                               says what is still empty until they are filled in (the template is backend/.env.company.example)
    python run.py status       what is running
    python run.py logs [api|admin|frontend]     the last lines of one program's logs
    python run.py logs --follow [api|admin|frontend]     live logs of all programs, or of one, each line marked with its name
    python run.py password     show the admin login again
    python run.py down         stop everything

Needs Python 3.13 (this file may be run by any Python 3 to start; it makes the backend's environment with 3.13) and Node.js 20.9 or later.
No AI model is installed or started here, and nothing is downloaded but packages: every model, the decision model included, is an
endpoint you enter in the admin app (Settings, Models). Only the Python standard library is used. Same settings as native.ps1.
"""
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
NATIVE = ROOT / ".native"
RUN, LOGS = NATIVE / "run", NATIVE / "logs"
ENV_FILE = BACKEND / ".env"
WINDOWS = os.name == "nt"

API_PORT = os.environ.get("PRISM_API_PORT", "8100")
ADMIN_PORT = os.environ.get("PRISM_ADMIN_PORT", "3100")
FRONTEND_PORT = os.environ.get("PRISM_FRONTEND_PORT", "3000")


def stop(msg):
    print(msg)
    sys.exit(1)


def venv_python():
    for p in (BACKEND / ".venv" / "Scripts" / "python.exe", BACKEND / ".venv" / "bin" / "python"):
        if p.exists():
            return str(p)
    return None


def run(cmd, cwd=None, env=None):
    """Run a program and show its output; the exit code is what counts."""
    return subprocess.run([str(c) for c in cmd], cwd=cwd, env=env).returncode


# ---- the settings file --------------------------------------------------------------------------------------------------------------

def read_env():
    values = {}
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$", line)
        if m and not line.lstrip().startswith("#"):
            v = m.group(2).strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            values[m.group(1)] = v
    return values


def set_if_empty(key, value):
    if read_env().get(key):
        return
    text = ENV_FILE.read_text(encoding="utf-8")
    if re.search(rf"(?m)^{key}=", text):
        text = re.sub(rf"(?m)^{key}=.*$", lambda _m: f"{key}={value}", text)
    else:   # an older settings file without the line
        text = text.rstrip("\n") + f"\n{key}={value}\n"
    ENV_FILE.write_text(text, encoding="utf-8", newline="\n")


def init_env():
    if not ENV_FILE.exists():
        shutil.copy(BACKEND / ".env.stack.example", ENV_FILE)
    set_if_empty("PROCINTEL_ADMIN_PASSWORD", secrets.token_hex(12))
    set_if_empty("PROCINTEL_API_TOKEN", secrets.token_hex(24))


def set_key(key, value):
    """Sets KEY in backend/.env, whatever it was, or adds the line."""
    text = ENV_FILE.read_text(encoding="utf-8")
    if re.search(rf"(?m)^{key}=", text):
        text = re.sub(rf"(?m)^{key}=.*$", lambda _m: f"{key}={value}", text)
    else:
        text = text.rstrip("\n") + f"\n{key}={value}\n"
    ENV_FILE.write_text(text, encoding="utf-8", newline="\n")


def check_gateway(vpy):
    """--gateway: the company AI gateway must be filled in. Adds the empty PROCINTEL_GATEWAY_* lines of backend/.env.company.example that
    backend/.env lacks, sets PROCINTEL_MODEL_SOURCE=gateway, then asks the backend itself (procintel.core.gateway.missing) what is still
    empty and stops with that list: names only, never values."""
    template = BACKEND / ".env.company.example"
    if not template.exists():
        stop(f"{template} is missing, so the gateway settings cannot be listed.")
    wanted = re.findall(r"(?m)^(PROCINTEL_GATEWAY_[A-Z_]+)=", template.read_text(encoding="utf-8"))
    text = ENV_FILE.read_text(encoding="utf-8")
    absent = [n for n in wanted if not re.search(rf"(?m)^{n}=", text)]
    if absent:
        ENV_FILE.write_text(text.rstrip("\n") + "\n\n# The company AI gateway (see .env.company.example)\n" + "".join(f"{n}=\n" for n in absent),
                            encoding="utf-8", newline="\n")
    set_key("PROCINTEL_MODEL_SOURCE", "gateway")
    out = subprocess.run([vpy, "-c", "from procintel.core import gateway; print(chr(10).join(gateway.missing()))"], cwd=BACKEND,
                         env=server_env(), capture_output=True, text=True)
    if out.returncode != 0:
        stop("Could not read the gateway settings: " + (out.stderr.strip().splitlines() or ["no answer"])[-1][:200])
    if todo := [line for line in out.stdout.splitlines() if line.strip()]:
        stop(f"The company AI gateway is not set up yet. Open {ENV_FILE}, fill in what is missing, save it and run this again:\n"
             + "".join(f"  - {name} is empty\n" for name in todo)
             + "(Ask whoever runs the gateway for the values, and keep them private. Models are the gateway's names for them.)")


def server_env():
    """The environment the programs run with: the settings of backend/.env plus what a run on this computer needs."""
    env = dict(os.environ)
    env.update(read_env())
    env.setdefault("PROCINTEL_INTAKE_DEFAULT", "off")
    env["PROCINTEL_JOBS"] = "1"
    env.setdefault("PROCINTEL_COOKIE_SECURE", "0")   # plain http on this computer
    env.setdefault("PROCINTEL_DOCS", "off")   # the /docs page loads Swagger from an outside service (jsDelivr); the admin app lists the endpoints itself
    env["PYTHONPATH"] = str(BACKEND / "src")
    env["NEXT_TELEMETRY_DISABLED"] = "1"
    env["PYTHONUNBUFFERED"] = "1"   # a log line is in the file as soon as it is written
    return env


# ---- processes ----------------------------------------------------------------------------------------------------------------------

def pid_of(name):
    f = RUN / f"{name}.pid"
    if not f.exists():
        return None
    try:
        pid = int(f.read_text().strip())
    except ValueError:
        return None
    if WINDOWS:
        out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True).stdout
        return pid if str(pid) in out else None
    try:
        os.kill(pid, 0)
        return pid
    except OSError:
        return None


def start(name, cmd, cwd, env):
    """Start a program detached from this window; its pid goes to .native/run, its output to .native/logs."""
    existing = pid_of(name)
    if existing:
        print(f"  {name} already running (pid {existing})")
        return
    RUN.mkdir(parents=True, exist_ok=True)
    LOGS.mkdir(parents=True, exist_ok=True)
    out = open(LOGS / f"{name}.log", "ab")
    err = open(LOGS / f"{name}.err.log", "ab")
    kw = {}
    if WINDOWS:
        kw["creationflags"] = 0x08000000 | 0x00000200   # CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP
    else:
        kw["start_new_session"] = True
    p = subprocess.Popen([str(c) for c in cmd], cwd=str(cwd), env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=err, **kw)
    (RUN / f"{name}.pid").write_text(str(p.pid))
    print(f"  started {name} (pid {p.pid}, log .native/logs/{name}.log and {name}.err.log)")


def stop_named(name):
    pid = pid_of(name)
    if pid:
        if WINDOWS:
            subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
        else:
            import signal
            try:
                os.killpg(os.getpgid(pid), signal.SIGTERM)
            except OSError:
                pass
        print(f"  stopped {name}")
    (RUN / f"{name}.pid").unlink(missing_ok=True)


# ---- live logs ----------------------------------------------------------------------------------------------------------------------

SERVICES = ("api", "admin", "frontend")
COLOURS = {"api": "36", "admin": "35", "frontend": "32"}   # cyan, magenta, green


def log_files(names):
    return [(name, LOGS / f) for name in names for f in (f"{name}.log", f"{name}.err.log")]


def log_ends(names):
    """Where each log file ends now, so that following can begin from here."""
    return {path: path.stat().st_size if path.exists() else 0 for _, path in log_files(names)}


def new_lines(path, offsets):
    """The whole lines added to a log since the last look. A line still being written waits for the next one."""
    if not path.exists():
        return []
    start = offsets.get(path, 0)
    if path.stat().st_size < start:   # the file was emptied or replaced
        start = 0
    with open(path, "rb") as f:
        f.seek(start)
        data = f.read()
    end = data.rfind(b"\n") + 1
    offsets[path] = start + end
    return data[:end].decode("utf-8", errors="replace").splitlines()


def follow(names, offsets):
    """Shows what the programs write, as they write it, until Ctrl+C. The programs keep running."""
    colour = sys.stdout.isatty() and "NO_COLOR" not in os.environ
    if colour and WINDOWS:
        os.system("")   # turns on colour in the Windows console
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")   # a console that cannot show a character shows "?" for it
    marks = {n: f"\033[{COLOURS[n]}m{n:<8} |\033[0m" if colour else f"{n:<8} |" for n in names}
    print(f"\nLive logs of {', '.join(names)}. Ctrl+C leaves them; the programs keep running (stop them with: python run.py down).\n",
          flush=True)
    try:
        while True:
            for name, path in log_files(names):
                for line in new_lines(path, offsets):
                    print(f"{marks[name]} {line}", flush=True)
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nLeft the logs. The programs are still running. See them again with: python run.py logs --follow")


# ---- node ---------------------------------------------------------------------------------------------------------------------------

def check_node():
    node, npm = shutil.which("node"), shutil.which("npm")
    if not node or not npm:
        stop("Node.js 20.9 or later is needed (https://nodejs.org: the Windows zip needs no installer or administrator rights).")
    out = subprocess.run([node, "-v"], capture_output=True, text=True).stdout.strip().lstrip("v")
    try:
        major, minor = (int(x) for x in out.split(".")[:2])
    except ValueError:
        stop(f"Could not read the Node.js version ({out!r}).")
    if (major, minor) < (20, 9):
        stop(f"Node.js is too old (v{out}); 20.9 or later is needed.")
    return node, npm


def build_web(d, npm):
    folder = ROOT / d
    env = server_env()
    if run([npm, "ci", "--no-audit", "--no-fund"], cwd=folder, env=env) != 0:
        stop(f"npm ci failed in {d}")
    env["NEXT_OUTPUT"] = "standalone"
    if run([npm, "run", "build"], cwd=folder, env=env) != 0:
        print("Build stopped; trying once more (a Next.js security reminder stops the first build once)...")
        if run([npm, "run", "build"], cwd=folder, env=env) != 0:
            stop(f"the {d} build failed")
    sa = folder / ".next" / "standalone"
    for x in (sa / ".next" / "static", sa / "public"):
        if x.exists():
            shutil.rmtree(x)
    (sa / ".next").mkdir(parents=True, exist_ok=True)
    shutil.copytree(folder / ".next" / "static", sa / ".next" / "static")
    if (folder / "public").exists():
        shutil.copytree(folder / "public", sa / "public")


# ---- commands -----------------------------------------------------------------------------------------------------------------------

def cmd_setup(api_only=False):
    # The settings file is made here, so it is there to open and edit before the first up.
    made = not ENV_FILE.exists()
    init_env()
    if made:
        print(f"Made {ENV_FILE} from the example (the admin password and the API token are filled in).")
    if sys.version_info[:2] != (3, 13) and not venv_python():
        stop(f"Python 3.13 is needed for the backend (this is {sys.version_info[0]}.{sys.version_info[1]}). Run this file with Python 3.13, "
             "for example: py -3.13 run.py setup")
    if not venv_python():
        if run([sys.executable, "-m", "venv", BACKEND / ".venv"]) != 0:
            stop("Could not create the virtual environment.")
    vpy = venv_python()
    print("Installing the backend's Python packages (a few minutes the first time)...")
    env = dict(os.environ, PIP_DISABLE_PIP_VERSION_CHECK="1")
    run([vpy, "-m", "pip", "install", "--quiet", "--upgrade", "pip"], env=env)
    if run([vpy, "-m", "pip", "install", "--quiet", "-r", BACKEND / "requirements.lock"], env=env) != 0:
        stop("pip install failed: see the messages above (a proxy? set HTTPS_PROXY; a package that must be built? note its name and tell the team).")
    if api_only:
        print("Setup done (the API only: the admin app and the frontend were not built). Next: python run.py up --api-only")
        return
    _, npm = check_node()
    print("Building the admin app and the frontend (several minutes)...")
    build_web("admin", npm)
    build_web("frontend", npm)
    print("Setup done. Next: python run.py up")


def cmd_up(api_only=False, gateway=False, logs=True):
    """api_only: the API alone. The admin app and the frontend are not looked for or started, and Node.js is not needed."""
    vpy = venv_python()
    if not vpy:
        stop("Run setup first: python run.py setup" + (" --api-only" if api_only else ""))
    node = None
    if not api_only:
        for d in ("admin", "frontend"):
            if not (ROOT / d / ".next" / "standalone" / "server.js").exists():
                stop(f"The {d} app is not built: run setup first.")
        node, _ = check_node()
    init_env()
    if gateway:
        check_gateway(vpy)
    env = server_env()
    names = SERVICES[:1] if api_only else SERVICES
    offsets = log_ends(names)   # the live logs below begin with this start
    print("Starting:")
    start("api", [vpy, "-m", "uvicorn", "procintel.api.app:app", "--host", "127.0.0.1", "--port", API_PORT], BACKEND, env)
    if not api_only:
        web = dict(env, HOSTNAME="127.0.0.1")
        start("admin", [node, "server.js"], ROOT / "admin" / ".next" / "standalone",
              dict(web, API_URL=f"http://127.0.0.1:{API_PORT}", PORT=ADMIN_PORT))
        start("frontend", [node, "server.js"], ROOT / "frontend" / ".next" / "standalone",
              dict(web, PROCINTEL_API_URL=f"http://127.0.0.1:{API_PORT}", PROCINTEL_MONITORING_TOKEN=env["PROCINTEL_API_TOKEN"], PORT=FRONTEND_PORT))
    print("Waiting for the API", end="", flush=True)
    for _ in range(90):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{API_PORT}/health", timeout=3).read()
            break
        except Exception:
            print(".", end="", flush=True)
            time.sleep(2)
    else:
        print()
        stop("The API did not answer in 3 minutes. See .native/logs/api.err.log")
    print(f"\nAPI is up:  http://127.0.0.1:{API_PORT}")
    cmd_password(api_only)
    if logs and sys.stdout.isatty():   # not when a script reads the output: it would wait for ever
        follow(names, offsets)


def cmd_password(api_only=False):
    if not ENV_FILE.exists():
        stop("Not set up yet: run up first.")
    v = read_env()
    if api_only:
        print("\n" + "=" * 62)
        print(" PRISM API IS READY (no admin app, no frontend).\n")
        print(f"   API          http://127.0.0.1:{API_PORT}   (health: /health)")
        print(f"   Token        the PROCINTEL_API_TOKEN line of {ENV_FILE}, sent as: Authorization: Bearer <token>")
        print(f"   AI models    {'the company gateway (PROCINTEL_GATEWAY_* in .env)' if v.get('PROCINTEL_MODEL_SOURCE') == 'gateway' else 'set in .env, or later in the admin app'}\n")
        print(" LATER   (in the PRISM folder)")
        print("   Stop:              python run.py down")
        print("   Start again:       python run.py up --api-only")
        print("=" * 62)
        return
    print("\n" + "=" * 62)
    print(" PRISM IS READY.  Please copy this now:\n")
    print(f"   Admin page   http://127.0.0.1:{ADMIN_PORT}")
    print(f"      Username  {v.get('PROCINTEL_ADMIN_USER', 'admin')}")
    print(f"      Password  {v.get('PROCINTEL_ADMIN_PASSWORD', '')}\n")
    print(f"   The app      http://127.0.0.1:{FRONTEND_PORT}\n")
    print(" WHAT TO DO NEXT (the first time only)")
    print("   1. Open the admin page and sign in with the username and password above.")
    print("   2. Go to Settings, then Models. Enter your AI models (answer, search, check, and the decision model endpoint if you have one).")
    print("      Do the search model first: it cannot be changed once data is loaded.")
    print("   3. Go to the Data page and switch data intake on. PRISM then loads the World Bank data (watch the Jobs page).")
    print("      (For a quick first try, set 'Reports to load first' to 20 in Settings before this.)")
    print("   4. Open the app and start using it.\n")
    print(" LATER   (in the PRISM folder)")
    print("   Stop:              python run.py down")
    print("   Start again:       python run.py up")
    print(f" The password is also saved in {ENV_FILE} (the PROCINTEL_ADMIN_PASSWORD line). Keep it private.")
    print("=" * 62)


def cmd_status():
    for n in ("api", "admin", "frontend"):
        pid = pid_of(n)
        print(f"{n}: running (pid {pid})" if pid else f"{n}: not running")
    try:
        print(urllib.request.urlopen(f"http://127.0.0.1:{API_PORT}/health", timeout=5).read().decode())
    except Exception:
        print("API not answering")


def cmd_logs(name, live=False):
    if live:
        if name and name not in SERVICES:
            stop(f"There is no program called {name}: use one of {', '.join(SERVICES)}.")
        names = (name,) if name else SERVICES
        # a few earlier lines first, so that the screen is not empty
        offsets = {path: max(0, size - 2000) for path, size in log_ends(names).items()}
        follow(names, offsets)
        return
    name = name or "api"
    for f in (f"{name}.log", f"{name}.err.log"):
        p = LOGS / f
        if p.exists():
            print(f"== {f}")
            print("\n".join(p.read_text(encoding="utf-8", errors="replace").splitlines()[-60:]))


def main(argv):
    flags = [a for a in argv if a.startswith("--")]
    argv = [a for a in argv if not a.startswith("--")]
    command = argv[0] if argv else "up"
    if command == "setup":
        cmd_setup(api_only="--api-only" in flags)
    elif command == "up":
        cmd_up(api_only="--api-only" in flags, gateway="--gateway" in flags, logs="--no-logs" not in flags)
    elif command == "password":
        cmd_password()
    elif command == "status":
        cmd_status()
    elif command == "logs":
        cmd_logs(argv[1] if len(argv) > 1 else None, live="--follow" in flags)
    elif command == "down":
        for n in ("frontend", "admin", "api"):
            stop_named(n)
    else:
        stop("usage: python run.py setup [--api-only] | up [--api-only] [--gateway] [--no-logs] | status | logs [--follow] [api|admin|frontend] | password | down")


if __name__ == "__main__":
    main(sys.argv[1:])
