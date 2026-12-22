# Dominion

A browser strategy game of negotiation and simultaneous orders, set on **Terra**, an invented planet you can spin in 3D.
Players can enter public Terra or host private worlds on Terra or generated maps. Nations negotiate and submit secret orders that resolve simultaneously each game day.

This is a working prototype of the plan in the project's plan doc. The game is called Dominion (renamed from the working title Oathbound; the database schema and Supabase project keep the old name).

## Run it locally

You need **Node.js 20 or newer** (`node -v`).

```bash
npm install
npm run build      # builds the website into dist/
npm start          # serves game + website on http://localhost:8787
```

Open <http://localhost:8787>, create an account and select **Worlds**. Enter public Terra, create a private world, or paste an invitation code. Hosts can share a code from **Invite players** and remove a world with **Delete**. Each tab remembers its own selection.
The **first account** created on a new world becomes its admin.

For development with hot reload (website on :5173, API on :8787):

```bash
npm run dev
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Rules engine and game tests (Vitest). Set `TEST_DATABASE_URL` to a scratch Postgres with the migrations applied to also test storage |
| `npm run build:edge` | Bundle the Edge Function into `supabase/functions/game/index.ts` |
| `npm run build:map` | Regenerate `src/client/public/map.json` after changing the map generator |
| `npm run typecheck` | TypeScript check of everything |
| `npm run build:demo` | Single-file offline demo in `dist-demo/index.html` (the whole game runs in the browser, saved in localStorage) |

### Quick games

A quick game (`src/shared/quick.ts`) is a private world with `setup.quick` set. It is created with `lobby: true` and no running clock. Members join and found nations in the lobby, then the host calls `startGame`, which needs the chosen number of player nations, seats any computer nations and removes `lobby`. Turns use a rolling interval (`settings.rolling`): the full time the host picked, from one minute to a week, counted from the moment the turn opens. The host is not an admin, so nobody can move the clock or edit the board.

On the hosted site a due turn resolves on the next request from anyone, so it lands seconds after the deadline while a player has the game open. With no tab open, the five-minute cron resolves it.

### Private worlds and forecasts

Each account can host up to ten private games. The host starts as admin. Hosts can add computer nations, choose one of eight eras from Classical to Cold War, and set complexity, hazards and turn pace. Generated maps use a seed, size (260, 600, 1,200 or 2,200 regions), land shape and sea level. Codes are reusable and grant membership to anyone who has one. Members must sign in. The offline demo remains single-world.

The original database is the account directory and public game. Private game snapshots including messages and reports live in its optional `rooms` array. This preserves existing saves and requires no SQL change. All games share the root write lock on Edge, so monitor snapshot size and contention before scaling. Deploy the client and Edge Function together.

### Player safety

- **Mute**: hides everything a player writes, in every world. **Report**: sends a message, or a nation's name, motto or flag, to that world's admins. Reports about a private world's own admin go to the public world's admins. Both open from a chat message, the Nations tab or a nation page.
- **Admin tools** list reports and let admins remove a message, block a player from chat, or remove a player. In a private world a removed player can't use the invitation code again. On the public world, where accounts live, removing suspends the whole account. The computer takes over the nation, so the map doesn't change. An admin can undo a removal, but the nation isn't given back.
- **Deleting an account** (`#/account`) erases the login, profile, messages and reports in one transaction. Hosted worlds pass to another member. With Supabase logins this needs Postgres storage; the file store can't delete the login itself.
- **Privacy page**: `#/privacy`. Update it when you change what is stored, how long, or which companies are involved.
- The code is in `src/shared/safety.ts` and the safety and admin sections of `game.ts`.

### Backups

`oathbound.take_backup()` copies every world daily at 08:15 UTC into `oathbound.backups` and keeps 14 days. To go back:

```sql
select id, world_id, taken_at, reason from oathbound.backups order by taken_at desc;
select oathbound.restore_backup(<id>);  -- saves the current state first
```

Accounts deleted since the backup stay deleted. These copies share the project with the game, so they don't survive losing it. `.github/workflows/backup.yml` keeps an encrypted copy on GitHub for 14 days once the repository secret `BACKUP_PASSPHRASE` is set; the file says how to open one. Logins (Supabase Auth) aren't in either copy.

Hazards can be off, rare, normal or frequent. At normal frequency, events are 5–14 game days apart. The orders panel shows a two-day warning. A meteor, tornado, hurricane, blizzard or tsunami forces units in 1–3 regions to hold for one resolution. Combat and captures still proceed normally.

### Testing the daily tick

Orders resolve once a day at **20:00 UTC** by default. Private games also support 12-hour and host-run turns. By default the day resolves when all active human players seal, even in a host-run game. Admins can disable this in Admin tools. To test without waiting:

- In the game, open the gear menu (top right) and press **Resolve day N now**. By default only admins can do this; set `OPEN_TICK=1` to let every player use it (admins can also switch it in Admin tools).
- Or run a fast test world: `TICK_EVERY_MINUTES=5 npm start`.
- The admin can also change the schedule from the gear menu.

## Hosted version: GitHub Pages + Supabase

The public site is a static build on **GitHub Pages**. Logins use **Supabase Auth**, and the game
API runs as a **Supabase Edge Function** (`game`) that keeps the world in Supabase Postgres.

```
browser (GitHub Pages)  ──sign-in──▶  Supabase Auth
        │  access token
        └──game actions──▶  Edge Function "game"  ──▶  Postgres, schema oathbound
                                     ▲
                 pg_cron every 5 min ┘ (resolves the day on time)
```

- Supabase project: `oathbound` (ref `yjnihxruekwfbwmamzna`).
- Tables: `supabase/migrations/`. They live in the private schema `oathbound`: not exposed through
  the Supabase Data API, row level security on with no policies. Only the game API touches them.
- Function source: `src/edge/game.ts`; `npm run build:edge` bundles it with the shared game code
  into `supabase/functions/game/index.ts`. Each write takes a per-world advisory lock, so players
  acting at the same moment never overwrite each other. The first call creates the world.
- Workflows: `.github/workflows/pages.yml` publishes the site on every push to `main`;
  `.github/workflows/edge-function.yml` redeploys the function when a `SUPABASE_ACCESS_TOKEN`
  repository secret is set.

### One-time setup

1. GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Supabase: **Authentication → URL Configuration**: set **Site URL** to the Pages address
   (e.g. `https://ynjg76.github.io/diplomacy/`) and add it under **Redirect URLs**.
   Confirmation, password-reset and Google/Discord links return there.
3. Optional, so function changes deploy automatically: create a token at supabase.com → Account →
   Access Tokens and add it as repository secret `SUPABASE_ACCESS_TOKEN`.
4. Optional, Google / Discord sign-in: create an OAuth app with the provider (callback URL
   `https://yjnihxruekwfbwmamzna.supabase.co/auth/v1/callback`), paste its client ID and secret
   in Supabase **Authentication → Sign In / Providers**, then add a repository variable
   `AUTH_PROVIDERS` = `google,discord` (or one of them) so the buttons appear.
5. For real email volume, set up custom SMTP in Supabase (the built-in sender is rate-limited
   and meant for testing).

### Running the Node server against Supabase

Copy `.env.example` to `.env`. `SUPABASE_URL` + `SUPABASE_PUBLISHABLE_KEY` switch logins to
Supabase Auth; `DATABASE_URL` (Project Settings → Database → connection string, session pooler)
switches storage to Postgres. Set the matching `VITE_*` values so the website uses Supabase too.
Don't run the Node server and the Edge Function against the same world at the same time.

### Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | HTTP port |
| `TICK_UTC` | `20:00` | Daily tick time in UTC |
| `TICK_EVERY_MINUTES` | `0` | If above 0, tick every N minutes instead (test worlds) |
| `OPEN_TICK` | `0` | `1` lets any player use "Resolve now"; `0` admin only |
| `BOTS` | `2` | Computer-run nations seeded into a brand-new world |
| `MAP_SEED` | `7031` | Planet seed. Changing it needs a fresh world |
| `DATA_DIR` | `./data` | Where `world.json` is kept (when `DATABASE_URL` is empty) |
| `DATABASE_URL` | empty | Postgres connection string; keeps the world in Supabase instead of `world.json` |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | empty | Logins through Supabase Auth instead of local accounts |
| `WORLD_ID` | `main` | Which world row to use in Postgres |

To start the world over, stop the server and delete `data/world.json`.

## What works

- **Lobby** with an interactive globe, turn clock, nation standings, era and world previews, and four replayable order examples.
- **Accounts**: Supabase Auth on the hosted site (email + password with confirmation and reset emails; Google and Discord ready to switch on); new players pick a ruler's name. Without Supabase settings the server falls back to its own accounts (scrypt-hashed passwords, httpOnly cookie).
- **Found a nation**: seven cultures, starting spots offered in your culture's homeland and kept away from other nations, preset or custom name, motto, colour, and a flag built in a visual maker (29 patterns, 25 emblems, up to four colours), with ideas to start from and a change of flag at any time.
- **The planet**: about 2,200 regions generated from a seed (land, sea, coasts, ice caps, terrain, ~190 holdings, five continents plus isles, seven culture homelands), with generated names and lore lines. Borders are domain-warped so coasts look natural.
- **3D globe and flat atlas map** (press F): painted atlas texture with hatched mountains, stippled forests and coastal contour lines; watercolour territory washes; ink borders; region labels that appear as you zoom; a drawn token for each of the 39 era units; order arrows; soft day–night terminator.
- **Orders** use the map or the target list. Select a unit, then use Hold (H), Move (M), Support (S) or Convoy (C, ships at sea outside Simple). Drag a unit to move. N cycles units, Z undoes, Esc deselects, F switches maps, Space toggles sealing and ? opens the manual. Orders save automatically.
- **Rules engine**: deterministic adjudication with supports, support cutting, head-to-head battles, circular movement, convoys (multi-fleet chains, disruption), self-dislodgement protection, and convoy-paradox backup rule.
- **Daily tick** for the whole world: retreats resolved in the same tick (your standing preference, else toward home), holdings change hands, Muster Day every 7th day (build queue at home holdings or automatic; excess units disbanded farthest from home), fallen nations (a nation only ends by losing its last holding, never for inactivity), 3-day newcomer protection.
- **Free cities**: every unowned holding starts with a strength-1 garrison that must be beaten with a supported attack.
- **Computer-run nations** keep the world moving while it fills up.
- **Diplomacy**: world channel, continent channels, direct messages, coalitions (found, invite, accept, leave publicly) with their own chat.
- **History tab** with each day's battle report and a **replay** that animates the day's moves on the map. **Chronicle** page, **nation pages** (holdings over time, conquests and losses), **rules** page.
- **Interface** with locally bundled Gabarito and Sofia Sans, Lucide controls, flat unit symbols and accessible Radix lesson tabs.

## Defaults I chose (change any of them)

- **Stack**: a single TypeScript package (Vite + React + three.js, Express) instead of Next.js + Supabase, so it runs locally with one command and no accounts. All game logic lives in `src/shared/` as plain functions over a JSON world, so moving storage to Postgres/Supabase later only touches the server.
- **Storage**: Supabase Postgres on the hosted version. The core world is one JSONB row; players, chat and daily reports are rows of their own. Each Edge Function request loads the last 40 days of reports and 1,500 chat messages, which is fine for hundreds of players; a bigger world would need per-table queries.
- **World size**: about 2,200 regions with ~190 holdings, room for roughly 50–60 nations of 3 holdings each. The plan's 5,000-region world needs the staged opening and tiled map data.
- **Bots**: 2 computer-run nations so the world isn't empty. They are not protected and fair game for newcomers' neighbours after protection.
- **Retreat default**: the empty neighbour closest to home; two units retreating into the same region both disband.
- **Fleets on coasts** can move coast-to-coast only along a shared sea. Legions move into non-adjacent coasts only by convoy.
- **Ownership**: any land region you stand on with any unit becomes yours; only holdings count for musters.
- **"Resolve now"** is restricted to admins by default.

## Not built yet

- Daily-results and reminder emails. Google / Discord sign-in need OAuth apps (see setup above).
- Rankings, pacts, the tutorial world, sound, browser notifications.
- Levels of detail / tiled map for 5,000+ regions, staged opening of new coasts.
- Phone layout works but is basic.

## Code map

```
src/shared/   mapgen.ts (planet), names.ts (cultures, names, lore), engine.ts (adjudicator),
              eras.ts (units), setup.ts (world settings and abilities), rules.ts (legal orders), safety.ts (reports, mutes, deletion), game.ts (accounts, world, tick, chat), bots.ts
src/server/   index.ts (Express API, scheduler), store.ts / pgstore.ts (file or Postgres),
              auth.ts (Supabase token check), rpc.ts (shared by server and Edge Function)
src/edge/     game.ts (Supabase Edge Function)
supabase/     migrations/, functions/game/ (generated bundle)
src/client/   main.tsx, state.tsx, api.ts, supa.ts (Supabase Auth), demo.ts (in-browser backend),
              globe/ (three.js globe + painted texture), pages/, components/
test/         engine tests
```

### Campaign features

Private games default to Sandbox. Hosts can choose Domination (40% of all holdings), Coalition (60% with at least two active members), or a timed finish after 30, 60 or 100 days. Resolution includes free holdings in the denominator and allows shared victories. Completed games retain their results and history.

The first home city is the symbolic capital. After capture, choose another owned holding in Region. Relocation never changes muster sites. Region also searches nations and stores private planning pins for your nation. Map layers show political borders, terrain, holdings, military units, unassigned units and changes since the last turn.

Orders opens the latest daily report and can repeat legal orders for units that stayed in place. Nation records persist across history pruning. Older saves use available reports for counts and start measuring peak territory from the current borders. Sound and dark mode are per-browser preferences in Settings.
