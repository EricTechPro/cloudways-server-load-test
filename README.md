<div align="center">

<h1>$20 Server Test</h1>

<p><strong>How many users can a $20 server handle?</strong></p>

<p>Run a small social API, send fake users at it, find its limit.</p>

<p>
<img alt="Stack" src="https://img.shields.io/badge/Node.js%20%C2%B7%20Express%20%C2%B7%20SQLite-api-1f883d?style=flat-square">
<img alt="Load test" src="https://img.shields.io/badge/k6-load%20test-d97757?style=flat-square">
<img alt="Host" src="https://img.shields.io/badge/Cloudways-%2420%20Starter-0969da?style=flat-square">
</p>

<p>⭐ Star it · <a href="https://www.skool.com/erictech">Join the community →</a></p>

<p><a href="#how-it-works">How it works</a> · <a href="#endpoints">Endpoints</a> · <a href="#database">Database</a> · <a href="#the-load-test">Load test</a> · <a href="#how-you-know-it-passed">Pass rules</a> · <a href="#run-it">Run it</a></p>

</div>

## How it works

1. The **server** (Node.js + SQLite) runs on a $20 Cloudways server.
2. **k6** runs on your laptop and sends fake users at it.
3. Each step adds more users. You watch for the step where it breaks.
4. The biggest step that still passes is your answer.

## Endpoints

| Method | Path | What it does | Login? |
|---|---|---|---|
| GET | `/` | Status message | No |
| GET | `/health` | Is it ready? Wait for `"seeding":false` | No |
| GET | `/feed` | 20 newest posts | Yes |
| GET | `/posts/:id` | One post + up to 10 people who liked it | Yes |
| POST | `/posts` | Write a post (max 280 characters) | Yes |
| POST | `/posts/:id/like` | Like a post (once per user) | Yes |
| POST | `/ai/summary` | Fake AI reply, waits 0.8–2 s | Yes |
| POST | `/checkout` | Fake $20 payment, waits 0.15–0.35 s | Yes |

Login = a demo token. `npm run tokens` makes 10,000 of them.

## Database

One SQLite file, `app.db`. It fills itself on first start.

| Table | Key columns | Rows |
|---|---|---|
| `users` | `id`, `handle` | 50,000 |
| `posts` | `id`, `user_id`, `body`, `like_count` | 500,000 |
| `likes` | `user_id`, `post_id` | about 2 million |
| `orders` | `id`, `user_id`, `amount_cents` | starts empty |

## The load test

Each fake user loops like a real person:

| Step | Then wait |
|---|---|
| Open the feed | 3–7 s |
| Open a random post | 3–8 s |
| Maybe do an extra action (below) | 5–15 s |
| Start again | |

| Extra action | Chance |
|---|---|
| Like the post | 15% |
| Write a post | 2% |
| Fake AI reply | 5% |
| Fake checkout | 1% |

The test runs in steps. You pick the user counts, for example:

| Step | Users | Time |
|---|---|---|
| 1 | 100 | ~4.5 min |
| 2 | 500 | ~4.5 min |
| 3 | 1,000 | ~4.5 min |
| 4 | 2,000 | ~4.5 min |
| 5 | 4,000 | ~4.5 min |

Each step: 1 min ramp up, 3 min hold, 20 s ramp down.

## How you know it passed

| Rule | Limit |
|---|---|
| 95% of requests (p95) | faster than 500 ms |
| 99% of requests (p99) | faster than 1 s |
| Failed requests | under 1% |

- A step **passes** only if all three rules hold.
- The fake AI and checkout are slow on purpose, so they don't count toward the rules.
- Each step saves a result to `results/<label>/users-<count>.json` with `"pass": true` or `false`.
- Check the file has real traffic. An empty run can still say `pass: true`.

## Run it

Needs Node 24 and k6 (`brew install k6`).

**On your laptop:**

```bash
git clone https://github.com/EricTechPro/cloudways-server-load-test.git
cd cloudways-server-load-test
npm ci
npm run tokens
npm start
```

**Against your Cloudways server** (k6 always runs on your laptop):

```bash
# 1. Quick check with one user
BASE_URL=https://your-app-url HOLD=30s RAMP=10s LABEL=smoke bash scripts/step-up.sh 1

# 2. The real test
BASE_URL=https://your-app-url LABEL=uncached bash scripts/step-up.sh 100 500 1000 2000 4000
```

- Cloudways app: Express, Node 24, build `npm install`, start `npm start`.
- Set `DATA_DIR=/tmp/loadtest-data` and `FEED_CACHE_MS=0` on the server.
- If every request gets `401`, set the same `JWT_SECRET` on the server and your laptop, then run `npm run tokens` again.
- To try caching, set `FEED_CACHE_MS=1000` on the server and rerun with `LABEL=cached`.
- Delete the server when you're done to stop charges.

---

<p align="center"><sub>By Eric Tech</sub></p>
