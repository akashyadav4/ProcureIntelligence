"""The "only these projects" limit: a small test data set made of a few chosen World Bank projects.

PROCINTEL_ONLY_PROJECTS holds project ids separated by commas (for example P133195,P160911). Empty (the default) means no limit: the
newest completion reports are loaded as before. With ids, the data build lists the completion report of each chosen project and drops
the reports of every other project; reports uploaded by a person (no source address) are kept. The notices, contract awards and
country indicators follow from the projects in the project table, so they are limited too.

Dev mode (core/visibility.py) limits the download too: while it is on with a project list, and PROCINTEL_ONLY_PROJECTS is empty, the
listings ask for those projects only, so a new install fetches just them, and a project added to the list is fetched at the next
refresh. Unlike PROCINTEL_ONLY_PROJECTS it removes nothing: reports already loaded are kept and kept up to date.
"""
from __future__ import annotations

import os
import re

from procintel.core import visibility

ENV = "PROCINTEL_ONLY_PROJECTS"
PROJECT_ID = re.compile(r"^P\d{6}$")


def parse(text: str | None) -> list[str]:
    """The ids in a text separated by commas, semicolons or spaces, in upper case, once each, in order. Does not judge them."""
    found: list[str] = []
    for part in re.split(r"[,;\s]+", text or ""):
        part = part.strip().upper()
        if part and part not in found:
            found.append(part)
    return found


def only_projects() -> list[str]:
    """The projects of PROCINTEL_ONLY_PROJECTS, the data set to hold; empty when it is not set."""
    return parse(os.environ.get(ENV))


def projects() -> list[str]:
    """The projects to download: those of PROCINTEL_ONLY_PROJECTS, else those of dev mode while it is on; empty when there is no
    limit."""
    return only_projects() or (sorted(visibility.projects()) if visibility.enabled() else [])


def check(value) -> None:
    """Raises ValueError, in words for the person, when a project id is not of the form P and six digits."""
    bad = [p for p in parse(value if isinstance(value, str) else "") if not PROJECT_ID.match(p)]
    if bad:
        raise ValueError(f"A project id is the letter P and six digits, for example P133195. Not understood: {', '.join(bad)}.")


NOTICES_PER_PROJECT = 300      # procurement notices kept for a project of the normal data set
NOTICES_PER_CHOSEN = 2000      # a chosen project is the whole point of a small data set: all its notices (the largest 2022-2025 ones have under 700)


def notice_cap(project_id: str) -> int:
    """How many procurement notices to keep for a project: all of them for a chosen project, the usual cap for any other."""
    return NOTICES_PER_CHOSEN if project_id in projects() else NOTICES_PER_PROJECT


def covers(project_id: str | None) -> bool:
    """True when a report of this project belongs to the data set: always without PROCINTEL_ONLY_PROJECTS; with it, when it names a
    chosen project (a completion report can name several projects, separated by commas). Dev mode does not count: it removes nothing."""
    only = only_projects()
    return not only or any(p in only for p in parse(project_id))
