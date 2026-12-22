"""Which journey steps apply to a package, from its review route and method (the journeys document's flows: prior review steps do not exist under post review)."""
from __future__ import annotations

from procintel.journey import methods

TITLES = {1: "Support the PPSD", 2: "Review the PPSD", 3: "Clear the Procurement Plan", 4: "Prior review of bidding documents",
          5: "Review the evaluation report", 6: "Award, standstill and complaints", 7: "Sign the planning brief", 8: "Learn from the outcome"}


def for_package(review_type: str | None, method: str | None) -> dict[int, dict]:
    out = {n: {"state": "applies", "reason": ""} for n in TITLES}
    review = (review_type or "").strip().lower()
    if review not in ("prior", "post"):
        for n in (4, 5):
            out[n]["reason"] = "review route not set"
    elif review == "post":
        for n in (4, 5):
            out[n] = {"state": "sampled", "reason": "Bank reviews a sample after award"}
    if methods.code(method) == "RFQ":
        out[4] = {"state": "not_applicable", "reason": "no Standard Procurement Document review for quotations"}
    return out
