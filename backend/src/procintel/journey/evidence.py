"""Step 1, support the PPSD: the evidence pack for a package: comparable procurements, lessons with their citations, and the gaps stated plainly.

The gaps list is part of the pack, never left out: fewer than 10 comparables, comparables with no timed period, comparables whose bids are not known, no PPSD record,
lessons unavailable.
"""
from __future__ import annotations

from typing import Callable

from procintel.journey import bid_counts, ppsd, rulepack, step_state

MIN_COMPARABLES = 10


def pack(package_id: str, comparables_fn: Callable[[str], list[dict] | None], lessons_fn: Callable[[str], list[dict] | None]) -> dict | None:
    """The pack, or None for an unknown package (comparables_fn returned None). lessons_fn returns None when lessons cannot be made (no model, no data)."""
    comparables = comparables_fn(package_id)
    if comparables is None:
        return None
    lessons = lessons_fn(package_id)
    gaps: list[str] = []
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
    if lessons is None:
        gaps.append("Lessons are unavailable: they need a language model and report data.")
    return {"packageId": package_id, "rulePackVersion": rulepack.get().version, "comparables": comparables,
            "lessons": [{**l, "cited": bool(l.get("citation"))} for l in (lessons or [])], "gaps": gaps}
