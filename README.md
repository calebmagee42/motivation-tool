# Organization motivation tool

A to-do app with an orange-haze, monumental look inspired by *Blade Runner 2049*. Save it to your phone's home screen or install it on your computer; the layout adapts to the screen. (The name is a placeholder.)

- Check off a task to earn +10 XP. 100 XP is one level.
- Finish at least one task a day to keep your streak going.
- A chart shows the XP you earned over the last 7 days.
- Make a group, share its 6-character code, and work through a shared list together. Whoever checks a group task off gets the XP, and a leaderboard ranks everyone.

Your own tasks are saved on your device and work offline. Sign in to sync them between devices and to play with a group.

## Files
- `index.html`, `style.css`, `app.js`: the app
- `sync.js`: sign-in, syncing and groups through Supabase
- `supabase.js`: the Supabase library
- `supabase-setup.sql`: the tables and rules to run once in Supabase
- `sw.js`, `manifest.json`, `icon-*.png`: let it work offline and install to the home screen

## Setup
1. In the app's Supabase project, open SQL Editor, paste `supabase-setup.sql` and run it.
2. In Supabase, go to Authentication > URL Configuration and add this site's address to Redirect URLs, so sign-in links come back here.
3. On GitHub: Settings > Pages > Deploy from a branch > `main` / root.
