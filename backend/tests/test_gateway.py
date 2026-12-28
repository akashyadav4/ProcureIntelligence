"""The company gateway client, against a stand-in: nothing leaves the computer."""
import httpx
import pytest

from procintel.core import gateway


@pytest.fixture
def settings(monkeypatch):
    for name, value in {"TENANT_ID": "t", "CLIENT_ID": "c", "CLIENT_SECRET": "s3cret", "SCOPE": "x/.default",
                        "CHAT_URL": "https://gw.test/{model}/chat/completions?api-version=1", "LLM_MODEL": "small",
                        "SUBSCRIPTION_KEY": "k", "TOKEN": "", "HEADERS": ""}.items():
        monkeypatch.setenv(gateway.PREFIX + name, value)


def client(chat_status=200, login_status=200):
    def answer(request):
        if request.url.host == "login.microsoftonline.com":
            return httpx.Response(login_status, json={"access_token": "from-login"})
        assert str(request.url) == "https://gw.test/small/chat/completions?api-version=1"
        assert request.headers["authorization"] == "Bearer from-login"
        assert request.headers["ocp-apim-subscription-key"] == "k"
        return httpx.Response(chat_status, json={"choices": [{"message": {"content": "OK"}}]})
    return httpx.Client(transport=httpx.MockTransport(answer))


def test_chat(settings):
    assert gateway.chat([{"role": "user", "content": "hi"}], client()) == "OK"


def test_missing_settings_are_named(monkeypatch):
    for name in ("CHAT_URL", "LLM_MODEL", "TOKEN", "TENANT_ID"):
        monkeypatch.delenv(gateway.PREFIX + name, raising=False)
    assert "PROCINTEL_GATEWAY_CHAT_URL" in gateway.missing()


@pytest.mark.parametrize("statuses", [{"login_status": 401}, {"chat_status": 500}])
def test_refusals_do_not_show_the_secret(settings, statuses):
    with pytest.raises(gateway.GatewayError) as e:
        gateway.chat([{"role": "user", "content": "hi"}], client(**statuses))
    assert "s3cret" not in str(e.value)
