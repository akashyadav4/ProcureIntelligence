#!/usr/bin/env python3
"""Fails when the packages PRISM installs are not the approved ones (packages.approved.txt).

python scripts/check_packages.py            compare
python scripts/check_packages.py --update   approve what the lock files list now
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APPROVED = ROOT / "packages.approved.txt"
WEB_APPS = ("frontend", "admin")
HEADER = "# Every package PRISM installs, one per line. Changed on purpose with: python scripts/check_packages.py --update\n"


def normal(name):
    return re.sub(r"[-_.]+", "-", name).lower()


def requirement_name(line):
    return normal(re.match(r"[A-Za-z0-9._-]+", line).group())


def lines(path):
    text = (ROOT / path).read_text(encoding="utf-8")
    return [line.split("#")[0].strip() for line in text.splitlines() if line.split("#")[0].strip()]


def installed():
    """Returns the "<part> <package> <version>" lines the lock files give, and what is wrong with the files."""
    packages, problems = set(), []
    for app in WEB_APPS:
        manifest = json.loads((ROOT / app / "package.json").read_text(encoding="utf-8"))
        lock = json.loads((ROOT / app / "package-lock.json").read_text(encoding="utf-8"))["packages"]
        for section in ("dependencies", "devDependencies"):
            wanted = manifest.get(section, {})
            if wanted != lock[""].get(section, {}):
                problems.append(f"{app}: package.json and package-lock.json disagree on {section} (run npm install there)")
            for name, version in wanted.items():
                if not re.match(r"\d+\.\d+\.\d+", version):
                    problems.append(f"{app}: {name} is {version!r} in package.json, not an exact version")
        for path, entry in lock.items():
            if path and "version" in entry:
                packages.add(f"{app} {path.split('node_modules/')[-1]} {entry['version']}")

    locked = set()
    for line in lines("backend/requirements.lock"):
        match = re.match(r"([A-Za-z0-9._-]+)==([^\s;]+)", line)
        if not match:
            problems.append(f"backend: requirements.lock line is not name==version: {line}")
            continue
        locked.add(normal(match[1]))
        packages.add(f"backend {normal(match[1])} {match[2]}")
    for line in lines("backend/requirements.txt"):
        if requirement_name(line) not in locked:
            problems.append(f"backend: {line} is in requirements.txt but not in requirements.lock")
    return packages, problems


def main():
    packages, problems = installed()
    if "--update" in sys.argv[1:]:
        APPROVED.write_text(HEADER + "".join(f"{line}\n" for line in sorted(packages)), encoding="utf-8", newline="\n")
        print(f"approved list written: {len(packages)} packages")
    else:
        approved = set(lines(APPROVED.name))
        added, removed = sorted(packages - approved), sorted(approved - packages)
        if added or removed:
            print("Packages differ from the approved list.")
            for title, found in (("added or new version", added), ("removed or old version", removed)):
                if found:
                    print(f"\n{title}:")
                    print("\n".join(f"  {line}" for line in found))
            print("\nA new package may not be on every package server. Try it where PRISM has to run, then approve it:")
            print("  python scripts/check_packages.py --update")
            problems.append("packages differ from packages.approved.txt")
    for problem in problems:
        print(f"ERROR: {problem}")
    if not problems:
        print(f"packages are as approved ({len(packages)})")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
