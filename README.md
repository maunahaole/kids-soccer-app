# Team App

[![CI](https://github.com/maunahaole/kids-soccer-app/actions/workflows/ci.yml/badge.svg)](https://github.com/maunahaole/kids-soccer-app/actions/workflows/ci.yml)

A volunteer coach of a young kids' soccer team spends the season answering the same questions by text: when is the game, where, who has the snack, is my child playing enough. This is a free web app that answers them for one team, for the coach and the families.

<!-- OWNER: put the live address on the next line once DEMO=1 is set there, and delete this comment. -->
**Live site:** _address to be added by the owner_

<!-- OWNER: add three or four phone-width screenshots here (Games, Playing time, a practice, the drill maker), -->
<!-- and a short recording of "Add from a file" and the drill maker, which need Ollama and can't be tried on a phone. -->
**Screenshots:** _to be added by the owner_

## What it does

Families add it to their phone's home screen and see:

- **Games**: when to arrive, where to go, a snack schedule for the season where a family picks a date, and a button to say if your child is coming
- **Practices**: nine weekly plans that teach each skill through drills, with a moving picture of every one
- **Playing time**: who plays each quarter, shared out fairly over the whole season
- **Skills**: eight basics step by step, and named 3v3 shapes young players can remember

Coaches manage the roster and schedule, drag drills into each practice, keep favorite drills, change the weekly plans or make their own, swap players on game day, and invite families with one link.
They can also add a roster or schedule from a PDF, Excel or Word file, a photo or pasted text (see [Reading files](#reading-files)), and make new drills: describe an idea, let a language model write the card, then fix it and save it with its own moving picture.
Games and practices can also show up in Google Calendar or Apple Calendar.

The front end is [React](https://react.dev) with [Vite](https://vite.dev). The backend is [Django](https://www.djangoproject.com) with [Django REST framework](https://www.django-rest-framework.org), on [PostgreSQL](https://www.postgresql.org). It is hosted on [Vercel](https://vercel.com) with the database at [Neon](https://neon.com), and sends its emails through [Brevo](https://www.brevo.com), all on free plans. All the names in this repository are made up.

## Try it

- **On the live site**, when the owner has turned the demo on (`DEMO=1`): tap **Try the demo** on the sign-in page. You get a throwaway account and your own copy of a sample team, the Sea Turtles, a few weeks into its season. You are its coach. Nothing you change is seen by anyone else, and the account and team are deleted after a day. A demo account has no password and can't be given one or an email address, is never sent email and can't use the paid drill cards.
- **Reading files and writing drills** need [Ollama](https://ollama.com) on a computer, so they can't be tried from a phone. **Manage > Add from a file > See an example** shows the checking screen with made-up rows and no model.
- **On your own computer**: see the next section.

### What has and hasn't been tried

The automated tests and the steps under "Run it on your computer" pass. These things are built but, when this was written, had **not** been tried for real:

- the app installed on a real iPhone or Android phone
- Google sign-in, and Apple sign-in
- emailed codes through Brevo: a Brevo account and key exist, but no email has been sent
- Ollama talking to the live address (it was built and used at `localhost`)
- Claude or OpenAI with a real key
- **Try the demo** and the other changes on the `pre-launch-fixes` branch, on the live site or in a browser at all: they were checked with tests, lint, a build and `curl` only
- the changes on the `cleanup-dry-scale` branch, in a browser, on a phone or on the live site: tabs that load when opened, the app opening offline after a deploy, the service worker clearing out old files, families answering at the same moment taking turns, and the pooled database address. They were checked with tests, lint and a build only. A test has seven families answer at the same moment on a local database; nobody has tried it with real people. No test covers the service worker
- hosting on Render, or building the Docker image

[CLAUDE.md](CLAUDE.md) keeps this list current under "Still open".

## Run it on your computer

You need Python 3.12 or newer, Node 24 (24.15 or newer; 22.22.2 or newer also works) and PostgreSQL 15 or newer, running. CI uses Python 3.13, Node 24 and PostgreSQL.

Make an empty database first. The app uses PostgreSQL on a laptop too, the same as where it is hosted.

```sh
createdb team_app
```

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # DATABASE_URL in it points at team_app on port 5432; change it if yours differs
python manage.py migrate
python manage.py seed_demo       # makes a sample team
python manage.py runserver
```

In a second terminal:

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (not `127.0.0.1`, where sign-in fails) and sign in as `coach@example.com` or `parent@example.com`. The password is `demo-pass`.
Codes that would be emailed are printed in the Django terminal.

`seed_demo` only runs with `DEBUG=1`, because its password is public. To see the **Try the demo** button locally, set `DEMO=1` in `backend/.env` and restart Django.

`requirements.txt` is generated. To change a Python package, edit `backend/requirements.in` and run the command at the top of that file.

## Tests and CI

```sh
cd backend && source .venv/bin/activate
python manage.py test
python manage.py makemigrations --check --dry-run

cd frontend
npm run lint && npm test && npm run build
```

- **Backend tests** cover the API as a coach, as a family member and as someone from another team, the playing time planner over every roster size from 4 to 20, the calendar feed's times in different time zones, the sign-up, demo and rate limits, families answering at the same moment, how many database questions an import asks, and the inputs that used to cause errors.
- **Front end tests** cover dates and which day a page shows, the session and where sign-in sends you next, screens sharing one read, the saved copies used without a connection, the file import's checks and limits, and the drill pictures. They run in Node with jsdom.
- There are **no browser tests**. Screens are checked by hand.
- [.github/workflows/ci.yml](.github/workflows/ci.yml) runs all of the above on every push and pull request, with the backend on PostgreSQL 17, plus Django's `check --deploy` with production settings. Nothing in this repository makes Vercel wait for CI: a push to `main` is published either way, so work on a branch and wait for the green check before merging.

## Put it online for free

This uses [Vercel](https://vercel.com) for the app and [Neon](https://neon.com) for the database. In December 2026 both had free plans. Vercel's is for personal, non-commercial use.

1. **Database.** Make a project at Neon in the region **AWS US East 1 (N. Virginia)**, which is close to where Vercel runs the app. Open **Connect**, turn on **Connection pooling**, and copy the connection string. It starts with `postgresql://`, and its host has `-pooler` in it. Use that one. When many families open the app at once, Vercel runs many copies of it, and each keeps its own database connection for up to a minute. The pooled address shares a few real connections between them, so they don't run into Neon's limit. The app also turns off a database feature the pooled address doesn't support. On Vercel, if the host has no `-pooler` in it, the app logs a warning each time it starts. The warning never shows the address, which holds the password.
2. **App.** In Vercel, choose **Add New > Project** and import your copy of this repository. Leave the build settings and root directory as they are, because [vercel.json](vercel.json) has them. Before you deploy, add these environment variables, for **Production** only:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | required: the pooled connection string from Neon, with `-pooler` in its host |
   | `SECRET_KEY` | required: 50 or more random characters, for example from a password manager |
   | `TIME_ZONE` | recommended: your time zone by its tz database name, such as `America/Chicago`. Without it, a team made without a zone of its own gets UTC |

3. **Choose who can make an account**, or nobody can: see [Who can make an account](#who-can-make-an-account).
4. Deploy, open the address Vercel gives you, make an account and start your team.

Every push to `main` updates the app and its database tables: the build runs `migrate`, `createcachetable` and `load_library` for production deploys only. If you add your own domain, set `ALLOWED_HOSTS` to every address the app should answer to, separated by commas.

### Adding a setting in Vercel

Every setting in this README goes in the same place. In December 2026 the steps were:

1. Open the project in Vercel, then **Settings > Environment Variables > Add**.
2. Type the name exactly as written here, in capitals, and the value with no quotes around it.
3. Under **Environments**, tick **Production** only. A preview deploy is made for every branch you push, and anything ticked for **Preview** is handed to it. With `DATABASE_URL` ticked there, a branch's unfinished code would be working on your real database.
4. For a key or a password, turn on **Sensitive**, so Vercel never shows the value again.
5. Use the note field to say what the value is for and where it came from. You will not remember in six months.
6. Save, then **redeploy**: go to **Deployments**, open the menu on the newest one and choose **Redeploy**. A variable is read when the app is built and started, so a change does nothing until then. A push to `main` redeploys too.

### Opening in stages

You don't have to decide everything before the first deploy. This order lets you show the app before anyone can sign up:

1. Set `DEMO=1` and `SIGNUP=closed`. Visitors can tap **Try the demo**. Nobody can make an account yet, you included, so use the demo yourself until step 3.
2. Set up [email codes](#email-codes-free) or [Google sign-in](#google-sign-in-free), and try it with an address of your own.
3. Change `SIGNUP` to `open`, or delete it, and redeploy.

Keep `SIGNUP=closed` for as long as step 2 is half done. Sign-up opens as soon as `BREVO_API_KEY` is set and `SIGNUP` isn't `closed`, whether or not the sender address is ready.

### Who can make an account

Online (`DEBUG=0`), the sign-up form is **closed until you choose one of these**:

| You set | What happens |
| --- | --- |
| `BREVO_API_KEY` and `FROM_EMAIL` | People sign up with a password, and the app checks each address with an emailed code. They can reset a forgotten password. See [Email codes](#email-codes-free) |
| Google sign-in keys | People sign up with Google, which has already checked their address. See [Google sign-in](#google-sign-in-free) |
| `ALLOW_UNVERIFIED_SIGNUP=1` | People sign up with a password and no check. Anyone can then register an address that isn't theirs, and nobody can reset a password. Only for a site you alone use |
| `SIGNUP=closed` | Nobody new can sign up, by password or Google. People who have an account can still sign in |

`SIGNUP` is `open` unless you set it. Any value other than `open` or `closed` stops the app from starting.

### The demo

Set `DEMO=1` to show **Try the demo** on the sign-in page. It works when sign-up is closed too.

- Each visit makes two accounts, the visitor and a made-up parent, and one sample team. After `DEMO_HOURS` (24) the demo session runs out, and the visitor is signed out. The accounts and team are deleted the next time someone starts a demo, or opens the app (the app looks at most once an hour). That also clears every session that has run out, anyone's. Nothing runs on a timer, so on a site nobody visits they stay stored, unused, until someone does. To clear them on a schedule as well, run `python manage.py purge_demo`.
- Only a team a demo account made is ever deleted this way. A demo account can join a real team with its invite link, but can't be made its coach.
- One address can start 10 demos an hour, and the site holds at most `MAX_DEMO_ACCOUNTS` (400) demo accounts at a time.
- A demo account can't use Claude or OpenAI, and the app never sends email for one.

### Every setting

All of these are environment variables for the backend, set in Vercel or in `backend/.env`. [backend/.env.example](backend/.env.example) lists them with the same notes. Only the first two are required online.

| Name | Needed? | What it does |
| --- | --- | --- |
| `DATABASE_URL` | **required** everywhere, on your computer too | The PostgreSQL address (15 or newer). Without it the app refuses to start. Locally it is the `team_app` database from "Run it on your computer"; online it is the address your host gives you, because a host's own disk is wiped. On Neon, use the pooled address, with `-pooler` in its host (see step 1 above); on Vercel the app logs a warning at start if it isn't. |
| `SECRET_KEY` | **required** whenever `DEBUG=0` | Signs sessions |
| `DEBUG` | local only | `1` on your own computer. Leave it unset online |
| `ALLOWED_HOSTS` | only for your own domain | Vercel's and Render's own addresses are added by themselves |
| `TIME_ZONE` | recommended | The zone for a team made without one. Each team has its own: it is taken from the coach's browser when the team is started and can be changed in **Manage > Team details** |
| `SIGNUP`, `ALLOW_UNVERIFIED_SIGNUP` | optional | See [Who can make an account](#who-can-make-an-account) |
| `BREVO_API_KEY`, `FROM_EMAIL` | optional | Email codes |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | Google sign-in |
| `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | optional | Apple sign-in |
| `DEMO`, `DEMO_HOURS`, `MAX_DEMO_ACCOUNTS` | optional | See [The demo](#the-demo) |
| `CLIENT_IP_HEADER` | **needed on any host except Vercel** | The header your host puts the visitor's address in (`CF-Connecting-IP` on Render, which [render.yaml](render.yaml) sets). Without it every visitor looks like one address, and one person's wrong passwords slow sign-in down for everyone; the app logs a warning at start. Only set it behind a proxy that always writes the header itself, because the app can't tell a made-up one from a real one |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `AI_TEAMS`, `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `DRAFTS_PER_TEAM_PER_DAY` | optional | See [Drill cards from Claude or OpenAI](#drill-cards-from-claude-or-openai-not-free) |
| `MAX_TEAMS_PER_COACH` (10), `MAX_PLAYERS_PER_TEAM` (30), `MAX_EVENTS_PER_TEAM` (200), `MAX_DRILLS_PER_TEAM` (50), `MAX_PLANS_PER_TEAM` (30), `MAX_CHILDREN_PER_FAMILY` (4) | optional | How much one team or person can hold, so a free database stays usable. The number in brackets is the default |

The front end has one setting, read when it is built: `VITE_CONTACT` ([frontend/.env.example](frontend/.env.example)), an email address or link shown on the Privacy page. Without it the page names nobody. On Vercel, set it with the other variables and redeploy. For the Docker image it is a build argument (`docker build --build-arg VITE_CONTACT=...`); [render.yaml](render.yaml) lists it so Render hands it to the build.

The app also limits how fast one person can send requests: 120 a minute, 30 a minute for making things, 6 a minute for adding from a file. Those are in `backend/config/settings.py`, not in a variable.

### Render instead (never tried)

[render.yaml](render.yaml) and the [Dockerfile](Dockerfile) are there as a starting point, but **this path has never been deployed and the image has never been built**. Choose **New > Blueprint** and pick your repository. Render asks for `DATABASE_URL`: it is required, so paste a Neon address as in step 1 above. Decide who can make an account, as above. A free app there sleeps after 15 minutes without visitors, and the next open takes about a minute.

### Drill cards from Claude or OpenAI (not free)

Coaches can describe a drill and have a model write its card. That is free with [Ollama](https://ollama.com), which runs on the coach's own computer and needs no key. Claude and OpenAI are extra choices that appear once you add a key. You pay them for every card.

| Name | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | a key from [platform.claude.com](https://platform.claude.com), for Claude |
| `OPENAI_API_KEY` | a key from [platform.openai.com](https://platform.openai.com), for OpenAI |
| `AI_TEAMS` | the numbers of the teams that may use the keys, such as `3` or `3,8`. A team's number is in its address: `/team/3/practices` |
| `ANTHROPIC_MODEL`, `OPENAI_MODEL` | optional, to use another model than the app picks (`claude-opus-5-5` and `gpt-6.3-astra`) |
| `DRAFTS_PER_TEAM_PER_DAY` | optional, 20 unless you change it |

Put them in Vercel for **Production**, or in `backend/.env` on your own computer. Never put a key in a file you commit.

Online the keys work for no team until you list it in `AI_TEAMS`. Only that team's coaches can use them, up to 20 cards a day for the whole team, however many coaches it has. A card a coach stops with the **Stop** button may still be written, paid for and counted, because the server can't call the request back. Set a spending limit with Claude or OpenAI too. The app sends them the coach's description and the number of players, and no names.

Neither has been tried with a real key. The default OpenAI model's name could not be checked without one, so set `OPENAI_MODEL` if it is refused. The Claude call may need an account that allows 30-day data retention.

### Google sign-in (free)

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), make a project and an OAuth client of type **Web application**.
2. Add this redirect address, with your own app's name: `https://YOUR-APP.vercel.app/accounts/google/login/callback/`
   For your own computer, add `http://localhost:5173/accounts/google/login/callback/` too.
3. Put the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, in Vercel or in `backend/.env`.
4. Publish the consent screen, or only test users can sign in.

It hasn't been tried with a real Google account.

### Email codes (free)

The app sends two kinds of email: a code to check a new address, and a code to reset a forgotten password. It sends them through [Brevo](https://www.brevo.com)'s web API, because free hosts often block the ports ordinary mail uses. Brevo's free plan was enough in December 2026. It needs two settings, and both must be there:

| Name | Value |
| --- | --- |
| `BREVO_API_KEY` | a key from Brevo, made in step 2 |
| `FROM_EMAIL` | the sender address you verified in step 3 |

1. **Make a Brevo account.** Brevo asks for a phone number before it will send anything; finish that, or the key works and nothing arrives.
2. **Make a key.** In Brevo, **Settings** (bottom left) **> SMTP & API > API keys > Generate a new API key**. Give it the least it needs: **Transactional email: All**, and **None** for everything else, so a leaked key can't read or change contacts or campaigns. Leave IP blocking off, because Vercel's addresses change. Brevo shows the key once. Paste it straight into Vercel as `BREVO_API_KEY` with **Sensitive** on, and nowhere else: not in a file, a chat or a note. If you gave the key an expiry date, write that date in the Vercel note, because sign-up and password resets stop that day.
3. **Choose and verify a sender.** In Brevo, **Settings > Senders, domains, IPs > Senders > Add a sender**. Brevo emails that address a link to prove it is yours. Then set `FROM_EMAIL` to it.
4. **Try it** with an address of your own before opening sign-up to anyone: sign up, enter the code, then use **Forgot password**.

About the sender address:

- Brevo sends in its name; it never signs in to that mailbox, and the codes don't appear in its sent mail. Replies do go to it.
- **It is public.** Once sign-up is open, anyone who starts to sign up is sent an email from it, so don't use a personal address.
- **A Gmail address works badly.** Gmail doesn't let other services send as `@gmail.com`, so Brevo swaps in an address of its own and keeps your name on it, and the codes may land in spam. An address on a domain you own, with the DNS records Brevo asks for, avoids that.
- Without `FROM_EMAIL` the app sends from a placeholder, `soccer@localhost`, which Brevo is expected to refuse. Set both, or neither.

Until both are set, nobody can reset a forgotten password, and nobody can change their address.

**What has been tried:** making the account, making a key limited as in step 2, and storing it in Vercel. No sender has been verified and the app has never sent an email through Brevo, so steps 3 and 4 are untried.

### Apple sign-in (not free)

It's built in but switched off, because Apple only offers it to members of its paid developer program. To turn it on, set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`. It hasn't been tried with a real Apple account.

## Put it on a phone

- **iPhone:** open the app in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open it in Chrome and tap **Add it** when the app offers, or use Chrome's menu.

These are the steps the app is built for. They haven't been tried on a real phone yet.

## Children's privacy

This is a personal project, not a company's product, and nobody has reviewed it against children's privacy law. It is built to hold as little as it can:

- **First names only.** No last names, birthdays, photos or addresses of children. The app can't check what a coach types, so use first names.
- **A team can be seen only by people who joined it.** The invite link lets anyone who has it join, so send it only to your families. **Manage > Make a new link** turns off an old one.
- **Removing someone replaces the links.** When a coach removes a member, the team gets a new invite link and a new calendar link, so the person can't walk back in. Families need the new invite link, and must add the calendar again.
- **Families answer only for children a coach has confirmed are theirs.** A family member picks up to 4 players, and can't answer for any of them until a coach presses **Confirm** in **Manage > Who's in the app**, or picks for them with **Change players**. Anyone with the invite link can join, so without that step a stranger could answer for the whole team. Adding a player later needs a coach again. Taking one off doesn't.
- **Families never see** other adults' email addresses, or the opponent's name.
- **The calendar link** has the schedule and places on it, but no names. Anyone who has the link can read it.
- **Deleting.** A person can delete their account, and a coach can delete a player, a member or the whole team. The **Privacy** page in the app (`/privacy`) says what is stored, who sees it and how to remove it.
- **Search engines** are asked not to list any page except sign-in, the public drill library and the privacy page.
- **Other companies.** Files read with Ollama stay on the coach's computer. Claude or OpenAI, if turned on, get a drill idea and a number of players. The host and the database company hold the data, as with any hosted app.
- Never commit `backend/.env`, a database file, or a real roster. `.env` and the local `ayso_resources/` folder are in `.gitignore`.

## Reading files

**Manage > Add from a file** reads a coach's own files with [Ollama](https://ollama.com), a free program that runs a language model on the coach's computer. The file is never uploaded: the browser opens it, asks the model, and shows what it found. The app saves only the first names and days the coach approves.

- It needs a computer with Chrome, Edge or Firefox. The page walks a coach through installing Ollama, letting the site use it (`OLLAMA_ORIGINS`), and downloading the model (about 5 GB).
- The model is small and makes mistakes, so nothing is saved until the coach has checked it. Rows that came from a photo or a scanned page are always marked "Read from a picture. Please check."
- One go reads up to 10 files of up to 20 MB each, PDFs of up to 50 pages, and asks the model at most 24 questions. Past that it says so and reads nothing.
- **See an example** fills the checking screen with made-up rows, without Ollama.
- To use another model by default, change `MODEL` in `frontend/src/import/ollama.js`. The default, `gemma4:e2b`, is the one it was built with.

## How it's put together

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) is a one-page design note: the data model, who can see what, how the playing time planner works, why Ollama is called from the browser, and how the demo works.

| Where | What |
| --- | --- |
| `backend/teams` | Teams, people, schedule, attendance, snacks and the calendar feed |
| `backend/teams/rotation.py` | The playing time planner. It's plain Python with no Django in it |
| `backend/teams/demo.py` | The sample team, and the throwaway accounts behind **Try the demo** |
| `backend/teams/drafts.py` | What a model is told when it writes a drill card, and the calls to Claude and OpenAI |
| `backend/library` | Drills, skills, shapes and practice plans. The words are in `content/library.json`: edit them and run `python manage.py load_library` |
| `frontend/src/pages` | One file per screen |
| `frontend/src/drills` | The moving pictures. `pictures.json` holds the hand-drawn pieces and where everyone runs, and `make.js` draws a coach's own drills |
| `frontend/src/import` | Talks to Ollama, and reads a coach's files with it |
| `frontend/public/sw.js` | Lets the app open without a signal, and throws away old built files after a deploy |
| `.github/workflows/ci.yml` | The checks that run on every push |

Accounts are handled by [django-allauth](https://docs.allauth.org).

## How this was built

This app was built with [Claude Code](https://claude.com/claude-code), Anthropic's coding agent, directed by the repository's owner.

- **The owner** decided what the app is for and what it must and must not do: free to run, a home screen web app and not an App Store one, first names only, what families may see, how a practice is laid out, how playing time is shared, which hosts to use. Those decisions are written down in [CLAUDE.md](CLAUDE.md), the standing instructions the agent works from.
- **Claude Code** wrote the code, the tests and this documentation from those instructions. It also reviewed the app before launch; the problems it found were fixed on the `pre-launch-fixes` branch.
- **The history shows this.** The first commit is the whole first version, and the commits after it arrived minutes apart. The commits carry no co-author lines because the owner prefers them without, not to hide how the code was written.
- **What was checked, and how,** is under [Tests and CI](#tests-and-ci) and [What has and hasn't been tried](#what-has-and-hasnt-been-tried). Much of it has been checked by tests only, and not yet by a person using it.

<!-- OWNER: add a line here on what you tried by hand yourself, once you have. -->

## Author

<!-- OWNER: your name and a link, if you want this repository tied to you. Leave it out to stay with the GitHub handle. -->
_To be filled in by the owner._

## Credits and licenses

This project isn't made, sponsored or endorsed by AYSO (the American Youth Soccer Organization).

- **The code** is under the [MIT License](LICENSE). So are the pictures the code draws, and the project's own wording.
- **AYSO's name, manual and videos are AYSO's**, and the MIT License gives no rights to them. The practice library was written with AYSO's 8U coach manual open. No text is copied from it, but seven drills keep the manual's names, their rules are adapted from it, and the skill steps follow its coaching points. The app links to AYSO's public skill videos and doesn't copy them. [NOTICE](NOTICE) says exactly which parts follow the manual and which don't. Read it before reusing the library.
- **The fonts** are not under the MIT License. Excalifont (a cut-down copy) and Barlow are under the SIL Open Font License: [OFL.txt](frontend/public/fonts/OFL.txt) for Excalifont, [Barlow-OFL.txt](frontend/public/fonts/Barlow-OFL.txt) for Barlow, and [fonts/README.txt](frontend/public/fonts/README.txt) for which is which.
- The packages in `backend/requirements.txt` and `frontend/package.json` each keep their own license.
