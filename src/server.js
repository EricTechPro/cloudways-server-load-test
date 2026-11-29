// A tiny social app. One Node process, one SQLite file, nothing else.
//
// Four endpoints copy the reference video: feed, open a post, like, create.
// Two more are Eric's add-on from the call: a mock payment and a mock Gemini call.
// The mocks only wait. They use no CPU, and they spend no real money.
//
// Settings (all optional):
//   PORT            port to listen on (the host usually sets this)
//   JWT_SECRET      must match the one used to make the k6 tokens
//   DATA_DIR        where the SQLite file lives (default ./data)
//   FEED_CACHE_MS   0 = no cache. 1000 = keep the feed in memory for 1 second.
import express from 'express';
import jwt from 'jsonwebtoken';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { dbPath } from './seed.js';

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'load-test-only-not-a-real-secret';
const FEED_CACHE_MS = Number(process.env.FEED_CACHE_MS || 0);

let db = null;
let q = null;
let seeding = false;

function openDb() {
  db = new DatabaseSync(dbPath());
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA cache_size = -64000;
    PRAGMA temp_store = MEMORY;
  `);
  q = {
    feed: db.prepare(`
      SELECT p.id, p.body, p.like_count, p.created_at, u.handle
      FROM posts p JOIN users u ON u.id = p.user_id
      ORDER BY p.created_at DESC LIMIT 20`),
    post: db.prepare(`
      SELECT p.id, p.body, p.like_count, p.created_at, u.handle
      FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?`),
    likers: db.prepare(`
      SELECT u.handle FROM likes l JOIN users u ON u.id = l.user_id
      WHERE l.post_id = ? LIMIT 10`),
    like: db.prepare('INSERT OR IGNORE INTO likes (user_id, post_id, created_at) VALUES (?, ?, ?)'),
    bump: db.prepare('UPDATE posts SET like_count = like_count + 1 WHERE id = ?'),
    create: db.prepare('INSERT INTO posts (user_id, body, created_at) VALUES (?, ?, ?)'),
    order: db.prepare('INSERT INTO orders (user_id, amount_cents, created_at) VALUES (?, ?, ?)'),
  };
}

// Seed in the background so the port opens at once and the host sees a live app.
function prepareDb() {
  if (fs.existsSync(dbPath())) return openDb();
  seeding = true;
  const worker = new Worker(fileURLToPath(new URL('./seed-worker.js', import.meta.url)));
  worker.on('exit', () => {
    seeding = false;
    if (fs.existsSync(dbPath())) openDb();
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const between = (a, b) => a + Math.random() * (b - a);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: Boolean(q), seeding, feedCacheMs: FEED_CACHE_MS });
});

// Plain-page hello, so a browser check shows the app is up.
app.get('/', (_req, res) => {
  res.type('text').send('Load test app is running. Check /health');
});

app.use((_req, res, next) => {
  if (!q) return res.status(503).json({ error: 'database still loading' });
  next();
});

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  try {
    req.userId = jwt.verify(header.slice(7), JWT_SECRET).sub;
    next();
  } catch {
    res.status(401).json({ error: 'bad token' });
  }
}

let cached = null;
let cachedAt = 0;

app.get('/feed', auth, (_req, res) => {
  if (FEED_CACHE_MS > 0 && cached && Date.now() - cachedAt < FEED_CACHE_MS) {
    return res.type('json').send(cached);
  }
  const body = JSON.stringify({ posts: q.feed.all() });
  if (FEED_CACHE_MS > 0) {
    cached = body;
    cachedAt = Date.now();
  }
  res.type('json').send(body);
});

app.get('/posts/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  const post = q.post.get(id);
  if (!post) return res.status(404).json({ error: 'no such post' });
  res.json({ post, likers: q.likers.all(id) });
});

app.post('/posts/:id/like', auth, (req, res) => {
  const id = Number(req.params.id);
  const result = q.like.run(req.userId, id, Date.now());
  if (result.changes > 0) q.bump.run(id);
  res.json({ liked: true });
});

app.post('/posts', auth, (req, res) => {
  const body = String(req.body?.body || '').slice(0, 280);
  if (!body) return res.status(400).json({ error: 'empty post' });
  const result = q.create.run(req.userId, body, Date.now());
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

// Mock payment: waits like a call to a card company, then saves an order.
app.post('/checkout', auth, async (req, res) => {
  await wait(between(150, 350));
  q.order.run(req.userId, 2000, Date.now());
  res.json({ paid: true, mock: true });
});

// Mock Gemini: waits like a model answering. No real AI call and no bill.
app.post('/ai/summary', auth, async (_req, res) => {
  await wait(between(800, 2000));
  res.json({ summary: 'A short summary of your feed would go here.', mock: true });
});

prepareDb();
app.listen(PORT, () => console.log(`listening on ${PORT}, feed cache ${FEED_CACHE_MS} ms`));
