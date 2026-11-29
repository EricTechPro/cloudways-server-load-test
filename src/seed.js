// Fills the database: 50,000 users, 500,000 posts, about 2 million likes.
// Same size as the reference video, so the database does real work.
// Safe to run twice: it builds a temp file, then swaps it in at the end.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || './data';
const USERS = Number(process.env.SEED_USERS || 50_000);
const POSTS = Number(process.env.SEED_POSTS || 500_000);
const LIKES = Number(process.env.SEED_LIKES || 2_000_000);

export function dbPath() {
  return path.join(DATA_DIR, 'app.db');
}

const WORDS = ('ship build server deploy node app test bug fix cache query users load scale ' +
  'latency code agent prompt repo commit feature launch traffic deploying tonight finally works').split(' ');

function text(i) {
  let out = '';
  for (let n = 0; n < 18; n++) out += WORDS[(i * 7 + n * 13) % WORDS.length] + ' ';
  return out.trim();
}

export function seed() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = dbPath() + '.tmp';
  for (const f of [tmp, tmp + '-wal', tmp + '-shm']) fs.rmSync(f, { force: true });

  const started = Date.now();
  const db = new DatabaseSync(tmp);
  db.exec(`
    PRAGMA journal_mode = OFF;
    PRAGMA synchronous = OFF;
    PRAGMA cache_size = -256000;
    CREATE TABLE users (id INTEGER PRIMARY KEY, handle TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE posts (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      like_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE likes (
      user_id INTEGER NOT NULL,
      post_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, post_id)
    ) WITHOUT ROWID;
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  const now = Date.now();
  db.exec('BEGIN');
  const addUser = db.prepare('INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)');
  for (let i = 1; i <= USERS; i++) addUser.run(i, `user${i}`, now - i * 1000);

  const addPost = db.prepare('INSERT INTO posts (id, user_id, body, created_at) VALUES (?, ?, ?, ?)');
  for (let i = 1; i <= POSTS; i++) {
    addPost.run(i, (i % USERS) + 1, text(i), now - (POSTS - i) * 1000);
  }

  // Likes lean toward newer posts, like a real feed.
  const addLike = db.prepare('INSERT OR IGNORE INTO likes (user_id, post_id, created_at) VALUES (?, ?, ?)');
  const next = (max) => Math.floor(Math.random() * max) + 1;
  for (let i = 0; i < LIKES; i++) {
    const u = next(USERS);
    const r = next(POSTS);
    const p = POSTS - Math.floor((r * r) / POSTS);
    addLike.run(u, Math.max(1, p), now - i);
  }
  db.exec('COMMIT');

  db.exec(`
    CREATE INDEX idx_likes_post ON likes (post_id);
    UPDATE posts SET like_count = counts.c
      FROM (SELECT post_id, COUNT(*) AS c FROM likes GROUP BY post_id) AS counts
      WHERE posts.id = counts.post_id;
    CREATE INDEX idx_posts_created ON posts (created_at DESC);
    CREATE INDEX idx_posts_user ON posts (user_id, created_at DESC);
  `);
  db.close();

  fs.renameSync(tmp, dbPath());
  const mb = Math.round(fs.statSync(dbPath()).size / 1024 / 1024);
  console.log(`seed done: ${USERS} users, ${POSTS} posts, ${mb} MB, ${Math.round((Date.now() - started) / 1000)}s`);
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) seed();
