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
bash scripts/step-up.sh 100 500 1000 2000 4000 6000 8000
```

- Want one step only? `bash scripts/step-up.sh 2000`
- Want a 1-minute check first? `HOLD=30s RAMP=10s bash scripts/step-up.sh 1`

Each step takes about 4.5 minutes. The script **stops at the first fail**.

## How do I know it passed?

Think of a step as an exam with **three subjects**. Fail one, fail the exam.

| Subject | Pass mark | Why |
|---|---|---|
| Speed | 95 in 100 requests under 0.5 s | Most people should feel no wait |
| Slowest users | 99 in 100 under 1 s | Even unlucky people wait under a second |
| Errors | fewer than 1 in 100 fail | Things almost never break |

Example:

- **2,000 users:** 0.3 s ✅ 0.8 s ✅ 0.2% ✅ → **pass**
- **4,000 users:** 0.45 s ✅ 1.4 s ❌ 0% ✅ → **fail**

So the answer would be **2,000 users**.

## Where are the results?

In the terminal, one line per step, and in `results/<label>/users-<count>.json`.

---

<p align="center"><sub>By Eric Tech · <a href="https://www.skool.com/erictech">Join the community</a></sub></p>
