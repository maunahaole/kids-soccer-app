# Team App: notes for Claude Code

A free app for a kids' soccer team: schedule, attendance, snacks, playing time, practices and a drill bank. [README.md](README.md) explains what it does, how to run it, how it is hosted and where the code is. This file holds what the README doesn't: how the owner wants work done, the decisions behind the app, and what is still open.

## Rules

- **This repository is public.** Never commit real names, emails, team codes, places, dates, sheet links, rosters or schedules, in tests and commit messages too. Everything here is about a made-up team, the Sea Turtles.
- **Keys and the database address** live only in Vercel and in `backend/.env`, which git ignores. Never print, paste or commit them. `backend/.env.example` is the blank template.
- **The repository's owner is the only author.** Commit with the owner's own git identity, using a GitHub noreply address. No co-author, session or "Generated with" lines in commits or pull requests.
- **Every push to `main` goes live** at https://kids-soccer-app.vercel.app and changes its database. Run all the checks below first. Vercel shows on the commit whether the deploy worked.
- **It must cost nothing to run.** Ask before adding a service, or anything past a free plan.
- Setup steps for the owner: one at a time.

## Check your work

```sh
cd backend && source .venv/bin/activate
python manage.py test --parallel 4
python manage.py makemigrations --check --dry-run

cd frontend
npm run lint && npm run build
```

There are no browser tests in the repository. After changing a screen, run the app as the README says and try it as `coach@example.com` and as `parent@example.com`, at phone width (390 px) and on a computer. A parent must never see coach-only buttons or details.

Open it at `http://localhost:5173`. At `127.0.0.1` sign-in fails, because that address isn't trusted.

If a model changes, commit its migration. Vercel runs `migrate`, `createcachetable` and `load_library` on every production deploy (`vercel.json`).

## Decisions

- **A home screen web app**, not an App Store one, because the App Store costs $99 a year. Apple sign-in is built but off for the same reason.
- **Vercel and Neon**, on their free plans. Render is a fallback and has never been deployed.
- **Practices** always have the same shape: period 0 before practice (free play), periods 1 to 6 of 10 minutes, 7 a 2 minute cool-down and chat, 8 cleanup. The screen groups them 0, then 1 to 6, then 7 and 8. An event or plan stores seven drill keys, for periods 0 to 6, and `''` is empty.
- **Three tabs in Practices:** Schedule, Plans and Drill bank. A coach can change a weekly plan for the team only, or make a custom one.
- **Drills** teach a skill through a game. Coaches and parents never play in them. Each says what players learn, which part of the foot to use, and what to call out. The field is 30 by 20 steps, with a net at each end and poles only at the corners. Small goals are tall cones. No heading and no slide tackles at this age.
- **Pictures:** free play is 2v2 and must look different from the 3v3 match. A coach's own drill stores four choices (move, cones, pinnies, say), and `frontend/src/drills/make.js` draws them, so a model can't make a broken picture. The engine writes HTML, so escape any text a person or model typed.
- **Playing time:** 4 on the field and four quarters. A missed game isn't made up later.
- **Families** see first names only, answer only for their own children, and are never shown coach details.

## Models

- **Ollama is the free default** and runs on the coach's own computer. The browser talks to it directly at `127.0.0.1:11434`, so files never reach the server, and `OLLAMA_ORIGINS` must allow the site. It doesn't work on phones or in Safari.
- The default is `gemma4:e2b`. Its answers are rough, so the coach always checks before anything is saved. A bigger `gemma4` ran out of memory in testing.
- **Claude and OpenAI** (`backend/teams/drafts.py`) write drill cards only, and are off without a key. Anyone can make an account on the live app, so the keys work only for teams listed in `AI_TEAMS`, with 20 cards a day for each coach. Keep both limits, keep the keys on the server, and never send players' names.

## Still open

- Google sign-in needs its keys (README, "Google sign-in").
- Email codes need Brevo (README, "Email codes"). Until then nobody can reset a forgotten password.
- Never tried for real: Google sign-in, a real iPhone, Ollama from the live address, Claude or OpenAI with a real key.
- The owner may want the app on a subdomain of their own site. Add it to `ALLOWED_HOSTS`.
- Don't invite families until the owner has tried the app.
