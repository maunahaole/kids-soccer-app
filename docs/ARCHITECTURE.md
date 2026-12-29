# How Team App is designed

A one-page note on the decisions that are hard to see from the code alone. The README says how to run and host the app.

```
phone or computer                         server                        database
React app (Vite)   -- /api, /_allauth --> Django + REST framework  -->  PostgreSQL
   |                                          |
   |-- 127.0.0.1:11434 --> Ollama             '--> Claude or OpenAI (drill cards only, off by default)
       on the coach's own computer
```

The browser app and the API share one address, so sign-in is an ordinary session cookie with a CSRF token. There are no tokens to store. django-allauth handles accounts in its headless mode: the React app draws every sign-in screen and allauth answers in JSON.

## Data model

Two Django apps.

**`library`** is the same for everyone and is loaded from one file, `backend/library/content/library.json`: `Drill`, `PracticePlan` (one per week, 1 to 9) with its `Activity` rows, `Skill` and `Shape`. Drills are named by a key, such as `brakes`, which also names the moving picture in the front end.

**`teams`** is everything that belongs to one team:

| Model | What it is |
| --- | --- |
| `Team` | Name, how many play at a time, a time zone, two secret codes (one for the invite link, one for the calendar link), and whether a demo account made it |
| `Player` | A first name on a team. Nothing else |
| `Membership` | A user on a team, as `coach` or `family`, with the children they picked, whether a coach has confirmed that pick, and their favorite drills |
| `Event` | A game or a practice: a day and clock times where the team plays, a place, and for a practice a drill key for each period |
| `Attendance` | Coming or not coming, for one player at one event |
| `SavedQuarter` | A quarter of a game the coach set by hand or already played. Quarters that aren't saved are planned |
| `TeamPlan`, `TeamDrill` | A coach's own practice plan or drill card. A drill's picture is four choices, never free drawing |
| `DraftDay` | How many paid drill cards a team asked for on one day |
| `Demo` | Marks an account as a throwaway demo account |

A user has no role of their own. The role is on the `Membership`, so one person can coach one team and be a parent on another.

## Who can see what

Every team's data is reached through the signed-in user's memberships, in two places:

- **Querysets.** `TeamViewSet.get_queryset` returns only teams the user is a member of, and for any action not on a short family list (`for_families`), only teams they coach. Players, events, plans and drills go through `CoachOnlyViewSet`, whose queryset is "rows of teams I coach". Another team's id therefore answers 404, the same as an id that doesn't exist.
- **One function builds what a member sees.** `services.team_page(member)` makes the whole page for one member. The opponent, the invite code and the list of members with their emails are added only when `member.is_coach`. A family never receives them, so the front end has nothing to hide.

Families can change three things: whether their own children are coming, who brings a snack, and which children are theirs. `services.set_attendance` checks the child is one they picked, that a coach has confirmed the pick (`Membership.confirmed`, which `services.set_children` clears when a family member adds a player), and that the day isn't over in the team's time zone.

Two links work without an account, and each has its own unguessable code: the invite link (lets you join) and the calendar feed (schedule and places, no names). Removing a member replaces both.

Limits that keep one account from filling a free database are in the serializers, so a single create and every row of an import pass the same check.

## The playing time planner

`backend/teams/rotation.py` decides who is on the field in each of a game's four quarters, over the whole season.

**Why it has no Django in it.** It takes plain lists of ids and returns plain objects. That makes it testable on its own: the tests plan every roster from 4 to 20 players against every field size, and compare small cases against a brute-force answer, in milliseconds and with no database. `services.build_rotation` is the only place that turns database rows into its inputs.

**How it works.** It goes through the games in date order, carrying how much each player has played, started, finished and rested so far.

1. **How many quarters each player gets** in this game (`_share_quarters`): spots are handed out one at a time to whoever is furthest behind. A missed game isn't made up later.
2. **Which quarters** (`_plan_game`, `_fill`): each player has a few possible sets of quarters, each with a cost. Resting two quarters in a row costs more than everything else put together, and more again for a player who has already done it. Starting and finishing cost more for players who have done those more. `_fill` then picks one set per player so every quarter is exactly full at the lowest total cost. It adds players one at a time and, for each way the quarters could be filled so far, keeps only the cheapest way to get there. That finds the best answer without trying every combination, and has no cap on how long it looks. An earlier version used a search with a step limit, and at common roster sizes it gave up and benched the last players on the roster twice in a row.
3. **Who plays together** (`_mix`): pairs of players trade quarters when that splits up children who have played together a lot and costs nothing in the rules above.

Quarters the coach saved are fixed, and the rest is planned around them. When attendance or the roster changes, `services.fit_lineups` keeps a hand-set quarter if everyone in it is still coming and it is still the right size, and drops it otherwise so the planner fills it. Played quarters are never touched.

**Caching.** Planning a season costs far more than reading the page, so `build_rotation` keeps each team's plan for a day, in a cache of its own (`plans`), with a fingerprint of everything it was made from: roster order, players on the field, the games, who is out, saved quarters, and the planner's own source. If the fingerprint matches, the stored plan is used. There are no "clear the cache" calls to forget; deleting a team drops its plan only to save room. Plans have their own cache table because a full database cache throws rows away by key, not by age, and in a shared table the sign-in counts would be the first to go.

## Why Ollama is called from the browser

Reading a roster means reading children's names from a coach's file. Two rules shaped this: the app must cost nothing to run, and a real roster should not pass through a server it doesn't need to.

So the browser opens the file itself, and the browser asks a model running on the coach's own computer (Ollama at `127.0.0.1:11434`). The server never sees the file. It receives only the first names and dates the coach approved on the checking screen.

What that costs:

- It works only on a computer, in Chrome, Edge or Firefox, after the coach installs Ollama and allows the site with `OLLAMA_ORIGINS`.
- A model small enough for a laptop makes mistakes. So nothing is saved without the coach checking it, names and dates found in text are checked against the file's own words and marked when they aren't there, rows read from a picture are always marked, and there are limits on file size, pages and questions.

Drill cards use the same path, with Claude or OpenAI as an optional paid one through the server. Whoever writes the card, a model only fills in words and picks four choices for the picture (move, cones, pinnies, say) from fixed lists. `frontend/src/drills/make.js` draws the picture from those, so a model can't produce a broken one.

## Demo mode

A visitor should be able to look around without signing up, and without the site handing out a shared password.

With `DEMO=1`, `POST /api/demo/` makes a new user with no usable password and an address at `demo.invalid`, marks it with a `Demo` row, builds that user a private copy of the sample team (`demo.sample_team`), and signs the session in. Each visitor has their own team, so nobody sees or spoils another's.

- **It can't cost money or send mail.** `drafts.services_for` gives a demo account no paid service, and the account adapter drops any email for one.
- **It can't become a real account.** The `guard` middleware in `teams/accounts.py` refuses every django-allauth `account/` request from a demo account, so it can't be given a password or an address. `services.change_member` won't make one the coach of a real team.
- **It cleans up.** `demo.purge` deletes demo accounts older than a day and the demo teams only they coach; a team no demo account made is never deleted by it. It runs when a demo starts, at most once an hour when anyone opens the app, as `manage.py purge_demo`, and when an expired demo session next asks for anything: the same middleware signs that session out first. Nothing runs on a timer.
- **It is limited.** 10 an hour from one address, and a ceiling on demo accounts at one time.

`manage.py seed_demo` builds the same team for local development with a fixed password, and refuses to run unless `DEBUG=1`.

## What isn't here

No browser tests, no background jobs, no websockets (a page is read again when the app comes back into view), and no approval step before a family member's choice of child takes effect. The README lists what has not been tried on a real device or the live site.
