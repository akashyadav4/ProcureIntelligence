# Debugging pipeline: design

Status: **built, 2026-11-19 (steps 1 to 4).** The Debugging tab is an admin-only page
for inspecting the document pipeline one stage at a time on a single PDF, changing what it does, and seeing whether
the result improves.

Evidence tiers used below: **verified** means read in the code on 2026-11-19 (file named); **deduction** means
inferred and not yet confirmed by running anything.

## 1. Purpose

Take one ISR or ICR, run it through the same steps the real pipeline uses, and show what each step was given, what
settings it used, and what it produced: the text of each page, the tables and figures, the chunks, the tags, what
retrieval found, exactly what the language model received, and what it wrote.

It is for finding problems, not for proving fixes. The loop:

1. **Find** a problem in the Debugging tab.
2. **Fix** it in the shared code. The tab calls the same functions as the real pipeline, so the fix applies to both.
3. **Re-run the same PDF** and compare with the earlier run (every run is kept).
4. **Check the whole corpus** with the evaluation set (80 labelled questions, precision of the top 5 hits). One PDF can
   mislead; a fix that lowers that score is not a fix.
5. **Lock it in** with a small automatic test built from the problem PDF.
6. **Rebuild what the fix changed** in the real data: a chunker fix needs the chunks re-cut (vectors are cached by
   text, so only changed passages are embedded again), a tagging fix needs re-tagging, a retrieval or prompt fix needs
   nothing rebuilt.

## 2. Isolation from the real pipeline

| | Debugging tab | Real pipeline |
|---|---|---|
| Database | one DuckDB file per run, `data/debug/<run-id>.duckdb` | `procintel.duckdb`, never written by a run |
| Files (PDF, page pictures, figure images) | a sandbox folder per run | blob storage `pdfs/`, `figures/` |
| Events and jobs | none: no `Upload.ingested` event, no rules, no queued job | the upload path logs the event and the rules queue the build |
| Search index, vectors, tags | the run's own, over this PDF's passages only | the corpus |
| Language, embedding, decision and vision models | **shared**: same servers, called the same way | same |
| Backend process and sign-in | shared; the tab sits behind admin sign-in | same |

The models keep no state between calls, so nothing leaks, but a long debug run makes them busy and slows any live use
at the same moment. Pointing debug runs at separate model servers would be a setting; not planned now.

Proof of isolation (a test): run a full debug pass, then check that the real database has the same row counts and
content checksum as before, and that the event log and job queue gained nothing.

Deleting a run deletes its database file and folder.

## 3. Two ways in, and why they differ

- **Upload a PDF.** Follows the upload path: our own text extraction (`intake/extract.py`, pypdf, with OCR for
  scanned pages).
- **Pick a report already in the corpus.** Follows the fetched path: the passages are cut from the text the World Bank
  documents API serves (`txturl`), and the PDF (`pdfurl`) is read only for tables and figures.

**Verified (code):** fetched reports are chunked from the Bank's text export (`ingestion/ingest.py` stores `txt_url`;
`ingestion/chunk.py`: "chunking of ICR plain text (the WDS `txturl` output)"). Uploads are extracted by pypdf
(`intake/extract.py`).

**Verified (code): the two paths join pages differently.** The chunker splits pages on the form-feed character
(`text.split("\x0c")` in `chunk_document`) and strips each page's running header and "Page N" footer per page. The
Bank's text has a form feed between pages. An upload's pages are joined with blank lines (`"\n\n".join(pages)` in
`intake/process.py`).

**Measured 2026-11-19, and it disproved the first guess.** The guess was that an upload, read as one long page, would
keep running headers and footers inside its passages. On 20 reports (10 ICRs, 10 ISRs), pypdf pages joined with blank
lines and joined with form feeds gave **identical passages in all 20** (checked passage by passage on one report: 84
and 84, no "Page N of M" footer left in either). The chunker removes headers and footers line by line, so the page join
does not matter and there is no page-join fix to make. What does differ is the extractor (section 6).

Also found while measuring: 21 of the 126 completion reports and 14 of the 150 ISRs in the corpus have World Bank text
with no page breaks (all 21 ICRs loaded in one batch on 2026-11-11). Given the result above this is very likely
harmless to their passages; not investigated further.

## 4. The 15 stages

Each stage is a shape on the canvas. Clicking it shows its **input**, the **parameters actually used**, its **output**
and its timing.

### Part A: processing the document (runs on Play after a PDF is loaded)

| # | Stage | What it does | What you inspect | Code it calls |
|---|---|---|---|---|
| 1 | Source | Takes the input: an uploaded PDF or a report picked from the corpus | file name, size, which way in | |
| 2 | Identify | Document type (ICR, ISR, other), page count, scanned pages | type and confidence, pages, which pages are scans | `intake/classify` |
| 3 | Text extraction | One text per page: our extractor (OCR for scans) for uploads, the Bank's text for corpus reports | each page picture beside its text; our text against the Bank's text with differences highlighted and a similarity score | `intake/extract`, `intake/ocr` |
| 4 | Tables | Rebuilds tables from the PDF's ruling lines and character positions | each table as rows and columns, its outline drawn on the page picture, so structure can be checked | `ingestion/pdf_tables` |
| 5 | Figures and charts | Cuts out charts, maps and photos with their captions; the vision model describes each one | the cropped image, caption and description. For a chart this is image, caption and description, **not the values in the chart** | `ingestion/figures`, `ingestion/figure_text` |
| 6 | Chunking | Cuts passages for search: the ICR chunker or the ISR chunker by type, then the semantic re-split; tables and figures become their own passages (kinds `grid`, `figure`) | chunk boundaries drawn over each page, size (limit 1,400 characters), anchor (paragraph or section number), kind | `ingestion/chunk`, `ingestion/isr_chunk`, `ingestion/semantic_chunk` |
| 7 | Embedding | One vector per passage for semantic search | model, dimensions, time, which passages | `core/embed` |
| 8 | Tagging | The decision model (Laya) tags each passage with a problem type; the answer model then checks passages tagged as a problem ("is a problem described, which kind") | per passage: every option's probability; the exact question put to the answer model and its raw reply | `ingestion/tag`, `ingestion/problem_tag` |
| 9 | Search index | Keyword (BM25) and vector index over **this PDF's passages only** | passages indexed, index settings | `answering/retrieve` |

### Part B: asking a question (type a question, press Play again)

| # | Stage | What it does | What you inspect | Code it calls |
|---|---|---|---|---|
| 10 | Question | The question and any filters | the query as each method searches it | |
| 11 | Retrieval | Three linked shapes: keyword (BM25), semantic (vector), fusion (reciprocal rank fusion) | each list's hits with rank and score; for the fused list, which method found each hit; parameters (pool 50, RRF k 60, grid weight 0.8, top-k) | `answering/retrieve` |
| 12 | Evidence check | The decision model judges which retrieved passages help answer the question | **what the pipeline handed over**: passages kept and rejected, with scores | `answering/answer` |
| 13 | Prompt to the LLM | Builds what goes to the answer model | **exactly what the LLM received**: instructions, question, every passage with its number; model name, settings, prompt size in tokens | `answering/answer`, `core/llm` |
| 14 | LLM | The answer model writes the answer | **exactly what the LLM generated**: its raw reply before any check; time and tokens | `core/llm` |
| 15 | Checked answer | Each sentence is checked against the passage it cites | what a user would see; dropped sentences crossed out with the reason (e.g. "cites passage 4, which does not support it") | `answering/answer` |

When a model is not running, its stage shows "skipped: model not running" instead of failing. Without the answer
model, stage 15 shows the fallback the app really uses: sentences quoted from the passages, with no model writing.

Retrieval in the Debugging tab searches only the passages of the PDFs processed in that run.

## 5. Canvas and controls

- Start state: the Source shape with an **Upload** button (and a "pick a corpus report" option). Once a document is
  loaded, **Play** turns on, with **Pause**, **Step** (one stage) and **Reset**.
- While a stage runs it pulses, and the wire to the next stage glows as data flows. Wires carry counts ("54 pages",
  "36 tables", "212 chunks").
- **Pause** stops at the next safe point: between stages, or between pages or passages inside a stage. Everything
  finished up to that point can be inspected.
- Clicking a shape opens its panel (input, parameters, output, timing). Clicking a citation in the answer highlights
  the passage in the prompt and on the page picture.
- Runs are listed, so two runs of the same PDF (before and after a fix) can be compared.
- Live progress is streamed from the backend to the page as each stage advances.

Algorithms: only the ones the pipeline has today. Switching between alternative algorithms is a later step.

## 6. Extractor measurement (one-off)

For every fetched report we hold both the Bank's text and the PDF, so an extractor can be scored against the Bank's
text: `python -m procintel.debugrun.measure_extractors [n_per_type]` (reads the database read-only; writes its report
to `<data dir>/debug/_extractor_measurement.json`). Scores: whole-document **similarity** of the words, and **passage
agreement**, the share of passages cut from the Bank's text that the same chunker also cuts from the candidate's text
(same anchor, nearly the same words). Agreement decides, because search and citations depend on it.

Measured 2026-11-19 on 10 ICRs and 10 ISRs (sampled from reports whose Bank text has page breaks):

| Candidate | Similarity ICR / ISR | Agreement ICR / ISR | Agreement, all |
|---|---|---|---|
| pypdf, pages joined with blank lines (uploads today) | 0.939 / 0.820 | 0.584 / 0.350 | 0.467 |
| pypdf, pages joined with form feeds | 0.939 / 0.820 | 0.584 / 0.350 | 0.467 |
| **pypdf, layout mode** | 0.978 / 0.992 | **0.667 / 0.800** | **0.734** |
| pdfplumber | 0.980 / 0.970 | 0.612 / 0.300 | 0.456 |
| `pdftotext` (Poppler) | not installed on the machine measured | | |

pypdf's layout mode reproduces the Bank-text passages best, for ISRs by far. **Uploads use it since 2026-11-19**
(owner's decision; `intake.extract.PDF_EXTRACTION_MODE`); re-measured the same day, the upload path itself (the
"uploads (intake.extract)" row the script now includes) scores 0.734. Separately, an uploaded PDF that is
byte-for-byte a report the corpus holds is recognised (stage 1), so its Bank text could be used directly.

In the tab, stage 3 shows the comparison for one PDF.

## 7. Landing page

`/welcome` becomes the administrator sign-in page, with a small "Planner sign-in" link. The official planner product
is separate; the planner pages stay reachable for occasional use.

## 8. Where it lives

- Web: a **Debugging** tab in the admin app's Pipeline section (`admin/`, route `/pipeline/debug`), next to
  Connectors, Event log, Rules and Upload. Admin only.
- Backend: a new folder `backend/src/procintel/debugrun/` (the run engine, the sandbox store, one module per stage
  that calls the existing code), and admin-only API routes. Backend and admin UI live in this one repository, so a
  change to a stage and to its panel go in the same commit.
- It needs the backend and the models running on the machine that hosts them.

## 9. Build steps

1. **Built.** Engine and sandbox store, stages 1 to 6, both ways in; the extractor measurement (the page-join fix was
   not needed, section 3; uploads now use pypdf's layout mode, section 6).
2. **Built.** Canvas with Play, Pause, Step, Reset, full screen and draggable stages; the panels for stages 1 to 6.
3. **Built.** Stages 7 to 15 and their panels; a question box once the document's stages are done.
4. **Built.** Landing page: `/welcome` is the administrator sign-in, with a small Planner sign-in link.

Each step was tested on a real completion report (40113045, 41 pages) and a real ISR (40078375) with the models on.

How stages 10 to 15 stay the app's own path: they call the steps of `answer.ask_events` in its order, and the steps
that were inline there were moved into functions both use (`answer_prompt`, `gather_evidence`, `needs_second_search`,
`second_search`). `Retriever.rankings` gives each method's ranking before fusion, and `core.llm.record` keeps every
model call's exact prompt and reply while a stage runs. The run's index is the real retriever over the run's own
`index.duckdb` (`debugrun/searchindex.py`).

Findings from the first runs (not changed; for the owner to decide):

- Report 40113045, page 12: the table reader read the "Theory of Change" diagram as a table ("Table 7").
- ISR 40078375: the ISR chunker kept one text passage and three indicator tables from six pages; the risk-rating table
  was not among them. Asked about risks and procurement, the evidence gate (answer model) kept none of the four.
- Report 40113045, "How long did the procurement of the solar plant take, and what delayed it?": 12 candidates, the
  evidence gate kept one, and the answer model wrote no sentence from it (`{"sentences": []}`).

## 10. Open questions

- Which algorithms to offer as alternatives per stage, once the tab shows where the current ones fall short.
- Whether runs should be kept indefinitely or deleted after a period.
- Whether the comparison of two runs needs its own view or the side-by-side panels are enough.
