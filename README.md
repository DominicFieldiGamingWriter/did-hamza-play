# Did Hamza Play?

A Next.js site that tracks Hamza Choudhury's latest match, match participation and upcoming fixtures.

## Data sources and stack

Football data comes from the **BSD football API** at `https://sports.bzzoiro.com/api/v2`. The site does not use API-Football.

The application uses:

- **BSD API** for player and team information, squad availability, fixtures, lineups, player statistics and match incidents
- **Supabase / PostgreSQL** for the cached player-page snapshot, worker coordination and restricted Realtime lineup updates
- **Next.js** for the application and API routes
- **Vercel** for hosting
- **GitHub** for source control

Relevant BSD endpoints include:

| Data | Endpoint |
| --- | --- |
| Player search and profiles | `/players/` |
| Team search and details | `/teams/` |
| Team squad and availability | `/teams/{teamId}/squad/` |
| Team fixtures | `/events/` |
| Match lineups | `/events/{eventId}/lineups/` |
| Match player statistics | `/events/{eventId}/player-stats/` |
| Match incidents, including cards | `/events/{eventId}/incidents/` |

## Availability and suspension status

The upcoming-match availability assessment reads the tracked player's `availability` and `injury_type` fields from the relevant BSD team-squad response.

The current mapping is:

- `injured` or `suspended` → **Definitely out**
- `doubtful` → **Unlikely to play**
- Any other value, including a missing or unrecognised value → **Likely available**

The site relies on the availability information supplied by BSD. It does not independently calculate suspension length or infer a future ban from card thresholds. Match incidents are also retrieved and processed to describe the player's previous-match appearance, including recording a dismissal, but that incident data is not currently used as a separate next-match suspension calculation.

This means **Likely available** reflects the current provider-fed status value; it is not independent confirmation that the player is eligible or will be selected.

## Environment variables

Configure these in Vercel and in your local `.env.local`:

```env
BSD_API_KEY=
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
CRON_SECRET=
PLAYER_NAME=Hamza Choudhury
PLAYER_ID=
PROPLINE_API_KEY=
```

- `BSD_API_KEY` authenticates requests to the BSD API.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` connect the server to Supabase. The service-role key is secret and must only be used server-side.
- `CRON_SECRET` protects the refresh and worker endpoints. The server also accepts `SUPABASE_CRON_SECRET` when configured.
- `PLAYER_NAME` identifies the tracked player. Set `PLAYER_ID` if name search is ambiguous.
- `PROPLINE_API_KEY` authenticates PropLine player-prop requests. Aggregated Hamza and Troy player odds are stored in `player_page.player_status.player_odds` and `troy_player_page.player_status.player_odds`. If the key is unset, refresh continues and keeps any valid stored player odds for the same fixture.

The browser-side lineup subscription also needs:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

Never commit API keys, Supabase service-role keys or cron secrets.

The protected `GET /api/troy-match-data` proxy authenticates with `TROY_DATA_PROXY_TOKEN`. Besides the original odds, rating and league lookups, it can return finished team fixtures (`team_id` or `team_name`, `season_start`, `finished=1`), lineups, player stats, incidents, a player profile and team search results for the Did Troy Play archive.

## Local development

Use Node.js 20 or later:

```bash
npm install
cp .env.example .env.local
```

Fill in the environment variables, then start the app:

```bash
npm run dev
```

Run the SQL schema and the applicable migrations in `supabase/` against your Supabase project.

Indexable match pages read the season archive. If `public.player_match_archive` exists, that table is used. If the migration has not been applied, the same records are stored on the existing `player_page.player_status.match_archive` JSON field, so no dashboard SQL is required.

After deploy, run the secured backfill until `remaining` is 0:

```bash
curl -H "Authorization: Bearer YOUR_CRON_SECRET" \
  "https://www.didhamzaplay.com/api/match-archive-backfill"
```

The route uses the production `CRON_SECRET`, `SUPABASE_*` and `BSD_API_KEY` values, pauses between BSD requests, and can be called again if a run stops early because of the time budget or rate limit.

## Triggering a refresh

The full player-page refresh endpoint is:

```bash
curl -H "Authorization: Bearer YOUR_CRON_SECRET" http://localhost:3000/api/refresh
```

The application also exposes protected worker endpoints:

- `/api/football-scheduler` for fixture discovery, live-match and post-match scheduling work
- `/api/lineup-worker` for checking the official team sheet during the lineup window

The configured scheduler should call the relevant worker endpoints with the required Bearer secret. The GitHub Actions workflow named `refresh.yml` checks that the matching production deployment is live; it is not the recurring football-data scheduler.

## API usage

BSD API requests are tracked by the application, and rate-limit protection is in place. Configure refresh scheduling with the limits of your BSD plan in mind; do not assume a fixed request allowance from the old API-Football documentation.

## Live lineup updates

Near kick-off, the browser subscribes to a restricted Supabase Realtime feed for lineup status. It receives only the fields needed by the team-sheet card and does not poll a Vercel route for those updates.
