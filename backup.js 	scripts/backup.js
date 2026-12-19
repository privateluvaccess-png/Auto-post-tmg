# Database backup
Only file IDs and settings are stored (the images themselves live in Telegram).
1. **Supabase dashboard > Database > Backups**: daily backups exist on paid plans. On the free plan use option 2.
2. **Export script:** on a computer with Node: `npm install`, create `.env`, run `npm run backup`. JSON files appear in `backups/<date>/`. Keep them somewhere safe (never on GitHub).
3. **Restore:** run `database/schema.sql` on a fresh project, then import the JSON (Supabase > Table Editor > Insert > Import) table by table in this order: admins, images, collections, collection_images, channels, channel_collections, channel_settings, posting_schedules.
4. **Important:** file IDs only work with the SAME bot token. If you ever change bot, you must re-upload images.
