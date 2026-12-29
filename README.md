# Team App

A free app for a kids' soccer team. Families add it to their phone's home screen and see:

- **Games**: when to arrive, where to go, who brings the snack, and a button to say if your child is coming
- **Practices**: nine weekly plans that teach each skill through games, with moving pictures of every drill
- **Playing time**: who plays each quarter, shared out fairly over the whole season
- **Skills**: eight basics step by step, and named 3v3 shapes young players can remember

Coaches manage the roster and schedule in the app, drag drills into each practice, keep favorite drills, change the weekly plans or make their own, swap players on game day, and invite families with one link.
They can also add a roster or schedule from a PDF, Excel or Word file, photo or pasted text (see [Reading files](#reading-files)).
And they can make new drills: describe an idea, let [Ollama](https://ollama.com) on their computer write the card, then fix it and save it to the drill bank with its own moving picture.
Games and practices can also show up in Google Calendar or Apple Calendar.

The front end is React with Vite. The backend is Django with Django REST framework. All the names in this repository are made up.

## Run it on your computer

You need Python 3.12 or newer and Node 22 or newer.

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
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

Open http://localhost:5173 and sign in as `coach@example.com` or `parent@example.com`. The password is `demo-pass`.
Codes that would be emailed are printed in the Django terminal.

Run the tests with `python manage.py test` in `backend`, and check the front end with `npm run lint` and `npm run build`.

## Put it online for free

This uses [Vercel](https://vercel.com) for the app and [Neon](https://neon.com) for the database. In December 2026 both had free plans. Vercel's is for personal, non-commercial use.

1. **Database.** Make a project at Neon in the region **AWS US East 1 (N. Virginia)**, which is close to where Vercel runs the app. Copy its connection string. It starts with `postgresql://`.
2. **App.** In Vercel, choose **Add New > Project** and import your copy of this repository. Leave the build settings and root directory as they are, because [vercel.json](vercel.json) has them. Before you deploy, add these environment variables, for **Production** only:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the connection string from Neon |
   | `SECRET_KEY` | 50 or more random characters, for example from a password manager |
   | `TIME_ZONE` | your time zone, such as `Pacific/Honolulu` |

3. Deploy, open the address Vercel gives you, make an account and start your team.

Every push to `main` updates the app and its database tables. After you change a variable, redeploy. If you add your own domain, set `ALLOWED_HOSTS` to every address the app should answer to, separated by commas.

**Render instead:** choose **New > Blueprint** and pick your repository. [render.yaml](render.yaml) has the settings, including the time zone. A free app there sleeps after 15 minutes without visitors, and the next open takes about a minute.

### Drill cards from Claude or OpenAI (not free)

Coaches can describe a drill and have a model write its card. That is free with [Ollama](https://ollama.com), which runs on the coach's own computer and needs no key. Claude and OpenAI are extra choices that appear once you add a key. You pay them for every card.

| Name | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | a key from [platform.claude.com](https://platform.claude.com), for Claude |
| `OPENAI_API_KEY` | a key from [platform.openai.com](https://platform.openai.com), for OpenAI |
| `AI_TEAMS` | the numbers of the teams that may use the keys, such as `3` or `3,8`. A team's number is in its address: `/team/3/practices` |
| `ANTHROPIC_MODEL`, `OPENAI_MODEL` | optional, to use another model than the app picks |

Put them in Vercel for **Production**, or in `backend/.env` on your own computer. [backend/.env.example](backend/.env.example) has blank lines for them. Never put a key in a file you commit.

Anyone can make an account on a public copy of the app, so online the keys work for no team until you list it in `AI_TEAMS`. Only that team's coaches can use them, up to 20 cards a day each. Set a spending limit with Claude or OpenAI too. The app sends them the coach's description and the number of players, and no names. The default Claude model needs an account that allows 30-day data retention.

### Google sign-in (free)

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), make a project and an OAuth client of type **Web application**.
2. Add this redirect address, with your own app's name: `https://YOUR-APP.vercel.app/accounts/google/login/callback/`
   For your own computer, add `http://localhost:5173/accounts/google/login/callback/` too.
3. Put the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, in Vercel or in `backend/.env`.
4. Publish the consent screen, or only test users can sign in.

### Email codes (free)

Without email, people can still make an account with a password, but the app can't check their address and they can't reset a forgotten password. To turn it on, make a [Brevo](https://www.brevo.com) account, verify a sender, and set `BREVO_API_KEY` and `FROM_EMAIL`. If the sender is a Gmail address, Brevo swaps in one of its own, so the codes may land in spam. Your own domain fixes that.

### Apple sign-in (not free)

It's built in but switched off, because Apple only offers it to members of its paid developer program. To turn it on, set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`. It hasn't been tried with a real Apple account.

## Put it on a phone

- **iPhone:** open the app in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open it in Chrome and tap **Add it** when the app offers, or use Chrome's menu.

## Children's privacy

- Use first names only.
- A team can be seen only by people who joined it. The invite link lets anyone who has it join, so send it only to your families. **Manage > Make a new link** turns off an old one.
- Families can answer only for the children they chose. A coach sees who chose which child and can remove anyone.
- The calendar link has the schedule and places on it, but no names.
- Never commit `backend/.env` or a database file. Both are in `.gitignore`.

## Reading files

**Manage > Add from a file** reads a coach's own files with [Ollama](https://ollama.com), a free program that runs a language model on the coach's computer. The file is never uploaded: the browser opens it, asks the model, and shows what it found. The app saves only the first names and days the coach approves.

It needs a computer with Chrome, Edge or Firefox. The page walks a coach through installing Ollama, letting the site use it (`OLLAMA_ORIGINS`), and downloading the model (about 5 GB). To use another model by default, change `MODEL` in `frontend/src/import/ollama.js`.

## How it's put together

| Where | What |
| --- | --- |
| `backend/teams` | Teams, people, schedule, attendance, snacks and the calendar feed |
| `backend/teams/rotation.py` | The playing time planner. It's plain Python with no Django in it |
| `backend/library` | Drills, skills, shapes and practice plans. The words are in `content/library.json`: edit them and run `python manage.py load_library` |
| `frontend/src/pages` | One file per screen |
| `backend/teams/drafts.py` | What a model is told when it writes a drill card, and the calls to Claude and OpenAI |
| `frontend/src/drills` | The moving pictures. `pictures.json` holds the hand-drawn pieces and where everyone runs, and `make.js` draws a coach's own drills |
| `frontend/src/import` | Talks to Ollama, and reads a coach's files with it |
| `frontend/public/sw.js` | Lets the app open without a signal |

Accounts are handled by [django-allauth](https://docs.allauth.org).

## Credits

The practices are based on AYSO's 2022 8U coaching manual, and the app links to AYSO's public skill videos. This project isn't made or endorsed by AYSO.

The code is under the [MIT License](LICENSE). The fonts are Barlow and Excalifont, under the [SIL Open Font License](frontend/public/fonts/OFL.txt).
