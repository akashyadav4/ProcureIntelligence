"""Plan check: review a procurement plan someone provides against a checklist, for one package.

    reader    the uploaded file (any format we can read) -> text
    locate    in a big plan, the general section and the rows that mention the package
    extract   the facts the plan states about the package, each with the words it was copied from
    history   the plan's dates and method against what past packages did
    evaluate  each check of the checklist: Pass, Flag or Not checkable, with a reason and evidence
    run       the whole thing, for the API

The checks are data (checks.json, with overrides in the data folder), and the prompts are the editable prompts plan_extract and
plan_check, so the checklist and the wording change without code. A check never passes without evidence taken from the plan.
"""
