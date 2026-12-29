"""A plan as a Word file, written with the standard library only."""
from __future__ import annotations

import io
import zipfile
from xml.sax.saxutils import escape

from procintel.workspace import plans, store
from procintel.workspace.errors import Problem, unavailable

MEDIA = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def start(user: str, plan_id: str, format: str) -> dict:
    plan = store.get("plan", user, plan_id)
    lines = [["title", plan["name"]]]
    lines += [["text", f"{label}: {plan[key] or 'not set'}"] for label, key in (
        ("Country", "country"), ("Sector", "sector"), ("Method", "method"), ("Target date", "target_date"))]
    for section_id in plans.SECTIONS:
        part = plans.section(plan, section_id)
        lines += [["heading", part["title"]], *[["text", t] for t in (part["content"] or "Nothing written yet.").split("\n")]]
    return make(user, lines, format)


def make(user: str, lines: list[list[str]], format: str) -> dict:
    ready = format == "docx"
    made = store.create("export", user, {"status": "done" if ready else "failed", "lines": lines if ready else [],
                                         "unavailable": [] if ready else
                                         unavailable(("format", f"{format} export is not built yet; use docx."))})
    return get(user, made["id"])


def get(user: str, export_id: str) -> dict:
    found = store.get("export", user, export_id)
    return {"id": export_id, "status": found["status"], "expires_at": None, "unavailable": found["unavailable"],
            "download_url": f"/v1/exports/{export_id}/file" if found["status"] == "done" else None}


def file(user: str, export_id: str) -> bytes:
    found = store.get("export", user, export_id)
    if found["status"] != "done":
        raise Problem(404, "not_found", "This export has no file")
    return _docx(found["lines"])


def _docx(lines: list[list[str]]) -> bytes:
    size = {"title": 36, "heading": 28, "text": 22}
    paragraphs = []
    for kind, text in lines:
        clean = "".join(c for c in str(text) if c in "\t" or c >= " ")    # XML allows no other control characters
        bold = "" if kind == "text" else "<w:b/>"
        paragraphs.append(f'<w:p><w:r><w:rPr>{bold}<w:sz w:val="{size[kind]}"/></w:rPr>'
                          f'<w:t xml:space="preserve">{escape(clean)}</w:t></w:r></w:p>')
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    package = "http://schemas.openxmlformats.org/package/2006"
    files = {
        "[Content_Types].xml": f'{head}<Types xmlns="{package}/content-types"><Default Extension="rels" ContentType="application/'
                               'vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" '
                               f'ContentType="{MEDIA}.main+xml"/></Types>',
        "_rels/.rels": f'{head}<Relationships xmlns="{package}/relationships"><Relationship Id="rId1" Type="http://schemas.'
                       'openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
                       '</Relationships>',
        "word/document.xml": f'{head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                             f'<w:body>{"".join(paragraphs)}</w:body></w:document>'}
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return out.getvalue()
