"""Whether a document chosen for a package looks like it belongs to it. It only warns: documents of the right package often leave out the project's name or use their own numbering."""
from __future__ import annotations

import re

_PROJECT_ID = re.compile(r"\bP\d{6}\b")
_STATE_OF = re.compile(r"^(?:the )?(?:(?:federal|federative|democratic|islamic|people's|united|socialist|plurinational|independent) )*(?:republic|kingdom|state) of (?:the )?")


def _plain(text: str) -> str:
    return re.sub(r"\s+", " ", text).lower()


def _code(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _country(name: str) -> str:
    """"Republic of Serbia" and "Yemen, Republic of" are written "Serbia" and "Yemen" in documents."""
    name = _plain(name).split(",")[0]
    return _STATE_OF.sub("", name)


def check(pages: list[str], *, package_id: str, project_name: str | None, country: str | None, reference: str | None = None) -> list[str]:
    """Warnings for the specialist, none when the document names the project, its country or the package. `package_id` is the project id alone for a project document."""
    project, _, own = package_id.partition("/")
    raw = "\n".join(pages)
    text, out = _plain(raw), []
    others = sorted(set(_PROJECT_ID.findall(raw)))
    if others and project not in others:
        out.append(f"This document names project {', '.join(others[:3])}, not {project}. Check it is the right file.")
    if project_name or country:
        named = (project in raw or (own and _code(own) in _code(raw)) or (project_name and _plain(project_name) in text)
                 or (country and re.search(rf"\b{re.escape(_country(country))}\b", text)))
        if not named:
            names = " or ".join(x for x in (f"the project ({project_name})" if project_name else "", _country(country).title() if country else "") if x)
            out.append(f"This document does not name {names}. Check it is the right file.")
    if own and reference and _code(own) not in _code(reference) and _code(reference) not in _code(own):
        out.append(f"It gives the reference {reference}; this package's is {own}. Check it is the right document.")
    return out
