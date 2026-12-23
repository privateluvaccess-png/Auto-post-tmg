# Telegram Multi-Channel Image Bot

Telegram stores images, Supabase stores file IDs/progress, Render runs the scheduler 24/7.

## Status
All application code is complete (v1.0.0). See CHANGELOG.md. Next: database + Render deployment.

## Structure
`src/modules/*` each feature (every folder has a README), `src/repositories` all database queries,
`src/bot` Telegram handlers (`callbacks/youtube.js`, `callbacks/website*.js` = the two automations), `src/modules/youtube` and `src/modules/website` = automations, one folder each, `src/workers` background timers, `database/` SQL migrations, `docs/` guides.

## Database
Fresh install: run `database/schema.sql` once. Existing 001 install: run only `database/migrations/002_features.sql`.

## Local setup
1. **Supabase**: create a free project at supabase.com. Open *SQL Editor > New query*, paste all of `database/schema.sql`, tap *Run*.
2. Copy *Project Settings > API*: the Project URL and the `service_role` key.
3. **Bot**: in Telegram open @BotFather, send `/newbot`, copy the token.
4. Get your numeric ID from @userinfobot.
5. Copy `.env.example` to `.env`, fill in values (never commit `.env`).
6. Run: `npm install && npm start`. Send `/start` to your bot. Tests: `npm test`.

## Honest limitations
- Render's free tier sleeps; 24/7 scheduling needs a paid Background Worker (about $7/month).
- File IDs only work with the same bot token that received the images. Changing bots means re-uploading.
- Telegram allows about 20 posts per minute per channel; the bot respects 429 retry-after.
- Telegram's 24-hour auto-delete is configured in each channel's settings, not by the bot.
