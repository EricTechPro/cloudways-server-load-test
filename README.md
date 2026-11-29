<div align="center">

<h1>How many users can a $20 server handle?</h1>

<p><strong>Run a social API. Add simulated users. Find its limit.</strong></p>

<p>Node.js · Express · SQLite · k6</p>

<p><a href="#quick-start">Quick start</a> · <a href="#architecture">Architecture</a> · <a href="#database-schema">Database</a> · <a href="#endpoints">Endpoints</a> · <a href="#load-test">Load test</a> · <a href="#deploy-on-cloudways">Deploy</a></p>

</div>

A small social API with **50,000 users, 500,000 posts and about 2 million likes**.
Test it without caching, turn on a one-second feed cache, then compare your results.
The AI and payment routes are mocks. No external accounts or API keys are needed.

## Quick start

Use **Node 24** (minimum 22.13) and [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/).
On a Mac, install k6 with `brew install k6`.

```bash
git clone https://github.com/EricTechPro/cloudways-server-load-test.git
cd cloudways-server-load-test
npm ci
npm run tokens
npm start
```

The app seeds its database in the background on first start.
Open [localhost:3000/health](http://localhost:3000/health) and wait for:

```json
{"ok":true,"seeding":false,"feedCacheMs":0}
```

The home page is a plain status message. This project is an API, with no frontend.

## Architecture

```mermaid
flowchart LR
    K["Your computer: k6"] --> E["Cloudflare Enterprise"]
    subgraph Cloudways["Cloudways Velocity"]
        E --> N["Nginx"]
        N --> A["Express API + JWT auth"]
        A --> D[("SQLite: app.db")]
        A --> C["Feed cache: Node memory"]
        W["Seed worker: first start"] --> D
    end
```

- **One Node.js process** serves the API. A worker thread creates the initial data.
- **One SQLite file** stores users, posts, likes and mock orders. The API uses WAL mode.
- **One optional cache** reuses the feed response for one second. Other routes still use SQLite.
- **k6 runs on another machine**, keeping traffic generation off the server being measured.

The diagram shows the cloud setup. Locally, k6 connects straight to Express.

## Database schema

```mermaid
erDiagram
    users ||--o{ posts : writes
    users ||--o{ likes : adds
    posts ||--o{ likes : receives
    users ||--o{ orders : places

    users {
        INTEGER id PK
        TEXT handle
        INTEGER created_at
    }
    posts {
        INTEGER id PK
        INTEGER user_id
        TEXT body
        INTEGER like_count
        INTEGER created_at
    }
    likes {
        INTEGER user_id PK
        INTEGER post_id PK
        INTEGER created_at
    }
    orders {
        INTEGER id PK
        INTEGER user_id
        INTEGER amount_cents
        INTEGER created_at
    }
```

| Table | Stores |
|---|---|
| `users` | Fake users and their handles. |
| `posts` | Post text, author and stored like count. |
| `likes` | One row per user/post pair. Both columns form the primary key. |
| `orders` | Mock $20 checkouts, stored as `2000` cents. Starts empty. |

Timestamps are Unix time in **milliseconds**. Relationships above are logical; the schema does not declare foreign-key constraints.
Indexes cover `posts(created_at DESC)`, `posts(user_id, created_at DESC)` and `likes(post_id)`.

Source: [src/seed.js](src/seed.js).

## Endpoints

`/` and `/health` are public. All six other routes require `Authorization: Bearer <token>`.
`npm run tokens` creates 10,000 demo tokens in `k6/tokens.json`, valid for 30 days.

| Method | Path | Request / response |
|---|---|---|
| GET | `/` | Plain status message. |
| GET | `/health` | `{ok, seeding, feedCacheMs}`. Wait for `ok: true` before testing. |
| GET | `/feed` | `{posts: [...]}` with the 20 newest posts. |
| GET | `/posts/:id` | `{post, likers}` with up to 10 liker handles. |
| POST | `/posts` | Send `{"body":"Hello"}`. Returns `201` and `{"id":...}`; text is capped at 280 characters. |
| POST | `/posts/:id/like` | No body. Returns `{"liked":true}`; repeated likes by the same user add no extra like. |
| POST | `/ai/summary` | No body. Returns `{summary, mock: true}` after 0.8–2 seconds. |
| POST | `/checkout` | No body. Saves a mock order and returns `{"paid":true,"mock":true}` after 0.15–0.35 seconds. |

Errors include `401` for invalid tokens, `404` for a missing post, `400` for empty post text and `503` while the database is loading.
The built-in signing secret is for this demo, not real user authentication.

Source: [src/server.js](src/server.js).

## Load test

Keep the app running. In a second terminal, from the project folder:

```bash
# Check one user first.
BASE_URL=http://localhost:3000 HOLD=30s RAMP=10s LABEL=smoke \
  bash scripts/step-up.sh 1

# Increase the number of users.
BASE_URL=http://localhost:3000 LABEL=uncached \
  bash scripts/step-up.sh 100 500 1000 2000 4000
```

For the cloud test, replace `BASE_URL` with your deployed domain. Run k6 on your computer, not the Cloudways server.
Each normal step takes about 4.5 minutes: one-minute ramp, three-minute hold, then ramp down.

### What a user does

Read the feed → wait 3–7 seconds → open a post → wait 3–8 seconds → optional actions → wait 5–15 seconds → repeat.

Optional actions: **15%** like, **2%** post, **5%** mock AI and **1%** mock checkout.
Set `MOCKS=0` to omit AI and checkout from a run.

### What counts as a pass

| Check | Limit |
|---|---|
| p95: 95% of core requests | Under 500 ms |
| p99: 99% of core requests | Under 1 second |
| Core request failures | Under 1% |

AI and checkout are excluded from those limits, but included in total request throughput.
These are **simulated sessions with pauses**, not that many requests per second or a guarantee for another app.

Results go to `results/<label>/users-<count>.json`: users, requests/second, request count, median, p95, p99, failure percentage and `pass`.
Check the JSON and confirm successful traffic: the shell script can hide k6's failure exit code, and an empty run can show `pass: true`.

### Compare caching

1. Record the baseline with `FEED_CACHE_MS=0`.
2. Restart the app with `FEED_CACHE_MS=1000`. Locally: `FEED_CACHE_MS=1000 npm start` after stopping the first process.
3. Repeat the same user levels with `LABEL=cached`. Keep every other setting the same.

Source: [k6/users.js](k6/users.js) and [scripts/step-up.sh](scripts/step-up.sh).

## Deploy on Cloudways

1. In Velocity, create an app on the **$20 Starter plan** and select this repository.
2. Choose **Express**, **Node 24**, build command `npm install` and start command `npm start`.
3. Add `DATA_DIR=/tmp/loadtest-data` and `FEED_CACHE_MS=0` under **Environment Variables**.
4. Deploy. Check `/health` for `ok: true` and `seeding: false`.
5. Add your own domain to activate Cloudflare Enterprise. Use the DNS records shown by Cloudways.

Keep **Cloudflare on** for the filmed test. If traffic gets `403`, `429` or a challenge, inspect Cloudflare security events with support before calling it the server's limit.
Keep any agreed rule exceptions the same across both runs. See the [domain guide](https://support.cloudways.com/en/articles/16160839-how-to-add-a-domain-to-your-application-on-cloudways-velocity) and [Cloudflare guide](https://support.cloudways.com/en/articles/16162066-manage-cloudflare-enterprise-on-cloudways-velocity).

`/tmp` holds disposable test data and may be cleared. Save your results locally, then delete the test server when filming is finished to avoid ongoing charges.

<details>
<summary><strong>Settings and files</strong></summary>

### App settings

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port; the host usually sets it. |
| `DATA_DIR` | `./data` | Folder containing `app.db`. |
| `FEED_CACHE_MS` | `0` | Feed cache lifetime; `1000` enables one second. |
| `JWT_SECRET` | Built-in demo secret | Use the same value on the server and when generating tokens. |

Export variables in your shell, or set them in the hosting dashboard. The app does not load `.env` automatically.
`npm run seed` rebuilds the fixture database; stop the app first. `SEED_USERS`, `SEED_POSTS` and `SEED_LIKES` adjust its size, but the supplied k6 workload expects post IDs up to 500,000.

### Files

| File | Job |
|---|---|
| [src/server.js](src/server.js) | Routes, authentication, queries and feed cache. |
| [src/seed.js](src/seed.js) | Tables, indexes and fake data. |
| [src/seed-worker.js](src/seed-worker.js) | Background seeding on first start. |
| [src/tokens.js](src/tokens.js) | Demo login tokens. |
| [k6/users.js](k6/users.js) | Simulated browsing sessions and pass rules. |
| [k6/hammer.js](k6/hammer.js) | Separate fixed-rate feed benchmark. |
| [scripts/step-up.sh](scripts/step-up.sh) | Run user levels and save results. |

</details>

---

<p align="center"><sub>By Eric Tech</sub></p>
