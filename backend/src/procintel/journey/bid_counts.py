"""How many bids a procurement received, counted from its Contract Award notice.

A notice lists the awarded, the evaluated and the rejected bidders, each bid with its price line. A joint venture is several names against one price, so the price lines are
counted, never the names, and no name is kept. A notice that lists only the winner does not say how many others bid, so it gives no count.
"""
from __future__ import annotations

import re

_OTHERS = re.compile(r"\| (?:Evaluated|Rejected) (?:Bidder|Firm)")
_BID = re.compile(r"\| Evaluated Bid Price \|")


def in_notice(text: str) -> int | None:
    return len(_BID.findall(text)) or None if _OTHERS.search(text) else None


def by_package(rows: list[tuple]) -> dict[str, int]:
    """{package id: bids} from (package id, notice version, description, text). The latest version of a notice counts; a package awarded in lots has no single count."""
    latest: dict[tuple, tuple] = {}
    for package_id, version, description, text in rows:
        number = int(version) if str(version or "").isdigit() else 0
        key = (package_id, description)
        if key not in latest or number >= latest[key][0]:
            latest[key] = (number, text)
    lots: dict[str, list] = {}
    for (package_id, _), (_, text) in latest.items():
        lots.setdefault(package_id, []).append(in_notice(text))
    return {p: counts[0] for p, counts in lots.items() if len(counts) == 1 and counts[0]}


def of(package_ids: list[str]) -> dict[str, int]:
    """The counts PRISM holds for these packages; empty when there is no data yet."""
    from procintel.core import db
    if not package_ids:
        return {}
    try:
        con = db.connect(read_only=True)
        try:
            return by_package(con.execute(
                f"SELECT m.package_id, n.notice_version, n.description, n.text FROM notice_m m JOIN notices n USING (notice_id) "
                f"WHERE n.notice_type = 'Contract Award' AND m.package_id IN ({', '.join('?' * len(package_ids))})", package_ids).fetchall())
        finally:
            con.close()
    except Exception:   # no finished build yet: the check says there is no count
        return {}
