"""Everything the API derives from the database, built once and swapped in whole on reload."""
from __future__ import annotations

import threading
import time
from pathlib import Path

from procintel.answering.answer import idf
from procintel.answering.retrieve import DB_PATH, Retriever
from procintel.core import db, intake, visibility
from procintel.ingestion import wgi
from procintel.insights.dashboard import Dashboard
from procintel.learning import feedback_review
from procintel.prediction import evidence, predict, rebid, stages, stats
from procintel.prediction.flag_evidence import FlagEvidence
from procintel.prediction.similar import Similar


class NoDataYet(RuntimeError):
    """The database holds no documents yet (a new install, data intake still off): answered as 503 until the first build is done."""


def _has_documents(db_path: Path) -> bool:
    """True when there is something to serve: reports, or, after a finished build, project records alone (a data set of a few
    ongoing projects has no completion report)."""
    try:
        con = db.connect(db_path, read_only=True)
        try:
            if con.execute("SELECT count(*) FROM documents").fetchone()[0]:
                return True
            return intake.build_done(db_path) and bool(con.execute("SELECT count(*) FROM projects").fetchone()[0])
        finally:
            con.close()
    except Exception:  # noqa: BLE001 - no file or no table is the case this reports
        return False


class State:
    """Everything derived from the database, loaded once at startup."""

    def __init__(self, db_path: Path):
        con = db.connect(db_path, read_only=True)
        self.options = stats.options(con)
        self.bench = stats.benchmarks(con)
        self.governance = stats.governance(con)
        self.wgi = wgi.latest(con)
        self.rebid = rebid.by_country(con)
        self.rebid_cost = rebid.cost(con)
        self.amendments = evidence.by_country(con, "amendment")
        self.similar = Similar(db_path)
        self.flag_evidence = FlagEvidence(db_path)
        self.stage_stats = stages.build(con)  # typical stage durations per comparable group
        con.close()
        self.dashboard = Dashboard(db_path)  # home page: rankings, trends, heat map (procintel.insights)
        self.retriever = Retriever(db_path)
        self.retriever.demoted = feedback_review.load_demoted()  # flagged citations moved to the end of search results
        idf(self.retriever)  # term weights for picking answer sentences
        self.timeline_model = predict.load()  # None until `python -m procintel.prediction.predict` has been run
        self.goal_history = None  # the model's training history, loaded on the first goal-seeking request
        self.region = {c["code"]: c["region"] for c in self.options["countries"]}
        self.country_name = {c["code"]: c["name"] for c in self.options["countries"]}


_state: State | None = None
_scoped: dict[frozenset, State] = {}   # one per project list a limited caller sees (core/visibility.py), built when first asked for
SCOPED_KEEP = 3                        # states kept for limited callers; the oldest goes when a new project list arrives
reload_lock = threading.Lock()


def _build(db_path: Path) -> "State":
    """A State from the database. While no full build has finished (a new install, or a first build that stopped midway) a
    database that cannot be read yet is "no data yet", not a crash: the API starts and answers 503 until the build is done."""
    if not _has_documents(db_path):
        raise NoDataYet("no data yet: switch data intake on (admin portal, Data page) to build it from the World Bank sources")
    try:
        return State(db_path)
    except Exception as e:  # noqa: BLE001
        if intake.build_done(db_path):
            raise   # a finished build that cannot be read is a real fault
        raise NoDataYet("the first data build has not finished: switch data intake on (admin portal, Data page) to continue it") from e


def state(db_path: Path = DB_PATH) -> State:
    global _state
    scope = visibility.active()
    if scope is not None:      # a limited caller: everything derived from the chosen projects only
        with reload_lock:
            s = _scoped.get(scope)
            if s is None:
                with visibility.use(scope):
                    s = _scoped[scope] = _build(db_path)
                while len(_scoped) > SCOPED_KEEP:
                    _scoped.pop(next(iter(_scoped)))
        return s
    if _state is None:
        with reload_lock:
            if _state is None:
                _state = _build(db_path)
    return _state


def reload_state(db_path: Path = DB_PATH) -> float:
    """Rebuild everything derived from the database and swap it in; seconds taken. Requests keep using the old state
    while the new one builds. Settings (procintel.api.config) live in the modules, so they are kept."""
    global _state
    t = time.time()
    with reload_lock:
        _state = _build(db_path)
        _scoped.clear()        # rebuilt on the next request of a limited caller
    return time.time() - t
