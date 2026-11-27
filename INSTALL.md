# Install Corpo Speak

Not technical? Start here.

You end up with the bot in your Slack, your Telegram, or both. You bring your own model key. Message text stays on your machine. We do not store it.

If you would rather hand the work to an AI, copy the prompt below into Cursor, Claude Code, Codex, Windsurf, ChatGPT, or a similar tool.

## Copy this into your AI

```
Set up Corpo Speak Detector for someone who is not an engineer. Use plain language. Ask before anything that cannot be undone. Never ask them to paste a token, key, or password into this chat. They type secrets on the host's settings page.

The public repo is https://github.com/pareen/corpo-speak
The fork page is https://github.com/pareen/corpo-speak/fork

Do these steps in order.

1. Fork the repo into their GitHub account. If the gh command is already logged in, run: gh repo fork pareen/corpo-speak --clone
If gh is not logged in, open https://github.com/pareen/corpo-speak/fork and tell them which button to click. Then clone their fork onto this machine. Do not clone into a folder you cannot write.

2. Ask whether they want Slack, Telegram, or both. Wait for the answer. Set up only the channels they chose.

3. Slack, only if they chose it. Open https://api.slack.com/apps. Click Create New App, then From an app manifest. They pick their workspace. For Vercel or any HTTPS host, paste slack/manifest.webhook.yml and replace every YOUR-HOST with their deployment origin (no trailing slash) before they click Next. For a long-running bot on their own machine, paste slack/manifest.socket.yml instead. Click Create. Open Basic Information and have them copy the Signing Secret into the host's environment settings, not into this chat. Open OAuth and Permissions, install the app to the workspace, and have them copy the Bot User OAuth Token the same way. Invite the bot to the channel they care about. Reactions are on in every channel the bot joins unless an admin runs /corpo disable, or they set SLACK_REACTION_CHANNELS to a list of channel ids.

4. Telegram, only if they chose it. Open Telegram and message @BotFather. Send /newbot. They pick a display name and a username that ends in "bot". BotFather replies with a token. They put that token in the host's environment settings, not in this chat. If the bot will sit in a group, they send /setprivacy to BotFather, choose the bot, and turn privacy off. Then they remove the bot from the group and add it again, or it will not see ordinary messages.

5. Get an OpenAI-compatible model key. OpenAI works. Cheaper or free options work too: Groq, Gemini's OpenAI-compatible endpoint, or a local server such as Ollama at http://127.0.0.1:11434/v1. They type the key on the host's settings screen. Do not ask them to paste it here. A local model can leave CORPO_LLM_API_KEY blank and set CORPO_LLM_BASE_URL to that server.

6. Deploy. For webhooks with no server to babysit, open this link. It creates a Vercel project on their account:
https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,CORPO_LLM_MODEL,CORPO_LLM_PREFILTER,CORPO_THRESHOLD,CORPO_STORAGE,CORPO_RETENTION,CORPO_RETENTION_DAYS,CORPO_DATABASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_ORG_SECTOR,CORPO_ORG_LOGO,CORPO_HIRING,CORPO_CAREERS_URL,CORPO_PUBLIC_URL,CORPO_BOARD_URL,BLOB_READ_WRITE_TOKEN
After they fork, change repository-url to their fork if they want Vercel to track their copy. Framework: Other. Leave the build command empty. They fill env vars on the Vercel form. A culture card requires CORPO_DATABASE_URL. Create a free Postgres project at https://neon.tech, copy the connection string, and set that variable. Without it the bot still scores and reacts, and /corpo card explains what to add. Leave BLOB_READ_WRITE_TOKEN blank unless this deployment hosts its own board.
If they want a machine they control, use Docker from the fork: docker compose up --build. They create a .env file on that machine. They do not paste it into this chat.

7. Set the env vars for the channels they chose, plus CORPO_ORG_NAME and CORPO_ORG_WEBSITE (the name and site on the culture card). CORPO_BOARD_URL can stay https://corpo-speak-blond.vercel.app if they want the public board. Set CORPO_HIRING=true and CORPO_CAREERS_URL only if they are hiring.

8. Point the webhooks at their host, after it is up. Slack Event Subscriptions: https://THEIR-HOST/api/slack/events. Slack slash command: https://THEIR-HOST/api/slack/command. Telegram: they run the setWebhook command from SELF_HOSTING.md in their own terminal, with their token, not in this chat. Set TELEGRAM_WEBHOOK_SECRET first and use that same value in the command.

9. Verify with two messages. Direct: "The export failed at 14:10. I own the fix. It ships Friday." Evasive: "We're exploring options and will share more when appropriate." In Slack the command is /corpo check, then the sentence. In Telegram it is /check, then the sentence. The first should score as direct. The second should score as evasive.

10. Culture card. It needs at least 40 scored messages across 7 days. Then, in Slack, /corpo card 30d. In Telegram, /card 30d. Or on the host: npx tsx src/cli.ts card 30d. Click Publish to board, or add --publish. Tell them what leaves the building: the totals, the period, the sample size, the company name, the site, the logo, the hiring link, and the card image. Message text stays on their machine.

If a step fails, stop and say what you see. Do not invent tokens. Do not print a secret back.
```

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/pareen/corpo-speak&project-name=corpo-speak&env=CORPO_LLM_API_KEY,CORPO_LLM_BASE_URL,CORPO_LLM_MODEL,CORPO_LLM_PREFILTER,CORPO_THRESHOLD,CORPO_STORAGE,CORPO_RETENTION,CORPO_RETENTION_DAYS,CORPO_DATABASE_URL,SLACK_BOT_TOKEN,SLACK_SIGNING_SECRET,SLACK_REACTION,SLACK_REACTION_CHANNELS,TELEGRAM_BOT_TOKEN,TELEGRAM_WEBHOOK_SECRET,TELEGRAM_REACTION,TELEGRAM_REACTION_CHATS,CORPO_ORG_NAME,CORPO_ORG_WEBSITE,CORPO_ORG_SECTOR,CORPO_ORG_LOGO,CORPO_HIRING,CORPO_CAREERS_URL,CORPO_PUBLIC_URL,CORPO_BOARD_URL,BLOB_READ_WRITE_TOKEN)

## Do it yourself

1. Open https://github.com/pareen/corpo-speak/fork and click Fork. You now have your own copy.
2. Decide: Slack, Telegram, or both.
3. Slack: go to https://api.slack.com/apps, Create New App, From an app manifest. For Vercel, paste `slack/manifest.webhook.yml` and replace every `YOUR-HOST` with your site origin. For a machine you keep running, paste `slack/manifest.socket.yml`. Create it, install it. Put the bot token and the signing secret in the host's settings, not in a chat.
4. Telegram: message @BotFather, send /newbot, follow the prompts. Put the token in the host's settings. In a group, turn privacy mode off with /setprivacy, then remove and re-add the bot.
5. Get a model key from OpenAI, or a cheaper one from Groq or Gemini, or run Ollama on your own machine. Type the key into the host's settings.
6. Click the Deploy with Vercel button above, or run `docker compose up --build` from your fork.
7. Fill the env vars the form asks for. Company name and website are for the culture card. For a card, set CORPO_DATABASE_URL from a free Neon project (https://neon.tech). Leave it blank only if you do not want messages saved. Leave BLOB_READ_WRITE_TOKEN blank unless you host the board.
8. If you used slack/manifest.webhook.yml, YOUR-HOST in that file is already the event URL and the slash command URL. Replace it before you create the app. For Telegram, run the setWebhook command in SELF_HOSTING.md on your own machine.
9. Send two tests. `/corpo check The export failed at 14:10. I own the fix. It ships Friday.` should look direct. `/corpo check We're exploring options and will share more when appropriate.` should look evasive.
10. After 40 messages and 7 days, run `/corpo card 30d` and click Publish to board.

## FAQ

**What does this cost?** The software is free. You pay your model provider, if you use one. A small model or a local one can be free. Vercel's hobby plan is enough for the webhook site. Docker on a computer you already have costs nothing extra.

**What is stored, and where?** On your host, only if you set a database. Full mode keeps message text. Scores mode keeps the score, the tactics, and short spans (80 characters total), not the message and not the rewrite. None keeps nothing. The public board, only if you click Publish, keeps the totals, the period, the sample size, your company name, site, logo, hiring link, and the card image. It does not keep message text or people's names. Cards need `CORPO_DATABASE_URL`. A free Postgres project is at https://neon.tech.

**Who sees the reports?** People in the Slack channel or Telegram chat where the bot is allowed to post. The public board shows only what you published.

**How do I remove it?** Uninstall the Slack app, delete the Telegram bot in BotFather, and delete the Vercel project or stop Docker. `corpo card --unpublish` takes your row off the public board. Delete your database file if you stored messages.
