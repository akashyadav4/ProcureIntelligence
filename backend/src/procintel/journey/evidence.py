"""Step 1, support the PPSD: the evidence pack for a package: comparable procurements, lessons with their citations, how similar packages recorded in PRISM turned out, and the gaps stated plainly.

The gaps list is part of the pack, never left out: fewer than 10 comparables, comparables with no timed period, comparables whose bids are not known, no PPSD record,
lessons unavailable.
"""
from __future__ import annotations

import re
from typing import Callable

from procintel.journey import bid_counts, ppsd, rulepack, step_state

MIN_COMPARABLES = 10


# the report sections that say what went wrong or what was learned, best first; the rest (context, components, outputs, costs, comments) only describe a project
_USEFUL = [re.compile(p, re.I) for p in (r"lesson", r"key factors|factors that|issues|challenges|risk|procurement", r"status and rationale|implementation")]


# a supervision report's progress update: its heading names issues, but the text says how far the works have got
_STATUS = re.compile(r"implementation status", re.I)


def useful(lessons: list[dict] | None) -> list[dict] | None:
    """The passages from the sections that carry a lesson or a problem, lessons first, then those whose section is not named; None stays None (lessons could not be made)."""
    if lessons is None:
        return None
    def rank(l: dict) -> int | None:
        section = (l.get("citation") or {}).get("section")
        if section and _STATUS.search(section):
            return None
        return len(_USEFUL) if not section else next((i for i, rx in enumerate(_USEFUL) if rx.search(section)), None)

    ranked = [(rank(l), n, l) for n, l in enumerate(lessons)]
    return [l for rank, _, l in sorted((r for r in ranked if r[0] is not None), key=lambda r: r[:2])]


def pack(package_id: str, comparables_fn: Callable[[str], list[dict] | None], lessons_fn: Callable[[str], list[dict] | None] | None,
         cases_fn: Callable[[str], list[dict]] | None = None) -> dict | None:
    """The pack, or None for an unknown package (comparables_fn returned None). lessons_fn returns None when lessons cannot be made (no model, no data);
    lessons_fn=None leaves them out for now (`lessonsPending`), so the rest does not wait on the model.
    cases_fn returns the recorded outcomes of similar packages (procintel.journey.outcome.cases)."""
    comparables = comparables_fn(package_id)
    if comparables is None:
        return None
    found = lessons_fn(package_id) if lessons_fn else None
    lessons = useful(found)
    gaps: list[str] = []
    if found and len(found) > len(lessons):
        n = len(found) - len(lessons)
        gaps.append(f"{n} passage{'s' if n != 1 else ''} from past reports only describe{'s' if n == 1 else ''} a project, with no problem or lesson, and {'is' if n == 1 else 'are'} left out.")
    counts = bid_counts.of([c["packageId"] for c in comparables])
    comparables = [{**c, "bidsReceived": counts.get(c["packageId"])} for c in comparables]
    if len(comparables) < MIN_COMPARABLES:
        gaps.append(f"Fewer than {MIN_COMPARABLES} comparable packages were found ({len(comparables)}), so benchmarks rest on a small sample.")
    untimed = sum(1 for c in comparables if c.get("tenderToAwardDays") is None)
    if untimed:
        gaps.append(f"{untimed} of {len(comparables)} comparable packages have no timed tender-to-award period.")
    uncounted = sum(1 for c in comparables if c["bidsReceived"] is None)
    if uncounted:
        gaps.append(f"{uncounted} of {len(comparables)} comparable packages have no bid counts: their award notice does not list the bidders, or covers several lots.")
    if ppsd.current(step_state.project_of(package_id)) is None:
        gaps.append("There is no PPSD record for the project yet.")
    if lessons and all((l.get("citation") or {}).get("projectId") == step_state.project_of(package_id) for l in lessons):
        gaps.append("Every lesson below comes from this project's own reports; none from another project was found.")
    if lessons_fn and lessons is None:
        gaps.append("Lessons are unavailable: they need a language model and report data.")
    cases = cases_fn(package_id) if cases_fn else []
    if cases_fn and not cases:
        gaps.append("No outcome of a similar package has been recorded in PRISM yet.")
    return {"packageId": package_id, "rulePackVersion": rulepack.get().version, "comparables": comparables,
            "lessons": [{**l, "cited": bool(l.get("citation"))} for l in (lessons or [])], "cases": cases, "gaps": gaps,
            "lessonsPending": lessons_fn is None}
