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

```bash
export BASE_URL=https://your-app-url
bash scripts/step-up.sh 100 500 1000 2000 4000 6000 8000 10000
```

- Want one step only? `bash scripts/step-up.sh 2000`
- Want a 1-minute check first? `HOLD=30s RAMP=10s bash scripts/step-up.sh 1`

Each step takes about 4.5 minutes, so all 8 steps take up to about 36 minutes.
The script **stops at the first fail**. Each fake user gets its own login token. There are 10,000 by default; for more, run `TOKENS=12000 npm run tokens`.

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
