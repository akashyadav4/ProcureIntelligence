import pytest

from procintel.api import config
from procintel.core import scope


def test_project_ids_are_read_from_commas_semicolons_and_spaces_in_upper_case_once_each():
    assert scope.parse(" p133195, P160911;p133195  P000001 ") == ["P133195", "P160911", "P000001"]
    assert scope.parse(None) == [] and scope.parse("") == [] and scope.parse(" , ") == []


def test_a_project_id_is_the_letter_p_and_six_digits():
    scope.check("P133195, p160911")
    scope.check("")
    scope.check(None)
    with pytest.raises(ValueError, match="X1234"):
        scope.check("P133195, X1234")
    with pytest.raises(ValueError, match="P13319"):
        scope.check("P13319")      # five digits


def test_without_a_limit_every_report_belongs_and_with_one_only_the_chosen_projects_do(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    assert scope.projects() == [] and scope.covers("P999999") and scope.covers(None)
    monkeypatch.setenv(scope.ENV, "P133195")
    assert scope.covers("P133195") and scope.covers("P000001,P133195")       # a report can name several projects
    assert not scope.covers("P000001") and not scope.covers(None)


def test_the_setting_is_in_background_work_refuses_a_bad_id_and_sets_the_environment(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    setting = next(s for s in config._settings() if s.key == "only_projects")
    assert setting.group == "Background work" and setting.get() == ""
    with pytest.raises(ValueError):
        setting.guard("P1")
    setting.guard("P133195,P160911")
    setting.set("P133195,P160911")
    assert setting.get() == "P133195,P160911" and scope.projects() == ["P133195", "P160911"]
    setting.set("")
    assert scope.projects() == []


def test_a_chosen_project_keeps_all_its_notices_and_any_other_project_the_usual_cap(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    assert scope.notice_cap("P124639") == scope.NOTICES_PER_PROJECT == 300
    monkeypatch.setenv(scope.ENV, "P124639,P167817")
    assert scope.notice_cap("P124639") == scope.notice_cap("P167817") == scope.NOTICES_PER_CHOSEN
    assert scope.notice_cap("P000001") == 300
