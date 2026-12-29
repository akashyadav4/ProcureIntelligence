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


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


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


def test_every_lookup_reads_the_sample_and_refuses_bad_arguments(client):
    given = {"get_project": {"project_id": PROJECT}, "project_progress": {"project_id": PROJECT},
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
                       ("summarize", {"dataset": "contracts", "group_by": "status"}), ("drop_table", {})):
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

