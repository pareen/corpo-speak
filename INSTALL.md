# Install Corpo Speak

Not technical? Start here.

You end up with the bot in your Slack, your Telegram, or both. You bring your own model key. Message text stays on your machine. We do not store it.

Pick one host. They all run the same bot.

- **Vercel.** Click a button. Slack talks to a public URL. Cards need a free Postgres database.
- **Railway or Render.** A small server that stays on. Slack connects out. No public URL.
- **Docker on a computer you control.** Same idea, on your own machine.

## Copy this into your AI

```
Set up Corpo Speak Detector for someone who is not an engineer. Use plain language. Ask before anything that cannot be undone. Never ask them to paste a token, key, or password into this chat. They type secrets on the host's settings page.

The public repo is https://github.com/pareen/corpo-speak
The fork page is https://github.com/pareen/corpo-speak/fork

First question, and wait for the answer: which host? Vercel, an always-on host (Railway or Render), or Docker on their own server. Then follow only that path. Also ask Slack, Telegram, or both, and set up only what they chose.

Shared rules for every path:
- Fork first. If gh is logged in: gh repo fork pareen/corpo-speak --clone
  If not, they open https://github.com/pareen/corpo-speak/fork and click Fork, then clone their fork.
- A model is optional. OpenAI, Groq, Gemini, or Ollama at http://127.0.0.1:11434/v1 all work. A local server can leave CORPO_LLM_API_KEY blank and set CORPO_LLM_BASE_URL. They type the key on the host, not in this chat.
- Company name and website (CORPO_ORG_NAME, CORPO_ORG_WEBSITE) go on the culture card. CORPO_BOARD_URL can stay https://corpo-speak-blond.vercel.app. Set CORPO_HIRING=true and CORPO_CAREERS_URL only if they are hiring.
- Two test messages after the bot is in a channel. Direct: "The export failed at 14:10. I own the fix. It ships Friday." Evasive: "We're exploring options and will share more when appropriate." Slack: /corpo check, then the sentence. Telegram: /check, then the sentence.
- A culture card needs 40 scored messages across 7 days, and a database that keeps them. Then /corpo card 30d, or /card 30d, or npx tsx src/cli.ts card 30d. Publish sends totals, period, sample size, company, site, logo, hiring link, and the card image. Message text stays on their host.
- If a step fails, stop and say what you see. Do not invent tokens. Do not print a secret back.

Path A. Vercel.
1. Deploy first, so there is a real URL. Open:
https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,CORPO_LLM_MODEL,CORPO_LLM_PREFILTER,CORPO_THRESHOLD,CORPO_STORAGE,CORPO_RETENTION,CORPO_RETENTION_DAYS,CORPO_DATABASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_ORG_SECTOR,CORPO_ORG_LOGO,CORPO_HIRING,CORPO_CAREERS_URL,CORPO_PUBLIC_URL,CORPO_BOARD_URL,BLOB_READ_WRITE_TOKEN
After they fork, change repository-url to their fork. Framework: Other. Leave the build command empty.
2. Cards need Postgres. They create a free project at https://neon.tech, copy the connection string, and set CORPO_DATABASE_URL on Vercel. Leave BLOB_READ_WRITE_TOKEN blank unless this deployment hosts its own board.
3. Read the deployment URL (https://something.vercel.app, no trailing slash). Open slack/manifest.webhook.yml and replace every YOUR-HOST with that URL. Show them the filled file. They open https://api.slack.com/apps, Create New App, From an app manifest, paste that file, and create it. Signing secret and bot token go into the Vercel env settings, not this chat. Then they invite the bot.
4. Telegram, if they chose it: @BotFather /newbot. Token goes in the Vercel settings. In a group, /setprivacy off, then remove and re-add the bot. They set TELEGRAM_WEBHOOK_SECRET, then run the setWebhook command from SELF_HOSTING.md in their own terminal.

Path B. Railway or Render (always on, Socket Mode).
1. They do not need a public URL. The bot connects out to Slack.
2. Railway: https://railway.com/new — New project, Deploy from their GitHub fork, Dockerfile. railway.json sets the start command to node dist/cli.js slack. Railway replaces the image entrypoint, so that full command is required.
   Render: https://render.com/deploy?repo=https://github.com/pareen/corpo-speak and point the repo at their fork. render.yaml sets dockerCommand to slack. Render replaces only the image CMD, and the entrypoint is already node dist/cli.js, so the value is just slack. A second worker, if they chose Telegram, uses telegram, not a second copy of the node command.
3. Slack manifest is slack/manifest.socket.yml. No YOUR-HOST to replace. They paste it at https://api.slack.com/apps, create the app, install it, and put the bot token (xoxb-) and the app-level token (xapp-, connections:write) in the host's env. Not in this chat.
4. SQLite needs a disk, or they set CORPO_DATABASE_URL to Neon (https://neon.tech) if they want a card. Without storage the bot still scores and reacts, and /corpo card explains what to add.

Path C. Docker on their own server.
1. From their fork: cp .env.example .env and they fill tokens in that file on the machine. They do not paste the file here.
2. docker compose up --build
   That runs Slack, Telegram, and the MCP server, sharing /data/corpo.sqlite. A blank token makes that service exit. Delete the service from docker-compose.yml if they do not want it.
3. Slack uses slack/manifest.socket.yml, same as Path B. No public URL.
4. Postgres is optional. Set CORPO_DATABASE_URL and CORPO_STORAGE=postgres if they would rather not keep a SQLite file. Cards need one or the other.

Reactions are on in every channel the bot joins. A workspace admin runs /corpo disable to turn that off for one channel. Set SLACK_REACTION_CHANNELS to a comma-separated list of channel ids to limit it, or to none to react nowhere.
```

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,CORPO_LLM_MODEL,CORPO_LLM_PREFILTER,CORPO_THRESHOLD,CORPO_STORAGE,CORPO_RETENTION,CORPO_RETENTION_DAYS,CORPO_DATABASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_ORG_SECTOR,CORPO_ORG_LOGO,CORPO_HIRING,CORPO_CAREERS_URL,CORPO_PUBLIC_URL,CORPO_BOARD_URL,BLOB_READ_WRITE_TOKEN)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/pareen/corpo-speak)

## Vercel

Deploy first. You need the URL before you create the Slack app.

1. Fork https://github.com/pareen/corpo-speak/fork.
2. Click Deploy with Vercel. After you fork, point the link at your fork.
3. Create a free database at https://neon.tech and set `CORPO_DATABASE_URL`. Cards need it. Leave `BLOB_READ_WRITE_TOKEN` blank unless you host the board yourself.
4. Copy the deployment URL. In `slack/manifest.webhook.yml`, replace every `YOUR-HOST` with that URL and no trailing slash.
5. At https://api.slack.com/apps, Create New App, From an app manifest, paste the filled file. Put the signing secret and the bot token in Vercel's settings.
6. Invite the bot to a channel.

## Railway or Render

The bot stays running and opens the Slack connection itself. You do not publish a URL.

1. Fork the repo.
2. Railway: new project from your fork, Dockerfile. `railway.json` sets the start command to `node dist/cli.js slack`, because Railway replaces the image entrypoint. Render: use the button above, then point it at your fork. `render.yaml` sets the command to `slack` only, because Render keeps the entrypoint `node dist/cli.js` and replaces the default arguments.
3. Paste `slack/manifest.socket.yml` at https://api.slack.com/apps. You also need an app-level token (`xapp-`, scope `connections:write`) in `SLACK_APP_TOKEN`.
4. For a culture card, add a disk for SQLite or set `CORPO_DATABASE_URL` to a Neon Postgres URL.

## Docker on your own server

1. Fork, clone, `cp .env.example .env`, and fill the tokens in that file.
2. `docker compose up --build`
3. Slack app from `slack/manifest.socket.yml`, same tokens as Railway.
4. Messages sit in `/data/corpo.sqlite` unless you set `CORPO_DATABASE_URL`.

## FAQ

**Can I just use a Slack connector in my AI tool?** No. A connector lets your assistant read Slack for you. The detector needs its own Slack app installed in the workspace so it can see channel messages and react. Setup is pasting one prefilled manifest.

**What does this cost?** The software is free. You pay your model provider, if you use one. A small model or a local one can be free. Vercel, Railway, and Render each have a free or cheap tier. Docker on a computer you already have costs nothing extra.

**What is stored, and where?** On your host, only if you set a database. Full mode keeps message text. Scores mode keeps the score, the tactics, and short spans (80 characters total), not the message and not the rewrite. None keeps nothing. The public board, only if you click Publish, keeps the totals, the period, the sample size, your company name, site, logo, hiring link, and the card image. It does not keep message text or people's names. Cards need a database. A free Postgres project is at https://neon.tech. Docker can use the SQLite file instead.

**Who sees the reports?** People in the Slack channel or Telegram chat where the bot is allowed to post. The public board shows only what you published.

**How do I remove it?** Uninstall the Slack app, delete the Telegram bot in BotFather, and delete the host project or stop Docker. `corpo card --unpublish` takes your row off the public board. Delete your database if you stored messages.
