# Backend image (the API). Fill the data with: docker run ... procintel-api python -m procintel.datasource.sync --apply
# Settings are environment variables; see .env.example.
ARG PYTHON_IMAGE=python:3.13-slim

FROM ${PYTHON_IMAGE} AS deps
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
COPY requirements.lock /tmp/
RUN pip install --prefix=/install -r /tmp/requirements.lock

FROM ${PYTHON_IMAGE}
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app/src PROCINTEL_DATA_DIR=/data
WORKDIR /app
COPY --from=deps /install /usr/local
COPY src ./src
COPY contracts ./contracts
RUN useradd --create-home --uid 1001 app && mkdir -p /data && chown app /data
USER app
EXPOSE 8000
CMD ["uvicorn", "procintel.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
