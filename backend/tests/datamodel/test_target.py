"""The target architecture definition (procintel.datamodel.target) and its checks."""
import pytest

from procintel.core import intake
from procintel.datamodel import target

GOOD = """
layers: [{id: a, label: A}, {id: sources, label: Sources}]
nodes:
  - {id: s1, layer: sources, label: S, status: built, doc: README.md}
  - {id: x, layer: a, label: X, status: planned}
edges:
  - {from: s1, to: x}
"""


def test_the_shipped_definition_is_valid():
    d = target.describe()
    assert {l["id"] for l in d["layers"]} >= {"sources", "bronze", "silver", "gold", "serving", "consumers"}
    assert sum(d["counts"].values()) == len(d["nodes"]) and d["edges"]


@pytest.mark.parametrize("bad, problem", [
    (GOOD.replace("to: x", "to: nope"), "unknown part 'nope'"),
    (GOOD.replace("status: planned", "status: done"), "status must be one of"),
    (GOOD.replace("layer: a,", "layer: zz,"), "unknown layer"),
    (GOOD.replace("doc: README.md", "doc: docs/missing.md#x"), "docs/missing.md not found"),
    (GOOD.replace("id: x,", "id: s1,").replace("to: x", "to: s1"), "defined twice"),
])
def test_a_broken_definition_is_refused(tmp_path, bad, problem):
    f = tmp_path / "t.yaml"
    f.write_text(bad)
    with pytest.raises(ValueError, match=problem):
        target.load(f)


def test_sources_show_paused_while_intake_is_off(tmp_path):
    f = tmp_path / "t.yaml"
    f.write_text(GOOD)
    assert not any(n["paused"] for n in target.describe(f)["nodes"])
    intake.set_on(False, "tester")
    nodes = {n["id"]: n for n in target.describe(f)["nodes"]}
    assert nodes["s1"]["paused"] and not nodes["x"]["paused"]
