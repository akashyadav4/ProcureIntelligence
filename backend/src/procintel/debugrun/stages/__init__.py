"""The stages of a debug run, in order. Each module defines one STAGE (procintel.debugrun.engine.Stage) whose function
calls the same code the real pipeline uses and returns what it did.

Part "document" runs when Play is pressed after loading a document; part "question" runs after a question is asked.
To add a stage: write a module with a STAGE and list it below, in pipeline order.
"""
from procintel.debugrun.stages import chunking, extract, figures, identify, source, tables

STAGES = [
    source.STAGE,      # 1  the document: uploaded PDF or corpus report
    identify.STAGE,    # 2  what it is (ICR, ISR, other)
    extract.STAGE,     # 3  the text of each page, and how close it is to the World Bank's text
    tables.STAGE,      # 4  tables rebuilt from the PDF's layout
    figures.STAGE,     # 5  charts, maps and photos with their captions
    chunking.STAGE,    # 6  the passages search will use
]

BY_ID = {s.id: s for s in STAGES}
