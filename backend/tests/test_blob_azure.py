"""azure:// blob store: hermetic tests with an in-memory fake, plus one real run against Azurite.

Real run (needs docker):
    docker run -d --name azurite-test -p 10000:10000 mcr.microsoft.com/azure-storage/azurite azurite-blob --blobHost 0.0.0.0
    PROCINTEL_TEST_AZURITE=1 PYTHONPATH=src .venv/bin/python -m pytest -q -p no:cacheprovider tests/test_blob_azure.py
    docker rm -f azurite-test
"""
import os
from datetime import datetime, timezone

import pytest
from azure.core.exceptions import ResourceNotFoundError

from procintel.core import blob

# The development account every Azurite instance ships with (Microsoft's documented, public emulator key).
AZURITE_CONN = ("DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;"
                "AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;"
                "BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;")


class _Blob:
    def __init__(self, name):
        self.name, self.last_modified = name, datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)


class _Download:
    def __init__(self, data):
        self.data = data

    def readall(self):
        return self.data


class FakeContainer:
    def __init__(self, exists=True):
        self.blobs, self._exists, self.created = {}, exists, False

    def exists(self):
        return self._exists

    def create_container(self):
        self._exists = self.created = True

    def download_blob(self, name):
        if name not in self.blobs:
            raise ResourceNotFoundError("missing")
        return _Download(self.blobs[name])

    def upload_blob(self, name, data, overwrite=False):
        assert overwrite
        self.blobs[name] = data

    def delete_blob(self, name):
        if name not in self.blobs:
            raise ResourceNotFoundError("missing")
        del self.blobs[name]

    def list_blobs(self, name_starts_with=""):
        return [_Blob(n) for n in sorted(self.blobs) if n.startswith(name_starts_with)]


@pytest.fixture
def fake(monkeypatch):
    """Replace the azure client classes; returns the fake container and a record of how it was built."""
    container, seen = FakeContainer(), {}

    class Service:
        def __init__(self, url=None, credential=None):
            seen.update(url=url, credential=credential)

        @classmethod
        def from_connection_string(cls, conn):
            seen["conn"] = conn
            return cls()

        def get_container_client(self, name):
            seen["container"] = name
            return container

    class Cred:
        pass

    import azure.identity
    import azure.storage.blob
    monkeypatch.setattr(azure.storage.blob, "BlobServiceClient", Service)
    monkeypatch.setattr(azure.identity, "DefaultAzureCredential", Cred)
    monkeypatch.delenv("AZURE_STORAGE_CONNECTION_STRING", raising=False)
    monkeypatch.delenv("PROCINTEL_AZURE_BLOB_ENDPOINT", raising=False)
    monkeypatch.setattr(blob, "_store", None)
    monkeypatch.setattr(blob, "_url", None)
    return container, seen


def test_factory_selects_azure_with_prefix_and_managed_identity(fake, monkeypatch):
    container, seen = fake
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "azure://acct/files/raw/x")
    s = blob.store()
    assert isinstance(s, blob.AzureBlobStore) and blob.backend() == "azure"
    assert (s.account, s.container, s.prefix) == ("acct", "files", "raw/x")
    assert seen["url"] == "https://acct.blob.core.windows.net" and seen["container"] == "files"
    assert type(seen["credential"]).__name__ == "Cred"


def test_endpoint_override_and_connection_string(fake, monkeypatch):
    _, seen = fake
    monkeypatch.setenv("PROCINTEL_AZURE_BLOB_ENDPOINT", "https://acct.blob.core.chinacloudapi.cn")
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "azure://acct/files")
    blob.store()
    assert seen["url"] == "https://acct.blob.core.chinacloudapi.cn"
    monkeypatch.setattr(blob, "_store", None)
    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", AZURITE_CONN)
    blob.store()
    assert seen["conn"] == AZURITE_CONN


def test_get_put_delete_missing_and_prefix(fake, monkeypatch):
    container, _ = fake
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "azure://acct/files/raw")
    s = blob.store()
    s.put("uploads/x.txt", b"one")
    s.put("uploads/x.txt", b"two")   # overwrites
    s.put("cache/y.json", b"{}")
    assert container.blobs == {"raw/uploads/x.txt": b"two", "raw/cache/y.json": b"{}"}
    assert s.get("uploads/x.txt") == b"two" and s.get("uploads/none.txt") is None
    keys = s.list("uploads")
    assert keys == [("uploads/x.txt", datetime(2026, 1, 2, 3, 4, 5))] and keys[0][1].tzinfo is None
    s.delete("uploads/x.txt")
    s.delete("uploads/x.txt")   # a missing key is a no-op, like S3
    assert s.get("uploads/x.txt") is None and [k for k, _ in s.list("")] == ["cache/y.json"]


def test_no_prefix_keys_are_unchanged(fake, monkeypatch):
    container, _ = fake
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "azure://acct/files")
    blob.store().put("a/b", b"1")
    assert list(container.blobs) == ["a/b"] and blob.store().list("a") == [("a/b", datetime(2026, 1, 2, 3, 4, 5))]


def test_missing_container_is_an_error_in_production_but_created_on_an_emulator(fake, monkeypatch):
    container, _ = fake
    container._exists = False
    monkeypatch.setenv("PROCINTEL_BLOB_URL", "azure://acct/files")
    with pytest.raises(RuntimeError, match="does not exist"):
        blob.store()
    assert not container.created
    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", AZURITE_CONN)
    monkeypatch.setattr(blob, "_store", None)
    blob.store()
    assert container.created


@pytest.mark.parametrize("url", ["azure://", "azure://acct", "azure://acct/", "azure:///files", "gcs://b/p", "ftp://x"])
def test_bad_urls_are_rejected(fake, monkeypatch, url):
    monkeypatch.setenv("PROCINTEL_BLOB_URL", url)
    with pytest.raises(ValueError, match="azure://account/container"):
        blob.store()


@pytest.mark.skipif(os.environ.get("PROCINTEL_TEST_AZURITE") != "1", reason="set PROCINTEL_TEST_AZURITE=1 with Azurite on 127.0.0.1:10000")
def test_against_a_real_azurite(monkeypatch):
    import uuid
    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", os.environ.get("PROCINTEL_TEST_AZURITE_CONN", AZURITE_CONN))
    monkeypatch.setenv("PROCINTEL_BLOB_URL", f"azure://devstoreaccount1/t{uuid.uuid4().hex[:12]}/raw")
    monkeypatch.setattr(blob, "_store", None)
    monkeypatch.setattr(blob, "_url", None)
    s = blob.store()
    assert blob.backend() == "azure"
    assert s.get("uploads/a.txt") is None
    s.put("uploads/a.txt", b"hello")
    s.put("uploads/a.txt", b"hello2")
    assert s.get("uploads/a.txt") == b"hello2"
    assert [k for k, _ in s.list("uploads")] == ["uploads/a.txt"]
    s.delete("uploads/a.txt")
    s.delete("uploads/a.txt")
    assert s.get("uploads/a.txt") is None and s.list("uploads") == []
    s.client.delete_container()
