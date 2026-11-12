"""The target architecture definition (procintel.datamodel.target): its checks, and saving from the portal's edit mode."""
import pytest
import yaml

from procintel.core import intake
from procintel.datamodel import target

GOOD = """
about: {title: T}
layers: [{id: a, label: A}, {id: sources, label: Sources}, {id: fb, label: Feedback, band: true}]
nodes:
  - {id: s1, layer: sources, label: S, status: have, doc: README.md, today: read, missing: nothing}
  - {id: x, layer: a, label: X, status: missing}
edges:
  - {from: s1, to: x}
"""


@pytest.fixture
def tfile(tmp_path):
    f = tmp_path / "t.yaml"
    f.write_text(GOOD)
    return f


def test_the_shipped_definition_is_valid():
    d = target.describe()
    assert {l["id"] for l in d["layers"]} >= {"sources", "bronze", "silver", "gold", "serving", "ai", "feedback"}
    assert sum(d["counts"].values()) == len(d["nodes"]) and d["edges"]
    assert all(n["today"] and n["missing"] for n in d["nodes"]), "every part says what exists today and what is missing"
    assert {"title", "outcomes", "stakeholders"} <= set(d["about"])


@pytest.mark.parametrize("bad, problem", [
    (GOOD.replace("to: x", "to: nope"), "unknown part 'nope'"),
    (GOOD.replace("status: missing", "status: done"), "status must be one of"),
    (GOOD.replace("layer: a,", "layer: zz,"), "unknown layer"),
    (GOOD.replace("doc: README.md", "doc: docs/missing.md#x"), "docs/missing.md not found"),
    (GOOD.replace("doc: README.md", "doc: ../outside.md"), "not found"),
    (GOOD.replace("id: x,", "id: s1,").replace("to: x", "to: s1"), "defined twice"),
    (GOOD.replace("id: x,", "id: Bad Id,").replace("to: x", "to: Bad Id"), "lower-case letters"),
    (GOOD.replace("label: X,", "label: '',"), "a name is needed"),
    (GOOD.replace("status: missing}", "status: missing, colour: red}"), "unknown field"),
    (GOOD.replace("to: x}", "to: s1}"), "two different parts"),
    (GOOD + "  - {from: s1, to: x}\n", "drawn twice"),
])
def test_a_broken_definition_is_refused(tmp_path, bad, problem):
    f = tmp_path / "t.yaml"
    f.write_text(bad)
    with pytest.raises(ValueError, match=problem):
        target.load(f)


def test_sources_show_paused_while_intake_is_off(tfile):
    assert not any(n["paused"] for n in target.describe(tfile)["nodes"])
    intake.set_on(False, "tester")
    nodes = {n["id"]: n for n in target.describe(tfile)["nodes"]}
    assert nodes["s1"]["paused"] and not nodes["x"]["paused"]


def test_save_adds_a_card_and_an_arrow_and_keeps_a_backup(tfile, tmp_path):
    d = target.describe(tfile)
    nodes = [{k: n[k] for k in target.NODE_FIELDS if k in n} for n in d["nodes"]]
    nodes.append({"id": "y", "layer": "fb", "label": " New ", "status": "partial", "today": "some", "missing": "",
                  "items": ["a", " "], "doc": ""})
    edges = [{"from": e["from"], "to": e["to"], "label": e["label"]} for e in d["edges"]]
    edges.append({"from": "x", "to": "y", "label": "feeds"})
    backup = tmp_path / "backup.yaml"
    out = target.save(nodes, edges, d["version"], "tester", path=tfile, backup=backup)
    assert backup.read_text() == GOOD
    saved = yaml.safe_load(tfile.read_text())
    assert saved["about"] == {"title": "T"} and saved["updated"]["by"] == "tester"
    assert saved["nodes"][-1] == {"id": "y", "layer": "fb", "label": "New", "status": "partial", "today": "some",
                                  "items": ["a"]}
    assert saved["edges"][-1] == {"from": "x", "to": "y", "label": "feeds"}
    assert out["counts"] == {"have": 1, "partial": 1, "missing": 1} and out["version"] != d["version"]


def test_save_refuses_a_stale_version_or_a_broken_edit_and_writes_nothing(tfile, tmp_path):
    d = target.describe(tfile)
    backup = tmp_path / "backup.yaml"
    with pytest.raises(target.Conflict):
        target.save(d["nodes"], [], "0" * 12, "tester", path=tfile, backup=backup)
    with pytest.raises(ValueError, match="unknown part"):
        target.save([{"id": "s1", "layer": "sources", "label": "S", "status": "have"}],
                    [{"from": "s1", "to": "gone"}], d["version"], "tester", path=tfile, backup=backup)
    assert tfile.read_text() == GOOD and not backup.exists()
