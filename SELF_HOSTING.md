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
| `CORPO_DATABASE_URL` or `DATABASE_URL` | Your Postgres. Required for culture cards and live reports on a webhook host. A free database: create a project at https://neon.tech and copy the connection string. `auto` uses this instead of SQLite when it is set. |
| `CORPO_RETENTION` | `full` (default), `scores` (score, tactics, and spans capped at 80 characters, never the full message or the rewrite), or `none`. |
| `CORPO_RETENTION_DAYS` | Default `90`. `0` keeps rows. |
| `SLACK_BOT_TOKEN` | `xoxb-…` |
| `SLACK_APP_TOKEN` | `xapp-…` with `connections:write`, only for Socket Mode. |
| `SLACK_SIGNING_SECRET` | Required for the Vercel webhook routes. |
| `SLACK_REACTION` | Default `dart`. A custom emoji name is fine. Unknown names still post if Slack has them. |
| `SLACK_REACTION_CHANNELS` | Unset or `*` reacts in every channel the bot is in. A comma-separated list of channel IDs restricts that. `none` reacts nowhere. |
| `TELEGRAM_BOT_TOKEN` | From BotFather. |
| `TELEGRAM_REACTION` | Default `👀`. Must be in Telegram's reaction set. `🎯` is not. It is only valid for dice. |
| `TELEGRAM_WEBHOOK_SECRET` | Required before `/api/telegram` accepts updates. |
| `TELEGRAM_REACTION_CHATS` | Unset or `*` reacts in every chat. A list of chat IDs restricts that. `none` reacts nowhere. |
| `BLOB_READ_WRITE_TOKEN` | Only if this deployment hosts its own board. Leave it blank to publish to the shared board. |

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

Vercel is one option. Railway, Render, and Docker on your own machine are the others. The non-technical steps are in `INSTALL.md`.

**Socket Mode (a process that stays up).** Create the app from `slack/manifest.socket.yml`. Install it. Put the bot token and the app-level token in the environment. Invite the bot. Reactions are on in every channel it joins. A workspace admin runs `/corpo disable` to turn them off for one channel. Slack has no personal opt-out.

**Webhooks (Vercel or any HTTPS host).** Create the app from `slack/manifest.webhook.yml`. Replace every `YOUR-HOST` with your origin, with no trailing slash, before you paste the manifest.

- Event Subscriptions request URL: `https://YOUR-HOST/api/slack/events`
- Slash command and button URL: `https://YOUR-HOST/api/slack/command`
- Set `SLACK_SIGNING_SECRET` and `SLACK_BOT_TOKEN`.
- Set `CORPO_DATABASE_URL` or cards and live reports cannot be built. The command says so and names Neon.
- Leave `SLACK_REACTION_CHANNELS` unset to react everywhere the bot is invited.

Bot scopes are in both manifests: history, names, `chat:write`, `reactions:write`, `files:write`, `commands`. `/corpo card` uploads the PNG. `/corpo publish 30d` posts the aggregate. `enable` and `disable` check `users.info` for `is_admin` or `is_owner`.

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

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,CORPO_LLM_MODEL,CORPO_LLM_PREFILTER,CORPO_THRESHOLD,CORPO_STORAGE,CORPO_RETENTION,CORPO_RETENTION_DAYS,CORPO_DATABASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_ORG_SECTOR,CORPO_ORG_LOGO,CORPO_HIRING,CORPO_CAREERS_URL,CORPO_PUBLIC_URL,CORPO_BOARD_URL,BLOB_READ_WRITE_TOKEN)

The button creates a project on the Vercel account of the person who clicks it. Set `CORPO_DATABASE_URL` if you want cards. A free Postgres string comes from https://neon.tech. Leave it empty to score and react without storing messages. `BLOB_READ_WRITE_TOKEN` is only for hosting your own board. After you fork, point the clone URL at your fork if you want the project to track your copy.

From a checkout, without GitHub:

```bash
npx vercel
npx vercel --prod
```

### Railway and Render

The image entrypoint is `node dist/cli.js`. The two hosts apply a start command differently.

Railway's `startCommand` replaces that entrypoint. `railway.json` sets the full command `node dist/cli.js slack`.

Render's `dockerCommand` replaces only the image `CMD`, then Docker still runs the entrypoint. `render.yaml` sets `dockerCommand: slack`, which becomes `node dist/cli.js slack`. Setting the full command there would run `node dist/cli.js node dist/cli.js slack`.

Docker Compose does the same as Render: `command: ["slack"]`.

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

On your own host:

```bash
node dist/cli.js check "We're exploring options and will share more when appropriate."
```

You want a flagged, evasive score and a rewrite. The line says `heuristic` until a model is configured.

## Storage

| Mode | When | Leaderboard |
| --- | --- | --- |
| none | no `CORPO_DB_PATH` and no Postgres URL, or `CORPO_STORAGE=none` | not saved |
| sqlite | `CORPO_DB_PATH` set | file on that machine |
| postgres | `CORPO_DATABASE_URL` or `DATABASE_URL` | your database |

`CORPO_RETENTION=scores` keeps the score and the flagged spans, not the full message. `none` writes no rows even if a database is configured.
