"""The Procurement Specialist journey: PPSD record, rule checks, award timing, brief and outcome (docs/proposal/specialist-journey-design.md).

Rules and thresholds are data (rules/*.json) with the document, edition and paragraph they come from; every check returns findings
(procintel.journey.findings) and never guesses a missing input. PRISM recommends and verifies; the specialist decides and signs.
"""
