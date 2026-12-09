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


def test_other_package_gets_one_point_the_most_precise_one_or_nothing():
    cap = {"level": "country", "place": "Nairobi, Kenya", "lat": -1.27, "lon": 36.8, "source": "World Bank country API: capital city"}
    one = {"level": "place", "place": "Dadale", "lat": -8.12, "lon": 159.12, "source": "IATI WB-SB \u00b7 GeoNames 1"}
    reg = {"level": "region", "place": "Malaita Province", "lat": -9.0, "lon": 161.0, "source": "IATI WB-SB \u00b7 GeoNames 2"}
    s = snap(pid="P1/X", places=[one, reg, cap])
    f = s["sites"]["features"]
    assert len(f) == 1 and f[0]["properties"]["precision"] == "place" and f[0]["geometry"]["coordinates"] == [159.12, -8.12]
    assert f[0]["properties"]["scope"] == "project" and "basis" not in f[0]["properties"] and s["activities"] == []
    assert [x["id"] for x in s["sources"]] == ["package-record", "place-1"] and s["sources"][1]["label"] == one["source"]
    two = snap(pid="P1/X", places=[reg, {**reg, "place": "Temotu Province", "lat": -11.0, "lon": 165.0}, cap])["sites"]["features"]
    assert len(two) == 1 and two[0]["properties"]["basis"] == "centre of 2 regions"
    assert two[0]["geometry"]["coordinates"] == [163.0, -10.0] and two[0]["properties"]["name"].startswith("Centre of 2 regions")
    assert snap(pid="P1/X", places=[cap])["sites"]["features"][0]["properties"]["precision"] == "country"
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
