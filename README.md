# RSM4NEWS

Netflix-style bilingual (English / العربية) world news site. Static files on GitHub Pages,
headlines rebuilt from trusted public feeds by a scheduled GitHub Action.

## How it works

- `scripts/fetch-news.mjs` pulls the RSS feeds of BBC, Al Jazeera, France 24, Sky News,
  Sky News Arabia, DW and Bloomberg, normalises every story (title, summary, image, source,
  category, region, timestamp) and writes `data/news.json`.
- `.github/workflows/refresh.yml` runs that script on a 10-minute cron and commits the file
  when the stories changed. GitHub Pages redeploys on that commit. Be aware that GitHub
  throttles scheduled workflows on this account to a few runs a day, so this route alone is
  not minute-fresh.
- `index.html` + `assets/app.js` read the live endpoint every 60 seconds
  (`https://rsm4news.tahahalim100.workers.dev/news.json`, a Cloudflare Worker that pulls all
  seventeen feeds server-side and caches the result at the edge for 60 seconds), prepend
  anything new and show a toast with the count. If that endpoint is unreachable the page
  falls back to `data/news.json`, and then to the three feeds it can read cross-origin
  directly. No build step, no dependencies, no keys.
- The Worker source lives in `../rsm4news-worker/worker.js`; deploy it with
  `PUT /accounts/<account>/workers/scripts/rsm4news` (metadata `main_module: worker.js`).

## Failure behaviour

- A feed that fails (HTTP error, timeout, empty) is skipped; the rest still land in the file.
- If fewer than 20 stories come back in total, the script keeps the previous `news.json`
  untouched and exits 0, so the site keeps serving the last good set.
- If the site cannot reach `news.json` at all, it keeps what it already has on screen and shows
  a short "connection lost" line; it retries on the next 60-second tick.

## Live news API (optional)

`assets/app.js` has a `CONFIG` block at the top with `API_KEY` and `API_PROVIDER`
(`newsapi`, `gnews` or `mediastack`). Drop a key in and the site reads that API instead of
`data/news.json`; every item is normalised into the same shape, so nothing else changes.

## Local run

```bash
node scripts/fetch-news.mjs
python3 -m http.server 8080   # then open http://localhost:8080
```
