import duckdb

from procintel.monitoring import iati_places, places

FILE = """<?xml version="1.0"?>
<iati-activities>
 <iati-activity><iati-identifier>44000-P1</iati-identifier>
  <location><location-id vocabulary="G1" code="111"/><name><narrative>Westlands</narrative></name>
   <point srsName="http://www.opengis.net/def/crs/EPSG/0/4326"><pos>-1.26667 36.799999</pos></point><location-class code="2"/></location>
  <location><location-id vocabulary="G1" code="222"/><name><narrative>Coast Province</narrative></name>
   <point><pos>-3.5 39.5</pos></point><location-class code="1"/></location>
  <location><name><narrative>Nowhere</narrative></name><point><pos>0 0</pos></point></location>
  <location><name><narrative>No point</narrative></name></location>
 </iati-activity>
 <iati-activity><iati-identifier>44000-P2</iati-identifier>
  <location><name><narrative>Other project</narrative></name><point><pos>1 1</pos></point></location>
 </iati-activity>
</iati-activities>"""
REGISTRY = {"result": {"results": [{"name": "worldbank-ke", "resources": [{"url": "http://x/WB-KE.xml"}]},
                                   {"name": "worldbank-zz", "resources": []}]}}


class FakeClient:
    def _get(self, url, params=None, text=False, fresh=False):
        if url == iati_places.REGISTRY:
            return REGISTRY
        raise RuntimeError("no such file")


def get(url):
    if url.endswith("WB-KE.xml"):
        return FILE.encode()
    raise RuntimeError("no such file")


def test_parse_keeps_valid_points_of_wanted_projects_with_their_level():
    rows = iati_places.parse(FILE, "KE", {"P1"})
    assert [(r[0], r[1], r[2]) for r in rows] == [("P1", "place", "Westlands"), ("P1", "region", "Coast Province")]
    assert rows[0][3:5] == (-1.26667, 36.799999) and rows[0][5] == "IATI WB-KE \u00b7 GeoNames 111"
    assert len(iati_places.parse(FILE, "KE")) == 3          # every project; (0, 0) and a location with no point are dropped


def test_parse_reads_utf8_names_from_bytes():
    xml = FILE.replace("Westlands", "Kad\u0131k\u00f6y").encode("utf-8")
    assert iati_places.parse(xml, "TR", {"P1"})[0][2] == "Kad\u0131k\u00f6y"


def test_build_replaces_the_iati_rows_per_country_and_keeps_other_rows(tmp_path):
    db = tmp_path / "t.duckdb"
    con = duckdb.connect(str(db))
    con.execute("CREATE TABLE projects AS SELECT * FROM (VALUES ('P1', 'KE'), ('P3', 'KE'), ('P4', 'SB')) t(project_id, country_code)")
    places.ensure(con)
    con.execute("INSERT INTO project_place VALUES ('P1', 'country', 'Nairobi, Kenya', -1.27, 36.8, 'World Bank country API: capital city', NULL), "
                "('P1', 'place', 'Old', 1, 1, 'IATI WB-KE \u00b7 GeoNames 9', NULL), ('P4', 'place', 'Honiara', -9.4, 160, 'IATI WB-SB \u00b7 GeoNames 5', NULL)")
    con.close()
    out = iati_places.build(db, FakeClient(), get=get)
    assert out == {"stored": 2, "no_file": ["SB"], "failed": []}
    got = places.of_projects(["P1", "P4"], db)
    assert [(p["level"], p["place"]) for p in got["P1"]] == [("place", "Westlands"), ("region", "Coast Province"), ("country", "Nairobi, Kenya")]
    assert [p["place"] for p in got["P4"]] == ["Honiara"]       # a country without a file keeps its earlier rows
    assert iati_places.build(db, FakeClient(), get=get)["stored"] == 2    # rebuilding replaces, never doubles
    assert len(places.of_projects(["P1"], db)["P1"]) == 3


def test_a_file_that_cannot_be_read_keeps_the_earlier_rows(tmp_path):
    db = tmp_path / "t.duckdb"
    con = duckdb.connect(str(db))
    con.execute("CREATE TABLE projects AS SELECT * FROM (VALUES ('P1', 'KE')) t(project_id, country_code)")
    places.ensure(con)
    con.execute("INSERT INTO project_place VALUES ('P1', 'place', 'Old', 1, 1, 'IATI WB-KE \u00b7 GeoNames 9', NULL)")
    con.close()

    def broken(url):
        raise RuntimeError("timeout")
    out = iati_places.build(db, FakeClient(), get=broken)
    assert out["stored"] == 0 and out["failed"] and places.of_projects(["P1"], db)["P1"][0]["place"] == "Old"


def test_names_saved_as_utf8_and_read_as_latin1_are_repaired_and_others_kept():
    xml = FILE.replace("Westlands", "Pish\u00c4\u00abn").replace("Coast Province", "S\u00e3o Paulo").encode("utf-8")
    assert [r[2] for r in iati_places.parse(xml, "PK", {"P1"})] == ["Pish\u012bn", "S\u00e3o Paulo"]
