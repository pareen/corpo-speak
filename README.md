# Corpo Speak Detector

**Not technical? [Start here](INSTALL.md).**

The McKinsey era is over. High-agency people want PayPal and SpaceX cultures: direct, specific, owners named, bad news first. The next companies will publish a culture audit to hire them. Run this on your Slack or Telegram, publish a culture card, and show candidates how the team actually writes.

Scores workplace writing for evasion: no owner, no date, no number, buried bad news, or a reply that does not answer the question. You run it. Bring your own Slack app, Telegram bot, model key, and database. Message text stays on your machine. See [SELF_HOSTING.md](SELF_HOSTING.md) and [SECURITY.md](SECURITY.md).

Repo: https://github.com/pareen/corpo-speak · Fork: https://github.com/pareen/corpo-speak/fork

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,CORPO_LLM_MODEL,CORPO_LLM_PREFILTER,CORPO_THRESHOLD,CORPO_STORAGE,CORPO_RETENTION,CORPO_RETENTION_DAYS,CORPO_DATABASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_ORG_SECTOR,CORPO_ORG_LOGO,CORPO_HIRING,CORPO_CAREERS_URL,CORPO_PUBLIC_URL,CORPO_BOARD_URL,BLOB_READ_WRITE_TOKEN)

`/` on the public site is the landing page. A sample leaderboard is at `report.html` after `npm run demo`.

![Sample report from the demo corpus](docs/report-preview.png)

## Try it

Requires Node.js 22 or newer.

```bash
npm install
npm run build
node dist/cli.js check "Let's circle back and leverage our synergies to move the needle"
```

That flags the sentence. It names no owner, no date, and no number. The direct version tells you what is missing. With no API key and no `CORPO_LLM_BASE_URL` this is the structural heuristic. Set `CORPO_LLM_API_KEY`, or set `CORPO_LLM_BASE_URL` alone for a local server, and the model judges the whole message. A timeout falls back to the heuristic.

```bash
npm run demo
```

Then open `reports/demo.html` in a browser (`xdg-open` on Linux, `open` on macOS, `start` on Windows).

`npm run demo` loads 47 sample messages and writes `reports/demo.md`, `reports/demo.html`, `reports/demo.csv`, and `reports/demo-items.csv`. `corpo report` does the same load automatically when the database is empty.

During development you can skip the build:

```bash
npm run corpo -- check "per my last email, let's take this offline"
```

Node prints an experimental warning for its built-in SQLite. The database still works.

## What you need to supply

| Piece | Required secrets | Without them |
| --- | --- | --- |
| Scorer, CLI, reports, MCP | none | works |
| Optional nuance and a smoother translation | `CORPO_LLM_API_KEY` | rules only |
| Slack bot | `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` | `corpo slack` exits and says so |
| Telegram bot | `TELEGRAM_BOT_TOKEN` | `corpo telegram` exits and says so |
| Google Docs | service-account file or OAuth refresh token | local files still scan |

Copy `.env.example` to `.env`. Nothing in `.env` is committed.

## How a score is made

A high score means the message avoids being direct. Buzzwords are not the score. "Synergy isn't a plan. Priya ships the export on March 3. The p95 is 180ms." is direct. "We're exploring options and will share more when appropriate." is evasive and contains no jargon.

The heuristic, used when no LLM key and no `CORPO_LLM_BASE_URL` are set, looks at the whole message: missing owner, date, and number; passive constructions; hedge density; nominalizations; and whether a reply answers the question in `context`. It also catches a short list of German, French, and Spanish hedges. Every other language is the model's job. It is labeled `heuristic` because it is rougher than a reader.

With `CORPO_LLM_API_KEY`, the model is the judge. The prompt is the rubric in [docs/research.md](docs/research.md): specificity, directness, ownership, commitment, candour, evasion, and signal. It returns the spans, why each one avoids something, what the message is hiding, the questions a direct reader would ask, and a rewrite that does not invent facts. Very short messages are skipped. Messages the heuristic already finds specific and owned are skipped unless `CORPO_LLM_PREFILTER=false`. Results are cached in the process. What leaves your network is described in [SECURITY.md](SECURITY.md).

## Eval

`npm run eval` scores `evals/corpus.json` with the heuristic. `npm run eval -- --llm` also sends every message to the model when `CORPO_LLM_API_KEY` is set (pre-filter off). With no key, that flag prints a skip line and leaves the heuristic numbers.

The set has 151 labelled workplace messages: Slack, Telegram, email, status updates, incident notes, investor updates, and replies that include the question as context. Nine of them are German, French, or Spanish. Verdicts are direct (57), evasive (58), and mixed (36). Each non-direct item lists the avoidance tactics and a one-line rationale. Fourteen items carry a `note` where a second reader could flip the verdict without breaking the rules. Those stay in the scores and are also reported with the notes removed.

Label rules, applied the same way on both splits:

- **Direct.** A reader can act, or the question asked is answered. A measured fact with a period counts. So does an honest "I don't know; I will know by Tuesday." Politeness and jargon do not change the label. Tactics are empty.
- **Evasive.** No usable fact. Process, optimism, abstraction, or a reply that ignores the question.
- **Mixed.** One real anchor (a person, a date, a plain failure, or a bare number) and one material gap.

The original 142 messages were split before any scoring. The nine language rows were assigned before they were scored: 91 train, 60 test, with every verdict in both. Tuning used train only. Bands are the product's: direct under 35, mixed from 35 to 59, evasive at 60 and above. Binary precision and recall treat mixed and evasive as the positive class.

Held-out heuristic result (test, n=60):

| | Precision | Recall | F1 |
| --- | ---: | ---: | ---: |
| Binary (not direct) | 1.00 | 0.71 | 0.83 |
| Binary, notes removed | 1.00 | 0.81 | 0.89 |
| Direct | 0.60 | 1.00 | 0.75 |
| Mixed | 0.50 | 0.19 | 0.27 |
| Evasive | 0.92 | 0.85 | 0.88 |

Macro F1 on the test split is 0.63. Confusion, gold rows by predicted columns (direct, mixed, evasive): direct 18/0/0, mixed 11/3/2, evasive 1/3/22. No direct message was flagged.

Test tactic F1: deflection 0.91, hedge 0.80, buried_news 0.55, no_owner 0.29, no_commitment 0.07, padding 0.00, vagueness 0.00. Vagueness is almost invisible to the heuristic. It has no abstraction detector beyond a nominalization ratio.

Train, for the record (n=91): binary F1 0.87, macro F1 0.79, evasive F1 0.97, mixed F1 0.53, direct recall 1.00. The gap from train to test is mostly the mixed class.

Worst held-out misses: "It's complicated… Happy to walk through the nuance live" scored direct, because sentence-initial "Happy" was read as a person's name. "Should be able to get the export out next week, barring surprises" scored 84 (evasive) against a mixed label. "We're seeing something like a 3x…" scored mixed, not evasive. The recurring miss, on both splits, is a mixed note that already has a number and a date. The heuristic treats those two anchors as enough and calls it direct.

## Culture card and board

`corpo card 30d` writes three PNGs (X 1200×675, LinkedIn 1200×627, Open Graph 1200×630) and a caption. It needs at least 40 scored messages across 7 days. The card is directness (100 minus the average evasion score), the flag rate, up to three strengths, the trend, the sample, and a tier from Musk-grade direct down to McKinsey fog. A high flag rate cannot wear the top badge.

`/corpo card` in Slack and `/card` in Telegram do the same and show a **Publish to board** button. `corpo card --publish` posts without the button. Both send the signed aggregate and the card image to `CORPO_BOARD_URL`. Message text and names stay on your machine. The same instance key updates or deletes the row (`corpo card --unpublish`).

The board at `board.html` reads that store only. Get on it: fork, run, click publish.

## CLI

```bash
node dist/cli.js check "text"          # or: check -   to read stdin
node dist/cli.js check "text" --json
node dist/cli.js scan ./memo.md --author "Dana Cho"
node dist/cli.js scan ./notes.docx
node dist/cli.js scan ./brief.pdf
node dist/cli.js scan "https://docs.google.com/document/d/DOC_ID/edit"
node dist/cli.js report --platform slack --from 2026-10-01 --format all --out reports/q4
node dist/cli.js card 30d              # culture card from the last 30 days
node dist/cli.js card 30d --publish
node dist/cli.js seed                  # add the demo corpus
node dist/cli.js seed --reset          # wipe the database, then add it
node dist/cli.js slack
node dist/cli.js telegram
node dist/cli.js mcp                   # stdio
node dist/cli.js mcp --http 8787       # Streamable HTTP
```

`scan` reads `.md`, `.txt`, `.markdown`, `.docx`, and `.pdf`. Docx and PDF authors are read from file metadata when present; `--author` overrides that. Passages are stored unless you pass `--no-save`. A Google Doc's body is attributed to the owner. Comments are attributed to the people who wrote them. Revision history is listed as contributors; the Docs API does not expose per-paragraph authorship.

`report` filters: `--platform`, `--channel`, `--person`, `--from`, `--to`. Formats: `md`, `html`, `csv`, `json`, or `all`. People are ranked by total score (load), with average, flag rate, top phrases, the worst examples, and a weekly trend.

## Privacy

Reactions are on in every channel the bot is invited to. An admin can turn them off for one channel. Leave `SLACK_REACTION_CHANNELS` and `TELEGRAM_REACTION_CHATS` unset (or set them to `*`) for that default. Set a comma-separated list of ids to restrict it, or `none` to react nowhere.

- Slack: `/corpo enable` and `/corpo disable` in a channel. Only a workspace admin (`users.info` `is_admin` or `is_owner`) can run them.
- Telegram: `/enable` and `/disable` work only for a group admin.
- Telegram: `/optout` deletes that person's stored messages on this deployment. Slack does not have that command.
- `/corpo threshold 55` sets a channel flag line. `threshold default` returns to `CORPO_THRESHOLD`. On Telegram, only an admin can change it.

Reports omit opted-out people. The weekly Slack post is a separate switch: it runs only if `SLACK_WEEKLY_CHANNEL` is set.

## Slack

Socket Mode, so the bot does not need a public URL.

1. Go to [api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From a manifest**. For this long-running bot, paste `slack/manifest.socket.yml`.
2. Install the app to the workspace. Copy the **Bot User OAuth Token** (`xoxb-…`) to `SLACK_BOT_TOKEN`.
3. **Basic Information → App-level tokens → Generate Token and Scopes**, with the scope `connections:write`. Copy the `xapp-…` token to `SLACK_APP_TOKEN`. That manifest turns Socket Mode on; this token is what the socket uses.
4. Invite **@Corpo Speak** to a channel.
5. `node dist/cli.js slack`
6. Flagged messages get `:dart:` in every channel the bot is in. A workspace admin runs `/corpo disable` to turn that off for one channel.

Bot scopes in the manifest:

- `channels:history`, `groups:history`, `im:history`, `mpim:history` — read messages where the bot has been added
- `channels:read`, `groups:read`, `im:read`, `mpim:read`, `users:read` — names for the report
- `chat:write` — the optional weekly digest
- `reactions:write` — the emoji
- `commands` — `/corpo`

`/corpo` subcommands: `check <text>`, `card [period]`, `publish [period]`, `report [channel] [period]`, `enable`, `disable`, `threshold <n>`, `help`. Periods look like `7d`, `30d`, `90d`, or `ever`. `report all` is every channel. Replies are ephemeral. The default reaction is `:dart:` (`SLACK_REACTION`, name only, no colons). A custom emoji name works if the workspace has it. Unknown names fall back only if you set `dart`. `enable` and `disable` require a workspace admin.

Set `SLACK_WEEKLY_CHANNEL` to a channel ID (`C…`) to post last week's leaderboard once during `SLACK_WEEKLY_HOUR` (default 9) on `SLACK_WEEKLY_WEEKDAY` (1 = Monday) in `SLACK_TIMEZONE`.

## Telegram

1. Message [@BotFather](https://t.me/BotFather), `/newbot`, and put the token in `TELEGRAM_BOT_TOKEN`.
2. `/setprivacy`, choose the bot, **Disable**. Privacy mode hides ordinary group messages from the bot. Turning it off, or making the bot a group admin, is what lets it score the room. Then remove and re-add the bot so Telegram applies the change.
3. `node dist/cli.js telegram`
4. Flagged messages get 👀 in every group the bot is in. An admin runs `/disable` to turn that off for one group.

Commands: `/check`, `/card`, `/publish`, `/report`, `/enable`, `/disable`, `/optout`, `/optin`, `/threshold`, `/help`.

Flagged messages get a reaction via `setMessageReaction`. The default is 👀. 🎯 is not in Telegram's reaction set. It is only valid as a dice emoji. `TELEGRAM_REACTION` must be one of 👀 🤔 🤨 🔥 💯 🤯 👎 🤝. A group that has disabled reactions will reject the call. The message is still scored and the error is logged.

## Google Docs

Enable the Google Docs API and the Google Drive API on the cloud project.

**Service account.** Create a key, save the JSON somewhere outside the repo, and set `GOOGLE_APPLICATION_CREDENTIALS` to that path. Share each document with the service account's email as a viewer.

**OAuth refresh token.** Create a desktop OAuth client, then:

```text
https://accounts.google.com/o/oauth2/v2/auth?client_id=CLIENT_ID&redirect_uri=http://localhost&response_type=code&access_type=offline&prompt=consent&scope=https://www.googleapis.com/auth/documents.readonly%20https://www.googleapis.com/auth/drive.readonly
```

Open that URL, approve, and copy the `code` from the localhost redirect (the browser will fail to connect; the code is in the address bar). Exchange it:

```bash
curl -s https://oauth2.googleapis.com/token \
  -d client_id=CLIENT_ID \
  -d client_secret=CLIENT_SECRET \
  -d code=CODE \
  -d grant_type=authorization_code \
  -d redirect_uri=http://localhost
```

Put `client_id`, `client_secret`, and `refresh_token` in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REFRESH_TOKEN`.

```bash
node dist/cli.js scan "https://docs.google.com/document/d/DOC_ID/edit"
```

## MCP

Stdio, for Cursor or any other MCP client:

```json
{
  "mcpServers": {
    "corpo-speak": {
      "command": "node",
      "args": ["/absolute/path/to/dist/cli.js", "mcp"],
      "env": {
        "CORPO_DB_PATH": "/absolute/path/to/data/corpo.sqlite"
      }
    }
  }
}
```

HTTP, after `node dist/cli.js mcp --http 8787`:

```json
{
  "mcpServers": {
    "corpo-speak": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

`GET /health` returns `{ "ok": true }`. The HTTP server checks the Host header (`CORPO_MCP_HOSTS`, default `localhost,127.0.0.1,::1`).

Tools:

| Tool | What it does |
| --- | --- |
| `score_text` | Score, phrases with spans, translation |
| `translate_corpo_speak` | Plain-English rewrite and the phrase glosses |
| `scan_document` | Local file or Google Docs URL |
| `get_report` | Leaderboard, trend, worst examples. Filters: `platform`, `channel`, `person`, `from`, `to` |
| `get_leaderboard` | The same filters, people only |

## Docker

Slack, Telegram, and the MCP HTTP server share one SQLite file.

```bash
cp .env.example .env
docker compose up --build
```

MCP is published on port 8787. The bots exit on startup if their tokens are blank, and Compose restarts them, so leave a service out of the file if you are not using it.

## Storage

The CLI uses SQLite at `CORPO_DB_PATH`, default `./data/corpo.sqlite`, with WAL and a busy timeout so the bots and MCP can share the file. Set `CORPO_DATABASE_URL` and `auto` uses Postgres instead, including on the webhook host. Each row has platform, channel, author id, display name, time, text, score, phrases, and translation. `scores` retention keeps the author, the score, the tactics, and spans capped at 80 characters, never the full message or the rewrite.

## Vercel

`/` is the landing page. The HTML report and the HTTP API deploy as Vercel functions. There is no public paste box. Score a sentence with `corpo check` on your own host. SQLite is not used on Vercel. Set `CORPO_DATABASE_URL` (a free Postgres from [Neon](https://neon.tech) works) and the webhook stores messages in that database, respects `CORPO_RETENTION`, and `/corpo card`, `/report`, and `/publish` use those rows. Without the URL, the bot still scores and reacts, and the card command says what to add.

`BLOB_READ_WRITE_TOKEN` is only needed if this deployment hosts its own board. Leave it blank when you publish cards to the shared board.

| URL | What it does |
| --- | --- |
| `/` | Landing page |
| `GET /api/report` | Demo leaderboard as JSON. `?format=md` returns Markdown |
| `POST /api/mcp` and `POST /mcp` | Stateless MCP Streamable HTTP (JSON-RPC) |
| `POST /api/slack/events` | Slack Events API |
| `POST /api/slack/command` | Slash command `/corpo` |
| `POST /api/telegram` | Telegram webhook |

Set these on the Vercel project, not in a file on the deployment machine:

- `SLACK_SIGNING_SECRET` so Slack requests are verified
- `SLACK_BOT_TOKEN` if reactions should be added
- `CORPO_DATABASE_URL` — Postgres. Required for cards and live reports. [Neon](https://neon.tech) has a free database
- `CORPO_RETENTION` — `full`, `scores`, or `none`
- `SLACK_REACTION_CHANNELS` — unset or `*` reacts everywhere the bot is invited. A list of channel IDs restricts that. `none` reacts nowhere
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET` — required; the route rejects updates without it
- `TELEGRAM_REACTION_CHATS` — same rule as the Slack list
- `BLOB_READ_WRITE_TOKEN` — only to host your own board

Create the Slack app from `slack/manifest.webhook.yml`. Replace every `YOUR-HOST` with the deployment origin before you paste it. Socket Mode stays off. The long-running bot uses `slack/manifest.socket.yml` instead. Then:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://<host>/api/telegram" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

`corpo slack` (Socket Mode) and `corpo telegram` (long polling) still need a process that stays up: your machine, Docker, or another host. The weekly Slack digest is part of that process too. A webhook deployment with `CORPO_DATABASE_URL` stores live messages itself.

## Tests

```bash
npm test
```

The suite covers the scorer (including the canonical sentence and the LLM fallback), the report math and the three exports, channel reactions and Telegram deletion, document and PDF reading, the weekly clock, the MCP tools over an in-memory transport, HTTP `/health` on an ephemeral port, and the CLI.
