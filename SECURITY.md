# Security and privacy

Corpo Speak is self-hosted. There is no central service, no telemetry, and no phone-home. Each organization runs its own process with its own tokens and its own database. The public demo, if one exists, is just another deployment. The code does not call it.

## What stays on your infrastructure

- Message text the bot sees, if you configured storage.
- Scores, tactics, and rewrites.
- Channel reaction settings and, on Telegram only, opt-out records.
- Slack and Telegram tokens, the Slack signing secret, and the LLM key. Those live in environment variables on your host.

If `CORPO_STORAGE=none`, or you set neither `CORPO_DB_PATH` nor a Postgres URL, the process scores and can react, and it writes nothing.

`CORPO_RETENTION` controls what a configured database keeps:

- `full` stores the message text.
- `scores` stores the score and the flagged spans, not the full message.
- `none` stores nothing, even if a database URL is set.
- `CORPO_RETENTION_DAYS` deletes rows older than that many days. `0` keeps them.

Slack has no personal opt-out. Turning reactions off is a channel setting. Telegram opt-out deletes that person's stored rows on that deployment.

## What gets sent to the LLM provider

Only when `CORPO_LLM_API_KEY` is set, and only for messages the pre-filter does not skip (very short notes, and messages the heuristic already finds specific and owned, unless `CORPO_LLM_PREFILTER=false`).

The request body is an OpenAI-compatible chat completion to `CORPO_LLM_BASE_URL` (default `https://api.openai.com/v1`, or any compatible host you choose, including one on your network). It contains:

- the system rubric (instructions, no user data)
- the message text
- optional thread context the bot was given (the question being answered)
- short notes from the heuristic (tactic names, not a copy of your directory)

It does not include Slack tokens, Telegram tokens, database URLs, or message history beyond that one message and its context. The provider you configure sees that payload under their terms. This project does not add another recipient.

If the key is unset, nothing is sent. Scoring stays on the structural heuristic.

## Reporting a problem

Open an issue in your fork, or in the repository you cloned. Do not paste live tokens or customer message text into a public issue.
