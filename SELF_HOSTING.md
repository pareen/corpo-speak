# Self-hosting

Corpo Speak is a standalone bot. You fork it, deploy it, and bring your own Slack app, Telegram bot, model key, and database. Nothing in the code depends on a hosted demo. If you do not configure storage, it evaluates and reacts and stores nothing.

## 1. Get the code

```bash
git clone https://github.com/pareen/corpo-speak.git
cd corpo-speak
npm install
npm run build
npm test
npm run eval
```

## 2. Configure

```bash
cp .env.example .env
```

| Variable | Purpose |
| --- | --- |
| `CORPO_LLM_API_KEY` | Optional. Your key for an OpenAI-compatible API. Blank means the heuristic only. |
| `CORPO_LLM_BASE_URL` | Default `https://api.openai.com/v1`. Point this at your provider or a local server. |
| `CORPO_LLM_MODEL` | Default `gpt-4o-mini`. |
| `CORPO_LLM_PREFILTER` | Default on. Skips the model when the heuristic already sees a specific, owned message. Set `false` to send every substantial message. |
| `CORPO_THRESHOLD` | Default `40`. At or above this, the message is evasive. |
| `CORPO_STORAGE` | `auto` (default), `sqlite`, `postgres`, or `none`. |
| `CORPO_DB_PATH` | SQLite file. Set this for Docker or a long-running VM. |
| `CORPO_DATABASE_URL` or `DATABASE_URL` | Your Postgres (Neon, Supabase, RDS, or anything with a URL). Used when storage is `postgres`, or `auto` and no SQLite path is set. |
| `CORPO_RETENTION` | `full` (default), `scores` (spans and score only), or `none`. |
| `CORPO_RETENTION_DAYS` | Default `90`. `0` keeps rows. |
| `SLACK_BOT_TOKEN` | `xoxb-…` |
| `SLACK_APP_TOKEN` | `xapp-…` with `connections:write`, only for Socket Mode. |
| `SLACK_SIGNING_SECRET` | Required for the Vercel webhook routes. |
| `SLACK_REACTION` | Default `dart`. A custom emoji name is fine. Unknown names still post if Slack has them. |
| `SLACK_REACTION_CHANNELS` | Webhook mode only. Comma-separated channel IDs, or `*`. Empty means never react. |
| `TELEGRAM_BOT_TOKEN` | From BotFather. |
| `TELEGRAM_REACTION` | Default `👀`. Must be in Telegram's reaction set. `🎯` is not. It is only valid for dice. |
| `TELEGRAM_WEBHOOK_SECRET` | Required before `/api/telegram` accepts updates. |
| `TELEGRAM_REACTION_CHATS` | Webhook mode. Chat IDs, or `*`. |

What the model receives is described in `SECURITY.md`.

## Culture card

Set `CORPO_ORG_NAME`, `CORPO_ORG_WEBSITE`, and, if you are hiring, `CORPO_HIRING=true` plus `CORPO_CAREERS_URL`.

```bash
node dist/cli.js card 30d
node dist/cli.js card 30d --publish
node dist/cli.js card --unpublish
```

Publish is the only way onto the public board. It posts a signed aggregate to `CORPO_BOARD_URL` (`/api/board/submit`). The private key is created at `data/listing-key.pem` and stays on your host. Slack's Publish to board button and Telegram's button call the same endpoint. The board does not accept a pull request.

## 3. Slack app

**Socket Mode (a process that stays up).** Create the app from `slack/manifest.yml`. Install it. Put the bot token and the app-level token in the environment. Invite the bot. In the channel, `/corpo enable`. There is no personal opt-out on Slack.

**Webhooks (Vercel or any HTTPS host).** Use a Slack app with Socket Mode off.

- Event Subscriptions request URL: `https://<your host>/api/slack/events`
- Slash command `/corpo` request URL: `https://<your host>/api/slack/command`
- Set `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN`.
- Reactions only fire for channels listed in `SLACK_REACTION_CHANNELS`.

Bot scopes are listed in `slack/manifest.yml`: history, names, `chat:write`, `reactions:write`, `files:write`, `commands`. `/corpo card` uploads the PNG and shows Publish to board.

## 4. Telegram

Create a bot with BotFather. Disable privacy mode (`/setprivacy`) or make the bot an admin, or it will not see ordinary group messages. Re-add it after changing privacy.

Long polling:

```bash
node dist/cli.js telegram
```

Webhook, after the host is up:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://<your host>/api/telegram" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

`/optout` on Telegram deletes that person's stored messages on this deployment. Slack does not have that command.

## 5. Where to run it

### Your own Vercel project

Import the repository in the Vercel dashboard (your team, your project). Framework: Other. Do not set a build command. The repo's `vercel.json` already says that.

The public repo is https://github.com/pareen/corpo-speak. Fork it at https://github.com/pareen/corpo-speak/fork. The site reads that repo URL from `site-config.js`.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_CAREERS_URL,CORPO_DATABASE_URL)

The button creates a project on the Vercel account of the person who clicks it. Leave the database URL empty to store nothing. After you fork, point the clone URL at your fork if you want the project to track your copy.

From a checkout, without GitHub:

```bash
npx vercel
npx vercel --prod
```

### Docker on a machine you control

`docker-compose.yml` runs the Slack Socket Mode bot, the Telegram long-polling bot, and the MCP HTTP server. They share a SQLite file at `/data/corpo.sqlite`.

```bash
cp .env.example .env
# set CORPO_DB_PATH=/data/corpo.sqlite in the environment the compose file already sets
docker compose up --build
```

### Local

```bash
npm install
npm run build
CORPO_DB_PATH=./data/corpo.sqlite node dist/cli.js check "We're exploring options and will share more when appropriate."
CORPO_DB_PATH=./data/corpo.sqlite node dist/cli.js slack
CORPO_DB_PATH=./data/corpo.sqlite node dist/cli.js telegram
node dist/cli.js mcp
```

## 6. Check that it works

```bash
npm test
npm run eval
```

The eval must flag "We're exploring options and will share more when appropriate." and must not flag "Synergy isn't a plan. Priya ships the export on March 3. The p95 is 180ms."

Then:

```bash
curl -s https://<your host>/api/check \
  -H 'content-type: application/json' \
  -d '{"text":"We'\''re exploring options and will share more when appropriate."}'
```

You want `"flagged": true` and a `rewrite`. `tier` is `heuristic` until the LLM key is set.

## Storage

| Mode | When | Leaderboard |
| --- | --- | --- |
| none | no `CORPO_DB_PATH` and no Postgres URL, or `CORPO_STORAGE=none` | not saved |
| sqlite | `CORPO_DB_PATH` set | file on that machine |
| postgres | `CORPO_DATABASE_URL` or `DATABASE_URL` | your database |

`CORPO_RETENTION=scores` keeps the score and the flagged spans, not the full message. `none` writes no rows even if a database is configured.
