"""Raw files by key: uploaded documents ("uploads/<id>.<format>") and the World Bank API cache ("cache/http/<hash>.json"),
in the data folder or in object storage, chosen by configuration (docs/architecture-principles.md):

    PROCINTEL_BLOB_URL   empty: the data folder (paths.DATA_DIR/<key>, the layout used so far, so nothing moves)
                         s3://bucket/prefix: S3 or an S3-compatible store (MinIO); credentials the standard AWS way
                         (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, never in our settings), and
    PROCINTEL_S3_ENDPOINT  for MinIO or another S3-compatible service, e.g. http://minio:9000
                         azure://account/container[/prefix]: Azure Blob Storage. Credentials are never in our settings:
                         AZURE_STORAGE_CONNECTION_STRING if set (development, Azurite), else azure.identity
                         DefaultAzureCredential (managed identity on Azure) against https://<account>.blob.core.windows.net,
    PROCINTEL_AZURE_BLOB_ENDPOINT  overriding that account URL (sovereign clouds, emulators). The container is not created.

Tables and vectors are not here: they live in DuckDB or Postgres and the vector index (procintel.core.db, vector_index).
"""
from __future__ import annotations

import contextlib
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Protocol

from procintel.core import paths


class Store(Protocol):
    def get(self, key: str) -> bytes | None: ...
    def put(self, key: str, data: bytes) -> None: ...
    def delete(self, key: str) -> None: ...
    def list(self, prefix: str) -> list[tuple[str, datetime]]: ...   # (key, last modified, naive UTC)


class LocalStore:
    def __init__(self, root: Path | None = None):
        self.root = root

    def _path(self, key: str) -> Path:
        return (self.root or paths.DATA_DIR) / key   # read at call time: tests and settings move DATA_DIR

    def get(self, key: str) -> bytes | None:
        p = self._path(key)
        return p.read_bytes() if p.exists() else None

    def put(self, key: str, data: bytes) -> None:
        p = self._path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def list(self, prefix: str) -> list[tuple[str, datetime]]:
        base = self._path(prefix)
        if not base.exists():
            return []
        root = self.root or paths.DATA_DIR
        return [(str(p.relative_to(root)), datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).replace(tzinfo=None))
                for p in base.rglob("*") if p.is_file()]


class S3Store:
    def __init__(self, bucket: str, prefix: str = "", client=None):
        import boto3   # installed with litellm; only needed when object storage is configured
        self.bucket, self.prefix = bucket, prefix.strip("/")
        self.s3 = client or boto3.client("s3", endpoint_url=os.environ.get("PROCINTEL_S3_ENDPOINT") or None)

    def _key(self, key: str) -> str:
        return f"{self.prefix}/{key}" if self.prefix else key

    def get(self, key: str) -> bytes | None:
        try:
            return self.s3.get_object(Bucket=self.bucket, Key=self._key(key))["Body"].read()
        except self.s3.exceptions.NoSuchKey:
            return None

    def put(self, key: str, data: bytes) -> None:
        self.s3.put_object(Bucket=self.bucket, Key=self._key(key), Body=data)

    def delete(self, key: str) -> None:
        self.s3.delete_object(Bucket=self.bucket, Key=self._key(key))

    def list(self, prefix: str) -> list[tuple[str, datetime]]:
        out, cut = [], len(self.prefix) + 1 if self.prefix else 0
        for page in self.s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=self._key(prefix)):
            out += [(o["Key"][cut:], o["LastModified"].astimezone(timezone.utc).replace(tzinfo=None))
                    for o in page.get("Contents", [])]
        return out


class AzureBlobStore:
    """Same semantics as S3Store: get is None for a missing key, put overwrites, the prefix is on every key."""

    def __init__(self, account: str, container: str, prefix: str = "", client=None):
        self.account, self.container, self.prefix = account, container, prefix.strip("/")
        self.client = client or self._connect(account, container)   # a ContainerClient

    @staticmethod
    def _connect(account: str, container: str):
        from azure.storage.blob import BlobServiceClient   # only needed when azure:// is configured
        conn = os.environ.get("AZURE_STORAGE_CONNECTION_STRING", "")
        if conn:
            service = BlobServiceClient.from_connection_string(conn)
            local = "devstoreaccount1" in conn or "127.0.0.1" in conn or "localhost" in conn
        else:
            from azure.identity import DefaultAzureCredential
            url = os.environ.get("PROCINTEL_AZURE_BLOB_ENDPOINT") or f"https://{account}.blob.core.windows.net"
            service, local = BlobServiceClient(url, credential=DefaultAzureCredential()), False
        client = service.get_container_client(container)
        if not client.exists():
            if not local:
                raise RuntimeError(f"Azure blob container {container!r} does not exist in account {account!r}; create it first")
            client.create_container()   # a local emulator only
        return client

    def _key(self, key: str) -> str:
        return f"{self.prefix}/{key}" if self.prefix else key

    def get(self, key: str) -> bytes | None:
        from azure.core.exceptions import ResourceNotFoundError
        try:
            return self.client.download_blob(self._key(key)).readall()
        except ResourceNotFoundError:
            return None

    def put(self, key: str, data: bytes) -> None:
        self.client.upload_blob(self._key(key), data, overwrite=True)

    def delete(self, key: str) -> None:
        from azure.core.exceptions import ResourceNotFoundError
        try:
            self.client.delete_blob(self._key(key))
        except ResourceNotFoundError:
            pass   # S3 delete of a missing key is a no-op too

    def list(self, prefix: str) -> list[tuple[str, datetime]]:
        cut = len(self.prefix) + 1 if self.prefix else 0
        return [(b.name[cut:], b.last_modified.astimezone(timezone.utc).replace(tzinfo=None))
                for b in self.client.list_blobs(name_starts_with=self._key(prefix))]


_store: Store | None = None
_url: str | None = None


def store() -> Store:
    """The configured store (rebuilt when PROCINTEL_BLOB_URL changes)."""
    global _store, _url
    url = os.environ.get("PROCINTEL_BLOB_URL", "")
    if _store is None or url != _url:
        if url.startswith("s3://"):
            bucket, _, prefix = url[5:].partition("/")
            _store = S3Store(bucket, prefix)
        elif url.startswith("azure://"):
            account, _, rest = url[8:].partition("/")
            container, _, prefix = rest.partition("/")
            if not account or not container:
                raise ValueError(f"PROCINTEL_BLOB_URL azure:// needs an account and a container: azure://account/container[/prefix], not {url!r}")
            _store = AzureBlobStore(account, container, prefix)
        elif url:
            raise ValueError(f"PROCINTEL_BLOB_URL must be empty, s3://bucket/prefix or azure://account/container[/prefix], not {url!r}")
        else:
            _store = LocalStore()
        _url = url
    return _store


def backend() -> str:
    url = os.environ.get("PROCINTEL_BLOB_URL", "")
    return "s3" if url.startswith("s3://") else "azure" if url.startswith("azure://") else "local"


@contextlib.contextmanager
def local_copy(key: str, suffix: str = "") -> Iterator[Path]:
    """A file path for readers that need one (pdf, docx): the file itself locally, a temporary copy from S3."""
    s = store()
    if isinstance(s, LocalStore):
        yield s._path(key)
        return
    data = s.get(key)
    if data is None:
        raise FileNotFoundError(key)
    with tempfile.NamedTemporaryFile(suffix=suffix) as f:
        f.write(data)
        f.flush()
        yield Path(f.name)
