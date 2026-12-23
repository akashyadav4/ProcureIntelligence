from fastapi.testclient import TestClient

from procintel.journey import evidence, ppsd

PID = "P181295/SB-HCC-458890-CS-CDS"
COMP = [{"packageId": f"P{i}/X", "projectName": "Roads", "method": "RFB", "tenderToAwardDays": 100 + i if i % 5 else None, "valueUsd": 1_000_000, "description": "d", "reason": "r"}
        for i in range(1, 11)]
LESSONS = [{"text": "Design incomplete at bidding led to variations.", "citation": {"id": "c1", "docId": "d1", "quote": "q"}, "why": ["same country"], "stage": "bidding"},
           {"text": "Uncited thing.", "citation": None, "why": [], "stage": None}]


def pack(comps=COMP, lessons=LESSONS):
    return evidence.pack(PID, comparables_fn=lambda _: comps, lessons_fn=lambda _: lessons)


def test_unknown_package_returns_none(journey_db):
    assert evidence.pack(PID, comparables_fn=lambda _: None, lessons_fn=lambda _: []) is None


def test_gap_listed_when_fewer_than_10_comparables(journey_db):
    gaps = pack(COMP[:4])["gaps"]
    assert any("Fewer than 10 comparable packages" in g and "4" in g for g in gaps)
    assert not any("Fewer than 10" in g for g in pack()["gaps"])


def test_gap_listed_when_no_ppsd_and_cleared_when_one_exists(journey_db):
    assert any("PPSD" in g for g in pack()["gaps"])
    ppsd.save("P181295", {"form": "short", "contracts": []}, "ana")
    assert not any("PPSD record" in g for g in pack()["gaps"])


def test_untimed_comparables_and_missing_bid_counts_are_stated(journey_db):
    gaps = pack()["gaps"]
    assert any("2 of 10 comparable packages have no timed" in g for g in gaps)
    assert any("bid counts" in g.lower() for g in gaps)


def test_every_lesson_has_a_citation_or_is_marked_uncited(journey_db):
    out = pack()["lessons"]
    assert [l["cited"] for l in out] == [True, False] and out[0]["citation"]["id"] == "c1"


def test_lessons_unavailable_is_a_gap_not_an_empty_list_of_good_news(journey_db):
    out = pack(lessons=None)
    assert out["lessons"] == [] and any("Lessons are unavailable" in g for g in out["gaps"])


def test_endpoints_and_export_starts_with_PK(journey_db, monkeypatch):
    from procintel.api.routes import journey as routes
    monkeypatch.setattr(routes, "_comparables", lambda _: COMP)
    monkeypatch.setattr(routes, "_lessons", lambda _: LESSONS)
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    got = c.get(f"/v1/journey/packages/{PID}/evidence-pack").json()
    assert len(got["comparables"]) == 10 and got["gaps"]
    r = c.get(f"/v1/journey/packages/{PID}/evidence-pack/export")
    assert r.status_code == 200 and r.content[:2] == b"PK"
    monkeypatch.setattr(routes, "_comparables", lambda _: None)
    assert c.get(f"/v1/journey/packages/{PID}/evidence-pack").status_code == 404


def test_without_lessons_the_pack_says_they_are_still_coming_not_unavailable(journey_db):
    out = evidence.pack(PID, comparables_fn=lambda _: COMP, lessons_fn=None)
    assert out["lessonsPending"] is True and out["lessons"] == [] and len(out["comparables"]) == 10
    assert not any("Lessons are unavailable" in g for g in out["gaps"])
    assert pack()["lessonsPending"] is False


def test_endpoint_can_answer_without_waiting_for_the_model(journey_db, monkeypatch):
    from procintel.api.routes import journey as routes
    asked = []
    monkeypatch.setattr(routes, "_comparables", lambda _: COMP)
    monkeypatch.setattr(routes, "_lessons", lambda i: asked.append(i) or LESSONS)
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    quick = c.get(f"/v1/journey/packages/{PID}/evidence-pack?lessons=false").json()
    assert quick["lessonsPending"] is True and not asked
    assert len(c.get(f"/v1/journey/packages/{PID}/evidence-pack").json()["lessons"]) == 2 and asked
