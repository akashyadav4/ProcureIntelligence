# The company model gateway

PRISM can take every model from the company's API gateway instead of the models you enter on the admin app's Models page. You flip
between the two with one switch; nothing is lost either way.

## The switch

Admin app, **Settings, Models, Model source**:

- **Custom models** (the default): the models, endpoints and keys saved on that page, as always.
- **Company gateway**: every model comes from the gateway. The page's own model, endpoint and key fields are not used (they are kept and
  come back when you switch back). The login, the addresses and the model names are read from `backend/.env` only, so no company
  credential is ever typed into, stored by or shown in the browser. The page shows only whether `.env` is complete, by name, never a value.

A switch applies to the next request, without a restart. It is refused if `.env` is incomplete, and also if it would change the
embedding model while search vectors are already stored (the new model would not match them): use the same embedding model on both
sides, or embed again from the Jobs page first.

## What goes in `.env`

Use **`backend/.env.company.example`**: a file with only the company settings, each as an empty line to fill in. Copy it to
`backend/.env` (it replaces the local-model template; the scripts add the admin password and token lines themselves). It holds the Azure AD login (tenant, client, secret, scope) or a fixed
token; the subscription key and any other headers; the chat and embeddings addresses; and the model of each role (answer, judge,
background, embeddings, vision). Everything in `.env` is read when the backend starts, so restart it after a change.

## How it calls the gateway

- **Chat** (answers, tool calls, streaming, the second check, background jobs): OpenAI format, `POST <CHAT_URL>` with the model name filled in,
  `Authorization: Bearer <token>` and the subscription key. Models that reason (o3, o4-mini, gpt-5) get `max_completion_tokens` and no temperature.
- **Embeddings**: `POST <EMBED_URL>`; the OpenAI format by default, or `EMBED_FORMAT=gemini` (one text per call). The gemini form and where
  it reads the vector from (`embedding.values`, `embeddings[0].values` or `data[0].embedding`) come from a screenshot of the gateway's docs
  and have not been run against it.
- **Vision** (figure text): the chat route with an image.
- The login token is renewed five minutes before it expires. A 401 means the login or the subscription key is wrong.

## Check it

On the Models page, **Test this model** per role sends one short request through whichever source is active. `python -m procintel.core.doctor`
reports the gateway too.

## What has been verified

Everything above is tested against a fake gateway on a developer's computer (the address and its query string, the headers, streaming,
tool calls, both embedding formats, the token renewal). It has not been run against the real gateway; the first run on the company laptop
is the real test.
