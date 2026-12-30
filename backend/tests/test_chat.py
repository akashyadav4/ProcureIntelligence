"""The chat calls, with a stand-in for the company gateway. No test reaches a real model."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.chat import agent, lookups
from procintel.core import gateway, paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource
from procintel.portfolio import records

PROJECT = "P156634"
CHAT = "/v1/assistant/conversations"
STREAM = gateway.stream


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture(autouse=True)
def in_one_piece(monkeypatch):
    """The model's messages come whole from `gateway.complete`, which the tests replace. `a_gateway` streams instead."""
    monkeypatch.setattr(gateway, "stream", lambda messages, tools=None: iter([("message", gateway.complete(messages, tools))]))


def call(name, **args):
    return {"role": "assistant", "content": None,
            "tool_calls": [{"id": "c1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def say(text):
    return {"role": "assistant", "content": text}


def model(monkeypatch, *replies):
    """The model gives these replies in turn. Returns what it was sent each time."""
    sent, queue = [], list(replies)

    def complete(messages, tools=None, client=None):
        sent.append((json.loads(json.dumps(messages)), tools))
        return queue.pop(0)

    monkeypatch.setattr(gateway, "complete", complete)
    return sent


def ask(client, chat_id, text, **body):
    answer = client.post(f"{CHAT}/{chat_id}/messages", json={"text": text, **body})
    assert answer.status_code == 200 and answer.headers["content-type"].startswith("text/event-stream"), answer.text
    events = []
    for block in answer.text.strip().split("\n\n"):
        name, data = block.split("\n", 1)
        events.append((name.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return events


def test_an_answer_is_streamed_saved_and_backed_by_records(client, monkeypatch):
    sent = model(monkeypatch, call("summarize", dataset="contracts", group_by="supplier"), say("The largest is this one [1]."))
    chat = client.post(CHAT, json={}).json()
    events = ask(client, chat["id"], "Who won the most?", output="chart")
    assert [n for n, _ in events][-1] == "message" and ("status", {"stage": "searching"}) in events
    message = events[-1][1]
    answer = message["answer"]
    assert answer["status"] == "answered" and answer["citations"][0]["query"]["group_by"] == "supplier"
    assert answer["blocks"][0]["type"] == "chart" and answer["id"] == message["id"]
    given = json.loads(sent[1][0][-1]["content"])
    assert given["source"] == 1 and given["rows"][0]["value_usd"] >= given["rows"][1]["value_usd"]
    opened = client.get(f"{CHAT}/{chat['id']}").json()
    assert [m["role"] for m in opened["messages"]] == ["user", "assistant"]
    assert opened["conversation"]["title"] == "Who won the most?"
    evidence = client.get(f"/v1/evidence/{answer['claim_id']}").json()
    assert evidence["citations"] == answer["citations"] and evidence["checks"]
    assert client.put(f"/v1/assistant/messages/{message['id']}/feedback", json={"value": "helpful"}).status_code == 204
    assert client.get(f"{CHAT}/{chat['id']}").json()["messages"][1]["feedback"] == "helpful"
    assert client.get(CHAT).json()["items"][0]["id"] == chat["id"]


def test_an_answer_without_a_source_is_no_answer(client, monkeypatch):
    model(monkeypatch, say("Paris is the capital of France [3]."), say("It is Paris [1]."))
    chat = client.post(CHAT, json={}).json()
    answer = ask(client, chat["id"], "What is the capital of France?")[-1][1]["answer"]
    assert answer["status"] == "no_answer" and answer["text"] == agent.NO_ANSWER
    assert answer["claim_id"] is None and answer["citations"] == []


def test_a_model_without_tool_calls_asks_in_json(client, monkeypatch):
    monkeypatch.setenv("PROCINTEL_CHAT_TOOLS", "off")
    sent = model(monkeypatch, say(json.dumps({"lookup": "get_project", "arguments": {"project_id": PROJECT}})),
                 say("It is active [1]."))
    chat = client.post(CHAT, json={}).json()
    assert ask(client, chat["id"], "Is it active?")[-1][1]["answer"]["status"] == "answered"
    assert sent[0][1] is None and sent[1][0][-1]["content"].startswith("Result of get_project")


def test_a_gateway_that_fails_leaves_the_chat_empty_and_says_why_without_its_words(client, monkeypatch):
    def complete(*_, **__):
        raise gateway.GatewayError("the gateway answered 500: secret detail")

    monkeypatch.setattr(gateway, "complete", complete)
    chat = client.post(CHAT, json={}).json()
    name, data = ask(client, chat["id"], "Anything?")[-1]
    assert name == "error" and data["code"] == "gateway_unavailable" and "secret" not in json.dumps(data)
    assert client.get(f"{CHAT}/{chat['id']}").json()["messages"] == []


def test_wrong_requests(client):
    assert client.get(f"{CHAT}/conversation-none").status_code == 404
    assert client.post(f"{CHAT}/conversation-none/messages", json={"text": "hi"}).status_code == 404
    chat = client.post(CHAT, json={}).json()
    assert client.post(f"{CHAT}/{chat['id']}/messages", json={"text": ""}).status_code == 422
    assert client.post(f"{CHAT}/{chat['id']}/messages", json={"text": "hi", "context": {"plan_id": "plan-none"}}).status_code == 404
    assert client.get("/v1/evidence/claim-none").status_code == 404


def a_package():
    return lookups.run("search_packages", {"status": "finished", "limit": 1})["rows"][0]["package_id"]


def test_every_lookup_reads_the_sample_and_refuses_bad_arguments(client):
    given = {"get_project": {"project_id": PROJECT}, "get_package": {"package_id": a_package()}, "project_progress": {"project_id": PROJECT},
             "summarize": {"dataset": "packages", "group_by": "status"}}
    for name in lookups.LOOKUPS:
        result = lookups.run(name, given.get(name, {}))
        assert any(result.values()), name
        assert lookups.citation(name, given.get(name, {}), result, 1)["title"]
    extended = max(r["new_closing_date"] for r in records.table("project_change", [PROJECT]) if r["new_closing_date"])
    assert lookups.run("get_project", {"project_id": PROJECT})["project"][0]["closing_date"] == extended
    assert lookups.run("list_projects", {})["rows"][0]["closing_date"] == extended
    big = lookups.run("search_packages", {"min_usd": "1000000"})
    assert big["total"] and all(r["contract_value_usd"] >= 1_000_000 for r in big["rows"])
    for name, args in (("search_packages", {"min_usd": "a lot"}), ("get_project", {"project_id": "P0"}),
                       ("summarize", {"dataset": "contracts", "group_by": "status"}), ("list_risks", {"level": "huge"}),
                       ("search_packages", {"status": "lost"}), ("get_package", {"package_id": "P0/none"}), ("drop_table", {})):
        with pytest.raises(lookups.BadArgument):
            lookups.run(name, args)


def test_the_gateway_sends_the_tools(monkeypatch):
    for name, value in {"CHAT_URL": "https://gateway.test/{model}", "LLM_MODEL": "m", "TOKEN": "t"}.items():
        monkeypatch.setenv(gateway.PREFIX + name, value)
    seen = {}

    def reply(request):
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": call("list_projects")}]})

    with httpx.Client(transport=httpx.MockTransport(reply)) as http:
        message = gateway.complete([{"role": "user", "content": "hi"}], lookups.schemas(), client=http)
    assert message["tool_calls"] and len(seen["tools"]) == len(lookups.LOOKUPS)


def test_citations_in_other_brackets_are_read():
    sources = [{"number": 1, "title": "a"}, {"number": 2, "title": "b"}]
    done = agent.finish("Closes in 2026【2†project】【2†financing】. Both say so [1, 2].", sources, [])
    assert done["status"] == "answered"
    assert done["text"] == "Closes in 2026[1]. Both say so [2][1]."
    assert [c["title"] for c in done["citations"]] == ["b", "a"]


def test_a_single_project_lookup_still_gives_rows_for_a_table(client, monkeypatch):
    replies = iter([{"tool_calls": [{"id": "1", "function": {"name": "project_progress",
                                                             "arguments": json.dumps({"project_id": PROJECT})}}]},
                    {"content": "Rated [1]."}])
    monkeypatch.setattr(gateway, "complete", lambda *a, **k: next(replies))
    answer = [v for kind, v in agent.run("How is it rated?", [], "") if kind == "answer"][0]
    assert {"rating", "value"} <= set(answer["rows"][0])


def test_risks_and_states_are_those_the_screens_show(client):
    shown = client.get("/v1/portfolio", params={"view": "ttl", "projectId": PROJECT}).json()["warnings"]
    risks = lookups.run("list_risks", {"project_id": PROJECT})
    assert risks["total"] == len(shown) == sum(risks["count_by_level"].values())
    high = lookups.run("list_risks", {"level": "high"})
    assert high["total"] == risks["count_by_level"]["high"] and {r["level"] for r in high["rows"]} == {"high"}
    timelines = client.get(f"/v1/projects/{PROJECT}/package-timelines").json()["packages"]
    finished = lookups.run("search_packages", {"status": "finished"})
    assert finished["total"] == sum(p["status"] == "finished" for p in timelines)
    late = lookups.run("search_steps", {"status": "late", "limit": 3})
    assert len(late["rows"]) == 3 < late["total"] and all(r["days_late"] > 0 for r in late["rows"])


def test_words_are_matched_loosely(client):
    name = lookups.run("search_contracts", {"limit": 1})["rows"][0]["description"]
    first = " ".join(name.split()[:4])
    assert lookups.run("search_contracts", {"text": f"when will the {first} finish"})["total"]
    assert lookups.run("search_contracts", {"text": "zzzz qqqq xxxx"})["total"] == 0


def test_optional_arguments_may_be_null(client, monkeypatch):
    properties = {s["function"]["name"]: s["function"]["parameters"] for s in lookups.schemas()}
    assert properties["search_contracts"]["properties"]["text"]["type"] == ["string", "null"]
    assert properties["get_project"]["properties"]["project_id"]["type"] == "string"
    model(monkeypatch, call("search_contracts", project_id=None, supplier=None, limit=5), say("These are the largest [1]."))
    chat = client.post(CHAT, json={}).json()
    answer = ask(client, chat["id"], "What are the largest contracts?")[-1][1]["answer"]
    assert "None" not in answer["citations"][0]["title"]
    table = answer["blocks"][-1]
    assert [b["title"] for b in answer["blocks"][:-1]] == ["Contracts", "Contract value in total"]
    assert table["type"] == "table" and table["title"] == "Contracts" and table["citation_numbers"] == [1]
    assert len(table["data"]["rows"]) == 5 < table["data"]["total_rows"] and table["data"]["truncated"]
    headings = {c["label"]: c for c in table["data"]["columns"]}
    assert headings["Value"]["unit"] == "USD" and headings["Signed"]["type"] == "date" and "Contract id" not in headings
    assert answer["follow_ups"] and "What are the largest contracts?" not in answer["follow_ups"]


def test_a_table_is_shown_only_when_the_answer_cites_a_list(client, monkeypatch):
    chat = client.post(CHAT, json={}).json()
    model(monkeypatch, call("get_project", project_id=PROJECT), say("It closes in 2026 [1]."))
    assert ask(client, chat["id"], "When does it close?")[-1][1]["answer"]["blocks"] == []
    model(monkeypatch, call("search_contracts"), call("list_risks", level="high"), say("Five high risks [2]."))
    blocks = ask(client, chat["id"], "What are the high risks?")[-1][1]["answer"]["blocks"]
    assert [b["title"] for b in blocks if b["type"] == "table"] == ["Risks: high"]
    model(monkeypatch, call("search_contracts"), say("Here [1]."))
    assert ask(client, chat["id"], "Largest contracts?", output="text")[-1][1]["answer"]["blocks"] == []


def test_a_busy_gateway_is_waited_for_once_and_then_named(client, monkeypatch):
    waits, replies = [], [gateway.GatewayBusy("429", 3), call("list_risks"), say("Some [1].")]

    def complete(*_, **__):
        reply = replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    monkeypatch.setattr(gateway, "complete", complete)
    monkeypatch.setattr(agent.time, "sleep", waits.append)
    chat = client.post(CHAT, json={}).json()
    assert ask(client, chat["id"], "Risks?")[-1][1]["answer"]["status"] == "answered" and waits == [3]
    replies[:] = [gateway.GatewayBusy("429", 60)]
    name, data = ask(client, chat["id"], "Risks?")[-1]
    assert name == "error" and data["code"] == "gateway_busy" and waits == [3]


def test_the_gateway_says_how_long_to_wait(monkeypatch):
    for name, value in {"CHAT_URL": "https://gateway.test/{model}", "LLM_MODEL": "m", "TOKEN": "t"}.items():
        monkeypatch.setenv(gateway.PREFIX + name, value)
    for headers, wait in (({"retry-after": "7"}, 7), ({}, 60)):
        with httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(429, headers=headers))) as http:
            with pytest.raises(gateway.GatewayBusy) as busy:
                gateway.complete([], client=http)
        assert busy.value.wait == wait


def test_the_model_reads_less_than_the_table_holds():
    brief = agent._brief({"total": 0, "url": "x", "note": None, "rows": [{"a": 1, "b": None}] * 15})
    assert brief == {"total": 0, "rows": [{"a": 1}] * agent.ROWS}


def a_gateway(monkeypatch, *replies):
    """A gateway that streams: each reply is a list of deltas, or a whole response."""
    for name, value in {"CHAT_URL": "https://gateway.test/{model}", "LLM_MODEL": "m", "TOKEN": "t"}.items():
        monkeypatch.setenv(gateway.PREFIX + name, value)
    queue = list(replies)

    def reply(request):
        assert json.loads(request.content)["stream"] is True
        found = queue.pop(0)
        if isinstance(found, httpx.Response):
            return found
        lines = [f"data: {json.dumps({'choices': [{'delta': d}]})}" for d in found]
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, text="\n\n".join([*lines, "data: [DONE]", ""]))

    http = httpx.Client(transport=httpx.MockTransport(reply))
    monkeypatch.setattr(gateway, "stream", lambda messages, tools=None: STREAM(messages, tools, http))


def asked_in_pieces(name, args):
    given = json.dumps(args)
    return [{"tool_calls": [{"index": 0, "id": "c1", "function": {"name": name, "arguments": given[:5]}}]},
            {"tool_calls": [{"index": 0, "function": {"arguments": given[5:]}}]}]


def test_text_arrives_as_it_is_written_once_it_cites_a_source(client, monkeypatch):
    pieces = ["The largest ", "is one [", "1]. ", "It ended ", "2022-09-08."]
    a_gateway(monkeypatch, asked_in_pieces("search_contracts", {"limit": 3}), [{"content": p} for p in pieces])
    chat = client.post(CHAT, json={}).json()
    events = ask(client, chat["id"], "Largest contract?")
    assert [d["text"] for n, d in events if n == "text"] == ["The largest is one [1]. ", "It ended ", "2022-09-08."]
    assert events[-1][1]["text"] == "The largest is one [1]. It ended Sep 8, 2022."


def test_text_without_a_source_is_never_shown(client, monkeypatch):
    unsourced = [{"content": "Paris "}, {"content": "is the capital [3]."}]
    a_gateway(monkeypatch, unsourced, unsourced)    # asked once more for a lookup
    events = ask(client, client.post(CHAT, json={}).json()["id"], "What is the capital of France?")
    assert "text" not in [n for n, _ in events] and events[-1][1]["answer"]["status"] == "no_answer"


def test_a_stream_may_be_refused_cut_short_or_come_whole(monkeypatch):
    whole = httpx.Response(200, json={"choices": [{"message": say("Hello")}]})
    cut = httpx.Response(200, headers={"content-type": "text/event-stream"}, text='data: {"choices": [{"delta": {"content": "Hel"}}]}\n\n')
    a_gateway(monkeypatch, whole, cut, httpx.Response(429, headers={"retry-after": "7"}))
    assert list(gateway.stream([])) == [("message", say("Hello"))]
    with pytest.raises(gateway.GatewayError, match="stopped"):
        list(gateway.stream([]))
    with pytest.raises(gateway.GatewayBusy) as busy:
        list(gateway.stream([]))
    assert busy.value.wait == 7


def test_one_marker_for_a_run_from_the_same_source():
    assert agent._quiet("A [1]. B [1].\n\n- C [1]\n- D [2]\n- E [2]") == "A. B [1].\n\n- C [1]\n- D\n- E [2]"
    assert agent._quiet("A [1][2]. B [2].") == "A [1][2]. B [2]."


def test_figures_and_charts_come_with_broad_answers(client, monkeypatch):
    chat = client.post(CHAT, json={}).json()
    model(monkeypatch, call("get_project", project_id=PROJECT), say("It is a water project. " * 12 + "[1]"))
    figures = [b for b in ask(client, chat["id"], "Tell me about it")[-1][1]["answer"]["blocks"] if b["type"] == "metric"]
    project = lookups.run("get_project", {"project_id": PROJECT})
    paid = sum(f["disbursed_usd"] for f in project["financing"])
    assert [f["title"] for f in figures][:2] == ["Loan", "Loan paid out"] and all(f["citation_numbers"] == [1] for f in figures)
    assert figures[1]["value"] == round(100 * paid / project["project"][0]["commitment_usd"]) and figures[1]["unit"] == "%"
    model(monkeypatch, call("list_risks"), say("Most are medium [1]."))
    blocks = ask(client, chat["id"], "Risks?")[-1][1]["answer"]["blocks"]
    risks = lookups.run("list_risks", {})
    assert [b["value"] for b in blocks if b["type"] == "metric"] == [risks["count_by_level"].get(level, 0) for level in ("high", "medium", "low")]
    assert [b["type"] for b in blocks if b["type"] != "metric"] == ["chart", "table"]
    model(monkeypatch, call("summarize", dataset="contracts", group_by="year"), say("It peaked [1]."))
    blocks = ask(client, chat["id"], "By year?")[-1][1]["answer"]["blocks"]
    assert [(b["type"], b["title"]) for b in blocks] == [("chart", "Contract value by year")]


def test_the_highest_counts_come_from_every_group_not_only_the_largest_by_value(client):
    counts = {}
    for r in records.table("contract_view", [PROJECT]):
        if r["supplier_name"]:
            counts[r["supplier_name"]] = counts.get(r["supplier_name"], 0) + 1
    ranked = lookups.run("summarize", {"dataset": "contracts", "group_by": "supplier"})["highest_counts_of_all"]
    assert list(ranked.values()) == sorted(counts.values(), reverse=True)[:5] and all(counts[k] == n for k, n in ranked.items())


def test_a_reply_without_a_lookup_is_asked_again(client, monkeypatch):
    sent = model(monkeypatch, say("About 12 contracts."), call("summarize", dataset="contracts", group_by="method"),
                 say("These are the totals [1]."))
    chat = client.post(CHAT, json={}).json()
    assert ask(client, chat["id"], "And how many contracts?")[-1][1]["answer"]["status"] == "answered"
    assert sent[1][0][-1]["content"] == agent.RETRY


def test_a_summary_counts_records_not_groups(client):
    contracts = records.table("contract_view", [PROJECT])
    got = lookups.run("summarize", {"dataset": "contracts", "group_by": "supplier"})
    assert got["total"] == len(contracts) > got["groups"] > got["shown"]
    assert got["total_usd"] == pytest.approx(sum(c["amount_usd"] or 0 for c in contracts))


def test_an_unknown_project_id_names_the_loaded_ones(client):
    with pytest.raises(lookups.BadArgument, match=PROJECT):
        lookups.run("search_contracts", {"project_id": "1"})


def test_an_argument_that_may_be_left_out_may_be_null(client):
    by_name = {s["function"]["name"]: s["function"]["parameters"]["properties"] for s in lookups.schemas()}
    assert by_name["summarize"]["project_id"]["type"] == ["string", "null"]
    assert by_name["summarize"]["dataset"]["type"] == "string"
    args = {"dataset": "contracts", "group_by": "method", "project_id": None}
    assert lookups.run("summarize", args)["total"]

