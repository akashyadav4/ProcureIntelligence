"""PRISM backend."""
import os

# LiteLLM fetches its model price list from raw.githubusercontent.com when it is imported, unless told to use the copy it ships with.
# PRISM calls no outside service of its own accord, so it uses the shipped copy (a value already in the environment still wins).
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
