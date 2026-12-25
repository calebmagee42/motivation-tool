# Viator

A habit former that lives in a 3D sky. Install it on your phone's home screen or your computer; it fits any screen. (Viator is Latin for "traveler". It began as "organization motivation tool", so the repo and the database tables keep their old names.)

- The **sun** (Carpe) holds today, the week and the month. The **moon** (Crea) is where habits, goals and subcategories are made. The **star** (Cresce) shows progress and journeys.
- Habits belong to Mind, Body or Spirit (Mens, Corpus, Spiritus), or to your own subcategories under them. XP raises that category's monument out of the sand and brings its third of the desert back to life.
- Each goal is an expedition: a robed figure walks the road to a building, which joins the city on the horizon when the goal is reached. The building is a surprise unless Settings says you choose. Each habit is a star.
- On a phone the land is wider than the screen. Swipe sideways on the sky to move along it.
- The Long Walk is the chronicle of everything you've done, on the road to Aurora Nova. When all three monuments stand free, the land can begin again: new sand, the old city in ruins, and one permanent gift. The gifts come in order: a moon, a robe, a moon, a robe, then the aurora on the fifth. Level, habits, streaks, goals and history are never reset.
- Streaks of 7, 30, 50, 100, 200 and 365 (then every year) are milestones. Each gives the habit's star a companion for good.
- One reminder a day lists what's still left. It needs the setup below.
- Miss two days in a row and haze rolls in. Check-ins clear it, and the XP you earn meanwhile lands when it lifts.
- Only today and yesterday can be changed.
- Settings (top right): Latin or English titles, motion, and your account.

## Files
- `index.html`, `style.css`, `app.js`: the app
- `robe.js`: the traveler and the robes, used by `world.js` and `trail.js`
- `world.js`: the 3D sky and land (WebGL), the constellations and the sparks
- `trail.js`: the Journeys scenes (WebGL), drawn with the same buildings as `world.js`
- `sky-phone.jpg`, `sky-desk.jpg`: still pictures shown while the sky loads, or if 3D is unavailable
- `sync.js`: sign-in and syncing through Supabase
- `supabase.js`: the Supabase library
- `supabase-setup.sql`: the tables and rules to run once in Supabase (it also sets up group tables, which this version doesn't use)
- `sw.js`, `manifest.json`, `icon-*.png`: let it work offline and install to the home screen

## Setup
1. In the app's Supabase project, open SQL Editor, paste `supabase-setup.sql` and run it.
2. In Supabase, go to Authentication > URL Configuration and add this site's address to Redirect URLs, so sign-in links come back here.
3. On GitHub: Settings > Pages > Deploy from a branch > `main` / root.

### Daily reminders
1. In Supabase, open SQL Editor, paste `supabase-reminders.sql` and run it.
2. Go to Edge Functions > Deploy a new function > Via Editor. Name it `nudge`, replace the code with `supabase/functions/nudge/index.ts` and deploy.
3. In that function's settings, turn off "Verify JWT". The function does its own checks.
4. In the app: Settings > Daily Reminder > Turn On, then Send a Test. On an iPhone, add the app to the Home Screen first.

## Groups (parked)
Groups (shared lists, join codes, a pillar leaderboard) were removed while the app is just for one person. The full working version is saved on the `archive/with-groups` branch, and its tables are still in Supabase. See `claude/parked-groups.md` in the Organization Tool project for how to bring it back.


## Earlier design
The version before the 3D sky is on the `archive/before-sky` branch.
