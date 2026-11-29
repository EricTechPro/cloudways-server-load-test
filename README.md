# $20 Server Load Test Report

**Tech stack:** Node.js · Express · SQLite · k6 · Cloudways ($20 Starter)

## What is this?

A small social app on a $20 server, plus a script that sends fake users at it.
We keep adding users until the server gets too slow. That number is the answer.

## What can the app do?

Six actions, like a mini Twitter:

- **Read the feed** (`GET /feed`): 20 newest posts
- **Open a post** (`GET /posts/:id`): the post and who liked it
- **Write a post** (`POST /posts`): returns the new post id
- **Like a post** (`POST /posts/:id/like`): returns `liked: true`
- **Ask AI** (`POST /ai/summary`): fake, takes 1–2 s on purpose
- **Pay $20** (`POST /checkout`): fake, no real money

Example answer from **Open a post**:

```json
{"post": {"id": 42, "handle": "user43", "body": "shipped a fix", "like_count": 2},
 "likers": [{"handle": "user14466"}, {"handle": "user27216"}]}
```

## What's in the database?

| Table | Stores |
|---|---|
| `users` | 50,000 fake users |
| `posts` | 500,000 posts |
| `likes` | about 2 million likes |
| `orders` | fake payments |

## How does a fake user behave?

Like a person scrolling on their phone:

```text
repeat:
    open the feed                 then read for 3–7 s
    open a random post            then read for 3–8 s
    roll dice:  like 15% · post 2% · AI 5% · pay 1%
    rest for 5–15 s
```

Waits and choices are random, so 1,000 users don't all click at once.
Roughly, **1,000 users ≈ 100 requests per second**.

## How do I run it?

You need [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and Node 24 on your laptop. k6 always runs on your laptop, never on the server.

```bash
# 1. Get the code and make 10,000 fake logins (one time)
git clone https://github.com/EricTechPro/cloudways-server-load-test.git
cd cloudways-server-load-test
npm ci
npm run tokens

# 2. Point it at your server
#    (Cloudways: open your app → Overview → Application Domain)
export BASE_URL=https://your-app-url

# 3. Quick check: 1 user for about 40 seconds. Should say "pass":true
HOLD=30s RAMP=10s LABEL=smoke bash scripts/step-up.sh 1

# 4. The real test: 100 users up to 10,000
LABEL=uncached bash scripts/step-up.sh 100 500 1000 2000 4000 6000 8000 10000
```

Want only some steps? List just those numbers, for example `bash scripts/step-up.sh 2000 3000`.

**How long:** each step takes about 4.5 minutes, plus a 1-minute rest between steps. All 8 steps take up to about 43 minutes.
**Login tokens:** each fake user gets its own. There are 10,000 by default. For more, run `TOKENS=12000 npm run tokens`.

### Or let an AI agent run it

Paste this into Claude Code (or a similar coding agent) from the project folder:

```text
Run the load test in this repo against https://your-app-url.
1. Run npm ci and npm run tokens if k6/tokens.json is missing.
2. Check https://your-app-url/health shows "seeding":false.
3. Run the 1-user smoke test from the README. Stop if it doesn't pass.
4. Run the full test from the README with LABEL=uncached.
5. Show me a table of every step from results/uncached/: users, requests/s,
   p95, p99, errors, pass or fail. Tell me the last step that passed.
```

## What happens during a run?

For every step you give it, the script does this automatically:

```text
for each step (100, 500, 1000, ...):
    rest 1 minute               let the server settle after the last step
                                (skipped before the first step)
    check /health               is the server up and done loading?
                                not ready after 5 minutes → stop

    run k6 for this step        add users for 1 min, hold 3 min, finish 20 s
                                k6 times every single request

    grade the step              p95, p99 and errors against the 3 checks
    save the result             results/<label>/users-<count>.json

    passed?   → go to next step
    failed?   → stop. The step before this one is your limit
    0 requests sent → counts as a fail, so a broken connection can't pass
```

It does not restart the server between steps. It rests and checks `/health` instead.
Change the rest with `REST=120` (seconds), or skip it with `REST=0`.

## How do I know it passed?

Every step ends with a simple **pass** or **fail**.

### First, what are p95 and p99?

k6 times every request. Picture 100 requests lined up from fastest to slowest:

```text
fastest                                              slowest
  #1 ......... #50 ............. #95 ...... #99 ...... #100
               typical           p95        p99
```

- **p95** is how long request #95 took. So 95 out of 100 were at least that fast.
- **p99** is how long request #99 took. Only 1 in 100 was slower.

We don't use the average because it hides the slow ones.
If 99 requests take 0.1 s and one takes 30 s, the average still looks fine at 0.4 s.

### The three checks

A step is like an exam with three subjects. **Pass all three, the step passes. Fail any one, it fails.**

| Check | Passes if | In plain words |
|---|---|---|
| Fast for most people (p95) | under 0.5 s | 95 out of 100 requests answer within half a second |
| Fast for almost everyone (p99) | under 1 s | Even the unlucky 99th request answers within 1 second |
| Almost nothing breaks | under 1% errors | Fewer than 1 in 100 requests return an error |

Only the normal actions count: feed, open post, like, write post.
The fake AI and fake payment are slow on purpose, so they're left out of these checks.

### Example

| Users | p95 | p99 | Errors | Result |
|---|---|---|---|---|
| 2,000 | 0.30 s ✅ | 0.80 s ✅ | 0.2% ✅ | **pass** |
| 4,000 | 0.45 s ✅ | 1.40 s ❌ | 0% ✅ | **fail** (p99 too slow) |

The last step that passed is the answer: **2,000 users**.

## Where are the results?

Each step prints one line in the terminal and saves it to `results/<label>/users-<count>.json`:

```json
{"users":2000, "rps":210, "requests":56000, "median_ms":95, "p95_ms":300, "p99_ms":800, "failed_pct":0.2, "pass":true}
```

| Field | Means |
|---|---|
| `users` | Fake users online at once |
| `rps` | Requests per second the server handled |
| `requests` | Total requests sent in this step |
| `median_ms`, `p95_ms`, `p99_ms` | Wait times in milliseconds (1,000 ms = 1 s) |
| `failed_pct` | Percent of requests that errored |
| `pass` | `true` if all three checks passed |

A step with zero requests counts as a fail, so a broken connection can't look like a pass.

---

<p align="center"><sub>By Eric Tech · <a href="https://www.skool.com/erictech">Join the community</a></sub></p>
