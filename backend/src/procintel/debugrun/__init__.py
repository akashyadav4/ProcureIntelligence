"""The Debugging tab's engine: run one document through the pipeline stage by stage, in a sandbox, and keep what every
stage was given, the settings it used and what it produced, so an administrator can inspect each step.

Design: docs/debug-pipeline-design.md. The modules:

    store        the sandbox: a folder and a DuckDB file per run under <data dir>/debug/<run id>/
    engine       runs a run's stages in a worker thread; play, pause, step and reset
    stages/      one module per stage; each calls the code the real pipeline uses (no copies)
    corpus       read-only lookups of reports already in the corpus ("pick a corpus report")
    pdfview      page count, page sizes and page pictures of the run's PDF
    textcompare  how close our extracted text is to the World Bank's own text export

Isolation: a run reads the real database only to look up a corpus report (read-only connection), and writes only
inside its own folder. It logs no pipeline event, queues no job and adds nothing to the corpus or the search index.
The models (embedding, decision, answer, vision) are shared and called the same way the app calls them.
"""
