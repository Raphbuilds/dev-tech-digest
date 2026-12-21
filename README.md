# Dev Tech Digest

A one-page, mobile-friendly digest of new AI and developer-tool YouTube videos.
It checks six configurable channels, summarizes videos using available English
captions or Gemini's official public-YouTube-video input when captions cannot
be retrieved, and publishes completed summaries newest first. Developers can
scan a TL;DR, key points and named tools, then open the source video.

## Architecture

```text
GitHub Actions (every 6 hours / manual run)
  -> YouTube channel RSS feeds (no YouTube API key or quota)
  -> public captions (youtube-transcript-api)
  -> Gemini video understanding fallback for public YouTube URLs
  -> validated Gemini summary (server-side API key)
  -> Supabase Postgres (unique video_id; service role only)
  -> Netlify Edge Function (server-rendered HTML) + Netlify Function (data API)
  -> responsive digest UI (search, topic/channel filters, YouTube links)
```

Channels live in [`channels.json`](./channels.json). Add or remove a channel by
changing that JSON list; the scheduled worker requires at least five valid
channel IDs. Initial feeds were checked against YouTube's public RSS endpoint.
Summarized video IDs are unique in Postgres, so reruns do not summarize them a
second time.

## Technology choices

- **Frontend:** semantic HTML, CSS and browser JavaScript; no build step or
  runtime frontend dependency. Subtle hero animations respect reduced-motion
  preferences.
- **Hosting/API:** Netlify static hosting and a small read-only Netlify
  Function. The function holds the Supabase public key server-side.
- **Database:** Supabase Postgres. Row-level security lets the public read only
  completed summaries; only the scheduled worker uses the service-role key.
- **Scheduler:** GitHub Actions at `17 */6 * * *` UTC, plus a manual
  `workflow_dispatch` run. The workflow has a 20-minute job limit.
- **Video discovery:** YouTube's public channel RSS feeds. `YOUTUBE_API_KEY` is
  not required and is not used.
- **Captions/LLM:** `youtube-transcript-api` retrieves public English
  transcripts; Gemini `gemini-2.5-flash` returns validated JSON. Keys stay in
  GitHub Actions secrets. Check current provider free-tier quotas and model
  availability before deployment; provider pricing and limits can change.

## AI summary and quality controls

The worker supplies the title, channel and a bounded transcript excerpt to
Gemini when public English captions are available. When caption retrieval is
blocked or unavailable, it passes the public YouTube URL to Gemini's video
understanding API. Both prompts treat source content as untrusted and instruct
the model not to invent tools, versions, benchmarks or releases. The worker
requires one sentence of TL;DR, 3–5 key points, explicitly named products, and
one controlled topic label. It validates the JSON shape and stores only
summaries that pass validation. This is a safeguard, not a guarantee; reviewers
should follow the linked video for important details.

## Limits and failure handling

- **RSS/network errors:** each channel is attempted independently. A failed
  feed is logged; other feeds continue. If every feed fails, the workflow
  exits unsuccessfully so GitHub Actions shows the failure.
- **No captions / blocked captions:** do not ask the model to guess from a
  title. Fall back to Gemini's documented public YouTube video input and
  summarize the video's audio and visuals. If that also fails, store a failed
  status and show no fabricated summary.
- **Video-model quota:** Gemini's free tier documents an eight-hour daily
  YouTube-video processing limit. The worker caps candidates per run and logs
  provider failures; check current model quotas before deployment.
- **Gemini 429:** defer reset-aware 429s without immediate retries; retry failures on later runs, allowing four attempts and a 24-hour cooldown once capped. Log the
  `failed` status and expose the issue in the workflow logs for a later retry.
- **Malformed/unsafe model output:** validate the required JSON fields, topic
  and 3–5 key points before publishing. Failed validation is not shown as a
  completed summary.
- **Quota or rate limits:** process a maximum of four candidates per run by
  default (configurable to 1–20 with the `MAX_VIDEOS_PER_RUN` Actions
  variable). Review GitHub Actions and Gemini quotas; do not assume the free
  tier is unlimited.
- **Duplicate runs:** database uniqueness on `video_id` and merge-upsert
  prevent duplicate rows. Already summarized records are skipped. Unavailable
  captions and failed summaries are retried up to four attempts.
- **Database / function errors:** the UI keeps a clear setup, empty, retry or
  unavailable state instead of failing blank. The public function never
  returns service-role credentials.
- **Freshness:** feeds can lag behind channel publication and Actions cron can
  start late. Use manual workflow dispatch to seed or refresh promptly.

## Environment variables and keys

Copy [`.env.example`](./.env.example) to `.env` for local worker testing. Never
commit `.env`, publish a service-role key, or put provider secrets in frontend
JavaScript.

### Netlify site environment

Set these under **Site configuration → Environment variables**, then redeploy
the site:

| Variable | Value | Exposure |
|---|---|---|
| `SUPABASE_URL` | Project URL, e.g. `https://<project-ref>.supabase.co` | Function runtime |
| `SUPABASE_ANON_KEY` | Supabase legacy `anon` key | Function runtime; public read access is still constrained by RLS |

### GitHub repository Actions secrets

Set under **Repository → Settings → Secrets and variables → Actions → New
repository secret**:

| Secret | Where to obtain it | Purpose |
|---|---|---|
| `SUPABASE_URL` | Supabase project API settings | Postgres REST endpoint |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase project API settings; legacy `service_role` key | Worker writes; server-only, never Netlify client code |
| `GEMINI_API_KEY` | Google AI Studio API keys | Transcript summarization |

Optional GitHub Actions **variables**:

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini text summary model |
| `GEMINI_VIDEO_MODEL` | `gemini-4-hydrogen` | Gemini model for public video fallback |
| `MAX_VIDEOS_PER_RUN` | `4` | Candidate cap, clamped to 1–20 |

YouTube RSS discovery uses no API key. The optional `YOUTUBE_API_KEY` in the
example file is reserved for a future YouTube Data API feature; the current
worker does not read it.

## Supabase setup

1. Create a dedicated Supabase project for this digest (do not reuse an
   unrelated production database).
2. In **SQL Editor**, run
   [`supabase/migrations/202612160001_digest.sql`](./supabase/migrations/202612160001_digest.sql).
3. Copy the project URL, anon key and service-role key into the matching
   Netlify/GitHub settings above. Never put the service-role key in the site.
4. The migration enables RLS, permits only public reads of `summarized` rows,
   and grants worker writes to `service_role`.

## Local setup

1. Install Python 3.12+ and `pip install -r requirements.txt`.
2. Run the migration in a dedicated Supabase project.
3. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `GEMINI_API_KEY` in
   your local shell. Optional: `GEMINI_MODEL`, `MAX_VIDEOS_PER_RUN`.
4. Run `python scripts/fetch_digest.py`.
5. Serve `public/` locally (for example `python -m http.server 8000 --directory public`).
   The deployed UI requires the Netlify Function; configure the function
   environment values before testing the live digest endpoint.

## Deploy and submit

1. Push this repository to a **public GitHub repository**. Configure the
   Actions secrets and variables above.
2. Run **Actions → Fetch and summarize developer videos → Run workflow** and
   inspect logs. Confirm summaries appear in the database before sharing.
3. Import the GitHub repository into Netlify. Set publish directory to
   `public`, functions directory to `netlify/functions`, and the two Netlify
   environment variables above. Netlify reads these settings from
   [`netlify.toml`](./netlify.toml).
4. Redeploy. Check the public digest URL, filters, source links, and mobile
   layout. Verify the scheduled workflow is enabled and succeeds again within
   the next six-hour interval.

The source is available in the [public GitHub repository](https://github.com/Raphbuilds/dev-tech-digest),
and the [live digest app](https://dev-tech-digest.netlify.app/) is deployed on Netlify.
Follow the setup steps above to deploy it to another account. Automatic fetching
depends on GitHub Actions secrets and third-party feed/model availability; see
[Limits and failure handling](#limits-and-failure-handling) for details.

## AI tools used

Copilot SDK in VS Code was used to scaffold the application, implement the
worker, SQL migration, Netlify function, responsive interface and setup
documentation. The source includes the model prompt, input limits, validation,
and known limitations so the implementation can be reviewed and explained.

## Assumptions and next steps

- Public English captions are a reasonable first content source; no-caption
  videos are deferred instead of guessed.
- Topics use a small controlled list to keep filtering useful.
- Next: add caption-language selection, partial-transcript quality markers,
  digest email opt-in, an admin-managed channel editor, and observable worker
  run history.
