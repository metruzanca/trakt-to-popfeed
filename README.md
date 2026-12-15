# Trakt to Popfeed Importer

Turn a Trakt data export into Popfeed records in your own atproto account. Upload the ZIP, review a dry run of every record that would be created or updated, approve it, and watch the records land in your PDS.

Pure frontend SPA: no backend, no database, no analytics.

## How it works

1. Sign in with your atproto handle through OAuth.
2. Upload the ZIP from Trakt's data export. It is unzipped and parsed in the browser and never uploaded anywhere.
3. The importer reads your existing `social.popfeed.feed.*` records, reconciles them against the export, and shows a dry run:
   - **New records**: lists, show logs, list items, reviews, and notes that do not exist yet
   - **Updates & moves**: existing shows that get missing episodes merged, or watchlist items that were watched
   - **Skipped**: entries already in your library or unchanged
   - **Not imported**: Trakt data with no Popfeed equivalent, with counts
4. Approving writes the records directly to your PDS: batched creates through `com.atproto.repo.applyWrites`, and compare-and-swap updates through `com.atproto.repo.putRecord`.
5. The results screen lists every created, updated, and failed record with its AT URI and JSON. Failed actions can be retried.

## Record mapping

| Trakt export | Popfeed records |
| --- | --- |
| `watched-movies.json` + movie history | `social.popfeed.feed.listItem` in `Watched Movies` (`watched_movies`) |
| `watched-shows.json` + `watched-history-*.json` | One `listItem` per show with deduplicated `watchedEpisodes`, in `Watched Shows` (`watched_tv_shows`) when complete or `Currently Watching Shows` (`currently_watching_tv_shows`) otherwise. Shows without a log or review also get a historical `social.popfeed.feed.log` so Popfeed counts them as watched. |
| `lists-watchlist.json` | `listItem` in `Movie Watchlist` or `Show Watchlist` |
| `ratings-*.json` | `social.popfeed.feed.review` records |
| `comments-*.json` | Text on the matching review, or `social.popfeed.feed.note` when there is no rating |
| `lists-favorites.json` | `listItem` in a plain `Favorites` list |

Existing records are matched by TMDb and IMDb identifiers, never by title. Episode merges are additive: episodes already in your PDS are kept even if the export is older. Review, log, and note records are never overwritten. Nothing is deleted.

### Show logs

Popfeed counts a show as watched when it has a `social.popfeed.feed.log` or a show-level `social.popfeed.feed.review`, even if the item sits in `Currently Watching Shows` without a `completedAt` date. For every watched show that has neither, the importer creates one log record:

- `creativeWorkType: "tv_show"` with the show's TMDb and IMDb identifiers
- `experiencedOn` set to the last Trakt watch date (`YYYY-MM-DD`)
- `historical: true`, Popfeed's marker for backfilled diary entries, so the import does not emit new feed activity
- no artwork blobs, so the OAuth scope stays free of blob permissions

New show items and existing items that are already being updated get a `sourceLogUri` pointing at the log. Shows that already have a show-level log or review are left alone, so rerunning an import after the backfill creates no duplicate logs. Season and episode reviews do not count as a show-level review.

### What is not imported

- Trakt collection ownership (owned media, not watch history)
- Likes, follows, friends, and other Trakt social data
- Playback progress and private Trakt notes
- Custom Trakt lists
- Rewatch counts and per-episode watch timestamps
- Episode, season, and movie logs (movies count as watched through the Watched Movies list; show-level logs are the ones Popfeed needs for watched shows)
- Artwork blobs on logs, list items, and reviews

## Stack

- Vite 7, SolidJS 1.9, strict TypeScript, Tailwind CSS 4, `@solidjs/router` 1.0
- atproto via atcute: `@atcute/oauth-browser-client`, `@atcute/client`, `@atcute/identity-resolver`, `@atcute/atproto`, `@atcute/bluesky`, `@atcute/lexicons`
- `fflate` for reading ZIPs, `zod` for Trakt row validation
- Vitest for parser, planner, and executor tests

## Development

```bash
pnpm install
pnpm dev        # Vite on port 3000, bound to all interfaces
pnpm test
pnpm typecheck
pnpm build      # static site in dist/
pnpm preview
```

Open the dev server at **http://127.0.0.1:3000**, not at a LAN or Tailscale address. In development OAuth uses the atproto loopback client, and authorization servers only allow `http://127.0.0.1:<port>` as its redirect origin. The dev server still listens on all interfaces so it is reachable over Tailscale for layout checks, but sign-in only works from `127.0.0.1`.

## OAuth and deployment

`dist/` is a static site. It needs an SPA fallback for client routes (`/login`, `/oauth/callback`, `/about`); `vercel.json`, `netlify.toml`, `wrangler.jsonc`, and `public/_redirects` cover the common hosts.

The OAuth client is identified by `${origin}/oauth-client-metadata.json`, where `origin` is whatever origin serves the app at runtime. The build generates that metadata file for the deployment it is building for. It detects the origin from host environment variables (`RAILWAY_PUBLIC_DOMAIN`, `DEPLOY_PRIME_URL`, `URL`, `CF_PAGES_URL`, `VERCEL_PROJECT_PRODUCTION_URL`) or `public/CNAME`, and accepts `APP_ORIGIN` as an explicit override. On Railway, `RAILWAY_PUBLIC_DOMAIN` is used automatically. The app bundle itself has no configured importer origin and never links back to the importer.

The requested scope is least-privilege: `atproto`, create access to `social.popfeed.feed.list`, `.log`, `.review`, and `.note`, and create plus update access to `.listItem`. No blob upload, delete, or Bluesky posting permission is requested.

## Privacy

- The Trakt ZIP is read in memory in this browser tab and never uploaded or persisted.
- The only network calls are OAuth calls to your provider, public handle/profile lookup through `public.api.bsky.app`, reads of your own Popfeed collections (lists, list items, logs, reviews, notes) from your PDS, and writes to your PDS after you approve.
- OAuth tokens are stored by `@atcute/oauth-browser-client` in this browser's IndexedDB. Signing out removes the stored session.

## License

MIT
