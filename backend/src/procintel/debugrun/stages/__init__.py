"""The stages of a debug run, in order. Each module defines one STAGE (procintel.debugrun.engine.Stage) whose function
calls the same code the real pipeline uses and returns what it did.

    document/   part 1, run by Play after a document is loaded: from the PDF to a search index of its passages
    question/   part 2, run by asking a question: from the question to the checked answer

To add a stage: write a module with a STAGE in the part's folder and list it below, in pipeline order.
"""
from procintel.debugrun.stages.document import (chunking, embedding, extract, figures, identify, index, source, tables,
                                                 tagging)
from procintel.debugrun.stages.question import answer, evidence, model, prompt, question, retrieval

STAGES = [
    source.STAGE,      # 1  the document: uploaded PDF or corpus report
    identify.STAGE,    # 2  what it is (ICR, ISR, other)
    extract.STAGE,     # 3  the text of each page, and how close it is to the World Bank's text
    tables.STAGE,      # 4  tables rebuilt from the PDF's layout
    figures.STAGE,     # 5  charts, maps and photos with their captions
    chunking.STAGE,    # 6  the passages search will use
    embedding.STAGE,   # 7  a vector per passage
    tagging.STAGE,     # 8  problem tags: decision model, then a language model's check
    index.STAGE,       # 9  the real retriever over this document only
    question.STAGE,    # 10 the question, clarified and reworded as the app does
    retrieval.STAGE,   # 11 keyword, semantic and fused rankings
    evidence.STAGE,    # 12 which passages count as evidence
    prompt.STAGE,      # 13 exactly what the language model is given
    model.STAGE,       # 14 exactly what it writes
    answer.STAGE,      # 15 the answer after every sentence is checked
]

BY_ID = {s.id: s for s in STAGES}
QUESTION_STAGES = [s.id for s in STAGES if s.part == "question"]
