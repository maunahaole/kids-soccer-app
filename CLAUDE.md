# Team App: notes for Claude Code

A free app for a kids' soccer team: schedule, attendance, snacks, playing time, practices and a drill bank. [README.md](README.md) explains what it does, how to run it, how it is hosted and every setting. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the design. This file holds what they don't: how the owner wants work done, the decisions behind the app, and what is still open.

## Rules

- **This repository is public.** Never commit real names, emails, team codes, places, dates, sheet links, rosters or schedules, in tests and commit messages too. Everything here is about a made-up team, the Sea Turtles.
- **`ayso_resources/` stays on the owner's computer.** It holds AYSO's manuals, which are AYSO's, and real rosters and field schedules. Git ignores it. Never commit it, and never copy names, places or the manual's sentences from it into the repository. [NOTICE](NOTICE) says how the practice library relates to the manual; keep it true when the library changes.
- **Keys and the database address** live only in Vercel and in `backend/.env`, which git ignores. Never print, paste or commit them. `backend/.env.example` is the blank template.
- **Commit as the owner**, with the owner's git identity and GitHub noreply address. The owner prefers commit messages and pull requests without co-author, session or "Generated with" lines, so leave them out. That is about a tidy history, not about hiding anything: the README's "How this was built" says the app was built with Claude Code, and must keep saying so.
- **Every push to `main` goes live** at https://kids-soccer-app.vercel.app and changes its database. Work on a branch, run all the checks below, and merge when CI is green. Vercel doesn't wait for CI. Vercel shows on the commit whether the deploy worked.
- **It must cost nothing to run.** Ask before adding a service, or anything past a free plan.
- **Say what was tried.** Don't write in the README that something works on the live site, a phone or with a real key unless someone tried it. Untried things go under "Still open" here and "What has and hasn't been tried" there.
- Setup steps for the owner: one at a time.

## Check your work

```sh
cd backend && source .venv/bin/activate
python manage.py test --parallel 4
python manage.py makemigrations --check --dry-run

cd frontend
npm run lint && npm test && npm run build
```

CI (`.github/workflows/ci.yml`) runs the same checks on every push and pull request, with the backend on PostgreSQL, plus `manage.py check --deploy` with production settings. If a setting starts to need a new variable when `DEBUG=0`, add it to that step.

There are no browser tests in the repository. After changing a screen, run the app as the README says and try it as `coach@example.com` and as `parent@example.com`, at phone width (390 px) and on a computer. A parent must never see coach-only buttons or details. With `DEMO=1` in `backend/.env`, **Try the demo** on the sign-in page is a quick way to get a fresh sample team.

Open it at `http://localhost:5173`. At `127.0.0.1` sign-in fails, because that address isn't trusted.

Other commands:

- `python manage.py seed_demo`: the sample team with a fixed password. `DEBUG=1` only.
- `python manage.py purge_demo [--hours N]`: delete old demo accounts and the teams they made. Starting a demo does this too, and so does opening the app, at most once an hour.
- `python manage.py load_library`: read `backend/library/content/library.json` into the database. It also removes what was taken out of the file. It refuses, before changing anything, a weekly plan that doesn't have exactly 4 activities, because the screens show free play, the 4 activities, then the match.
- Python packages: edit `backend/requirements.in`, then run the `uv pip compile` command at the top of it. Never edit `requirements.txt` by hand.

If a model changes, commit its migration. Vercel runs `migrate`, `createcachetable` and `load_library` on every production deploy (`vercel.json`). The cache tables matter: with `DEBUG=0`, `cache` holds sign-in and request counts and `cache_plans` holds each team's playing time plan. They are apart so that plans can never push the counts out. `createcachetable` makes both.

The app uses PostgreSQL everywhere, 15 or newer. `backend/.env` needs `DATABASE_URL` for local work too (`createdb team_app`, then the line in `.env.example`); without it Django won't start. The tests make and remove their own database, `test_team_app`.

## Decisions

- **A home screen web app**, not an App Store one, because the App Store costs $99 a year. Apple sign-in is built but off for the same reason.
- **Vercel and Neon**, on their free plans. Render is a fallback and has never been deployed. `DATABASE_URL` must be Neon's pooled address (`-pooler` in its host): each warm copy of the app keeps its connection for a minute (`conn_max_age=60`), and many copies at once would use up Neon's direct connections. On Vercel, `teams/apps.py` logs a warning at start when the host has no `-pooler`. It never logs the address.
- **Practices** always have the same shape: period 0 before practice (free play), periods 1 to 6 of 10 minutes, 7 a 2 minute cool-down and chat, 8 cleanup. The screen groups them 0, then 1 to 6, then 7 and 8. An event or plan stores seven drill keys, for periods 0 to 6, and `''` is empty.
- **The season strip** (`parts/DayPicker.jsx`) is on every team page, under the header: every practice and game in date order, in one row that slides. A practice is a white circle with its skill, a game a dark square labelled with its number in the season (Game 1, Game 2). Tapping a practice opens it in Practices; tapping a game opens it in Games, or in Playing time when that is the page showing. Choosing a page from the tabs goes back to the next day.
- **Three tabs in Practices:** Schedule, Plans and Drill bank. A coach can change a weekly plan for the team only, or make a custom one.
- **Words:** practice activities are always **drills**. "Game" means only a scheduled game against another team, and the scrimmage at the end of practice is the **match**. The strip numbers both through the season: Game 1, Practice 1: Dribbling.
- **Drills** teach a skill through play. Coaches and parents never play in them. Each says what players learn, which part of the foot to use, and what to call out. The field is 30 by 20 steps, with a net at each end and poles only at the corners. The nets are always Goal A (left in every picture) and Goal B (right), so a coach can call out the same names in any game. Small goals are tall cones. No heading and no slide tackles at this age.
- **Pictures:** free play is 2v2 and must look different from the 3v3 match. A coach's own drill stores four choices (move, cones, pinnies, say), and `frontend/src/drills/make.js` draws them, so a model can't make a broken picture. The engine writes HTML, so escape any text a person or model typed.
- **Playing time:** 4 on the field unless the coach changes it, and four quarters. A missed game isn't made up later. Nobody rests two quarters in a row when that can be avoided. A quarter the coach set by hand is kept until someone in it can't come or the team changes size.
- **Families** see first names only, answer only for their own children, and are never shown coach details. A family member's pick of players counts once a coach confirms it (`Membership.confirmed`), because anyone with the invite link can join and pick. Adding a player needs the coach again.
- **Each team has its own time zone**, taken from the coach's browser. `TIME_ZONE` is only the default.
- **Sign-up is closed online unless it can be checked**: by an emailed code (Brevo) or by Google. `ALLOW_UNVERIFIED_SIGNUP=1` has to be asked for.
- **The demo** gives every visitor a private sample team that is deleted after a day. A demo account never gets paid cards or email, can't be given a password or an address (`teams.accounts.guard`), and can't coach a real team. Only teams a demo account made (`Team.demo`) are deleted with it. A demo session runs out when its account does, and `demo.purge` clears every run-out session, anyone's, since nothing else does.
- **Removing a member replaces the invite and calendar links**, so they can't rejoin with the old one.
- **Limits on everything a person can make** (teams, players, events, drills, plans, requests a minute), so one account can't fill a free database.
- **One lock for lineups.** Anything that changes players, attendance, team size or saved quarters, or deletes a team or an event, calls `services.lock_team(team)` first, inside a transaction, before it reads what it will change or writes anything, and works from the team row it returns. Without it, families answering at the same moment each fit lineups to half the answers, some get an error, and a delete can deadlock with an answer. Use only this lock, not a second one on the event. To lock several teams, lock them in id order, as `demo.purge` does. A new path goes in the list in `teams/tests/test_lock.py`, which checks the lock comes before the first write. Left without it on purpose: Django admin, `sample_team` (a new team nobody else can see yet), and adding or changing an event, which touches no answers or lineups. Always the team row first, then anything else: `coaches()` (leaving, changing or removing a member) locks the team before the members, the same order as deleting a team, so two changes can never wait on each other. `PlayerSerializer.validate` takes it before it counts players or compares names, so the player views are atomic from the start.
- **The import checks once what is the same for every row** (`add_many`): that it is the coach's team, that there is room for all the rows, and the drill menu. It passes the team and the drill keys to each row's serializer, and `OwnTeamMixin.imported` skips those checks there. Each row is still checked on its own. A new check that asks the database for every row belongs behind `imported` too, or an import of 100 rows asks 100 times; a test caps the queries.
- **Every answer with the team page** goes through `views.page_response`, which sends `Cache-Control: private, no-store`, because the page has names and, for a coach, the invite code.
- **Each rule lives in one helper.** Use it rather than writing the rule again:
  - `backend/teams/services.py`: `lock_team`, `out_of` (who isn't coming), `lineup_fits` (what `save_quarter` saves and `fit_lineups` keeps), `rotate_links` (new invite and calendar links, for **Make a new link** and removing a member)
  - `backend/teams/rotation.py`: `lineup_size` (how many play a quarter, for the planner and the checks)
  - `backend/teams/serializers.py`: `room_for_players` and `room_for_events` (the limits, for a create, an import and a season), `row_problem` (how an import names the wrong row)
  - `backend/teams/views.py`: `page_response`, `member_of`
  - `backend/teams/models.py`: `is_demo`
  - `frontend/src/dates.js`: `shownDay` and `numberOf` (which day a page shows, whether it is next, Game N), `later`, `weekday`
  - `frontend/src/people.js`: `waitingForCoach`, `listOf` ("Ava, Ben and Cal")
  - `frontend/src/useSaved.js`: `isGone`. `frontend/src/api.js`: `signedOut` (only a 401, or a 403 that says the session ended, means signed out; a rule's 403 doesn't)
- **The library is read once**, in `pages/Team.jsx`, and passed to every tab as `library`, `libraryError` and `plans`. A tab must not read `/api/library/` itself. It changes only on a deploy, so it isn't read again on coming back to the app (`useSaved(path, onFresh, { onReturn: false })`). Only the public `/library` page reads it on its own.
- **Tabs load when opened** (`frontend/src/lazyPage.js`). Once a team page is up, `soon()` loads the other tabs' code when the browser is idle (Manage only for a coach), so the service worker has it for the field with no signal. A new tab goes in `LOAD` in `pages/Team.jsx`, which feeds both.
- **The service worker throws away old built files** when it saves a new page after a deploy: those that neither the new page nor the one it replaced names, following what each file names in turn. The replaced page's files stay, for a tab still running it. The cache name stays `app-v2`; changing it empties every phone's cache.

## Models

- **Ollama is the free default** and runs on the coach's own computer. The browser talks to it directly at `127.0.0.1:11434`, so files never reach the server, and `OLLAMA_ORIGINS` must allow the site. It doesn't work on phones or in Safari.
- The default is `gemma4:e2b`. Its answers are rough, so the coach always checks before anything is saved, and rows read from a picture are always marked. A bigger `gemma4` ran out of memory in testing.
- **Claude and OpenAI** (`backend/teams/drafts.py`) write drill cards only, and are off without a key. Online the keys work only for teams listed in `AI_TEAMS`, with 20 cards a day for the whole team, counted in the database. Demo accounts never get them. Keep those limits, keep the keys on the server, and never send players' names.
- The default Claude model is `claude-opus-5-5`. The default OpenAI model, `gpt-6.3-astra`, and `gemma4:e2b` have not been checked against the providers' current lists.

## Still open

For the owner to do:

- Vercel has `DEMO=1`, `SIGNUP=closed`, `TIME_ZONE` and `BREVO_API_KEY` (December 2026). The live site only shows them once this branch is on `main`. Then put the live address and screenshots in the README where it says OWNER.
- Brevo is half done, on hold: the account and a key limited to transactional email exist, but no sender is chosen and `FROM_EMAIL` isn't set. Finish "Email codes" in the README, try it with the owner's own address, and only then change `SIGNUP` to `open`. The owner hasn't decided between an address on a domain of their own and a new mailbox for the team; not a personal address. Until then nobody new can make an account and nobody can reset a forgotten password. The key has an expiry date, written in its Vercel note.
- `DATABASE_URL` and `SECRET_KEY` may still be ticked for Preview in Vercel. Untick it, so a branch's preview can't reach the real database.
- Check that `DATABASE_URL` in Vercel is Neon's pooled address, with `-pooler` in its host (README step 1). Nobody has looked. Once this branch is live, Vercel's logs show a warning at start if it isn't.
- Check the time zone of any team that already exists (**Manage > Team details**): existing teams were given the server's zone.
- Set `VITE_CONTACT` on Vercel if the Privacy page should say who to write to.
- Fill in "Author" in the README, or decide to leave it out.
- The owner may want the app on a subdomain of their own site. Add it to `ALLOWED_HOSTS`.

Never tried for real:

- Everything on the `cleanup-dry-scale` branch in a browser, on a real phone or on the live site: tabs that load when opened and the idle load of the others, the library read once, the service worker throwing away old files, the app opening offline after a deploy, the team lock with real families answering at once, the pooled address and its warning on Vercel, the confirms on Account, the new attendance wording. It was checked with tests, lint and a build. The lock also has a test where seven families answer at the same moment, on a local PostgreSQL. No test covers the service worker or `lazyPage.js`.
- Everything on the `pre-launch-fixes` branch in a browser: the demo button and note, closed sign-up, the Privacy page, the time zone choice, "Change players", "Confirm" and the two waiting notices on Games, the sign-in wording when only Google can make accounts, the notice after removing someone, the import example, the snack schedule on Games. It was checked with tests, lint, a build and `curl`.
- Google sign-in, Brevo email, a real iPhone or Android phone, Ollama from the live address, Claude or OpenAI with a real key.
- CI on GitHub. The test suite passes on PostgreSQL 17 locally.
- Render, and building the Docker image.

Known gaps in the code:

- `vercel.json` sends every unknown address to `index.html`, built files too. A missing file under `/assets/` should answer 404. Needs a Vercel preview deploy to check.
- A family member who adds a second player can't answer for the first one either until a coach confirms again: there is one flag for the whole pick, not one per child.
- Without Brevo nobody can change their email address (`teams.accounts.guard` refuses, because the new one couldn't be checked). The app has no screen for it anyway.
- Nothing runs on a timer, so on a site nobody opens, expired demo rows and run-out sessions stay stored until someone does.
- Stopping a paid draft ends the coach's wait, but the card may still be written, paid for and counted.
- A change to a team at every limit at once (30 players, 200 games, 11 on the field) takes about 2 seconds to replan.
- The daily card count and `seed_demo` use the server's date, not the team's.
- No notice is shown at the moment a hand-set lineup is dropped. The screens say when that happens.
- An import checks room for all its rows before it checks each row, so when there are both too many rows and a row with its own problem (a name already on the team), the 'too many' message is the one shown.
- When `sw.js` itself changes, its install step saves the new page without pruning. The next look for a fresh page then finds nothing new, so that deploy's old built files stay on the phone until the next deploy prunes them.

Don't invite families until the owner has tried the app.
