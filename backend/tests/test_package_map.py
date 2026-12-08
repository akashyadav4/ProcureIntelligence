from datetime import date

import pytest

from procintel.packages import site_map

ID = "P181295/SB-HCC-458890-CS-CDS"
BASE = {"projectId": "P181295", "tenderStart": "2026-08-01", "awardDate": None, "contractEnd": None}
TODAY = date(2026, 12, 6)


def snap(as_of=None, sat=False, places=None, pid=ID, base=BASE):
    return site_map.snapshot(pid, base, as_of, sat, places=places, today=TODAY)


def test_sample_package_has_sites_activities_and_history(monkeypatch):
    monkeypatch.delenv("PROCINTEL_MAP_SATELLITE_URL", raising=False)
    s = snap(date(2026, 6, 30))
    assert s["mode"] == "as_of" and s["snapshotStatus"] == "available" and s["stage"]["code"] == "planning"
    a = s["activities"][0]
    assert a["status"] == "planned" and a["actualStartOn"] is None and a["progress"] is None
    assert [x["id"] for x in s["sources"]] == ["package-record", "plan-v1"]
    latest = snap()
    assert latest["mode"] == "latest" and latest["stage"]["code"] == "bidding"
    a = latest["activities"][0]
    assert a["status"] == "in_progress" and a["progress"]["completed"] == 40 and a["progress"]["unit"] == "percent"
    assert latest["activities"][1]["geometry"] is None


def test_satellite_rules(monkeypatch):
    monkeypatch.delenv("PROCINTEL_MAP_SATELLITE_URL", raising=False)
    assert snap(sat=False)["layers"]["satellite"]["status"] == "not_requested"
    assert snap(sat=True)["layers"]["satellite"]["status"] == "available"        # default Esri tiles
    monkeypatch.setenv("PROCINTEL_MAP_SATELLITE_URL", "")
    assert snap(sat=True)["layers"]["satellite"]["reason"] == "provider_unavailable"
    assert snap()["layers"]["baseMap"]["tileUrlTemplate"].startswith("https://tile.openstreetmap.org/")
    assert snap(date(2026, 6, 20), sat=True)["layers"]["satellite"]["reason"] == "no_usable_scene"
    monkeypatch.setenv("PROCINTEL_MAP_SATELLITE_URL", "https://t/{captured}/{z}/{x}/{y}.png")
    sat = snap(sat=True)["layers"]["satellite"]
    assert sat["status"] == "available" and sat["layer"]["capturedOn"] == "2026-06-24" and "2026-06-24" in sat["layer"]["tileUrlTemplate"]


def test_other_package_falls_back_to_the_capital_point_or_nothing():
    place = {"level": "country", "place": "Nairobi, Kenya", "lat": -1.27, "lon": 36.8, "source": "World Bank country API: capital city"}
    s = snap(pid="P1/X", places=[place])
    f = s["sites"]["features"][0]
    assert f["geometry"]["coordinates"] == [36.8, -1.27] and f["properties"]["precision"] == "country" and s["activities"] == []
    empty = snap(pid="P1/X", sat=True)
    assert empty["snapshotStatus"] == "partial" and empty["sites"]["features"] == []
    assert empty["layers"]["satellite"]["reason"] == "no_mapped_locations"


def test_stage_follows_the_package_dates():
    b = {**BASE, "awardDate": "2026-09-01", "contractEnd": "2027-03-01"}
    assert snap(base=b, pid="x")["stage"]["code"] == "contract"
    assert snap(date(2026, 8, 15), base=b, pid="x")["stage"]["code"] == "bidding"
    assert snap(base={"projectId": "P"}, pid="x")["stage"]["code"] == "unknown"


def test_dates_are_checked():
    assert site_map.parse_as_of(None) is None
    with pytest.raises(site_map.BadDate):
        site_map.parse_as_of("2999-01-01")
    with pytest.raises(site_map.BadDate):
        site_map.parse_as_of("nope")


def test_a_day_before_the_package_has_any_record_is_unavailable():
    s = snap(date(2020, 1, 1))
    assert s["snapshotStatus"] == "unavailable" and s["stage"]["code"] == "unknown"
    assert s["sites"]["features"] == [] and s["activities"] == [] and s["timeline"]["startDate"] == "2026-06-10"
