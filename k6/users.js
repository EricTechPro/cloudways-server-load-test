// Each fake user acts like a person scrolling a social app:
// open the feed, read, open a random post, read, maybe like / post / AI / pay, rest, repeat.
//
// Pass rules (all three must hold):
//   p95 under 500 ms, p99 under 1 second, fewer than 1% of requests fail.
// The fake AI and fake payment are slow on purpose, so they sit outside those rules.
//
// Usually run through scripts/step-up.sh. Direct run:
//   k6 run -e BASE_URL=http://localhost:3000 -e USERS=1000 k6/users.js
//   MOCKS=0     leave out the fake AI and fake payment
//   HOLD=3m     how long to hold the full number of users
//   RAMP=1m     how long to add users
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';
const USERS = Number(__ENV.USERS || 100);
const HOLD = __ENV.HOLD || '3m';
const RAMP = __ENV.RAMP || '1m';
const MOCKS = (__ENV.MOCKS || '1') !== '0';
const OUT = __ENV.OUT || `results/users-${USERS}.json`;
const MAX_POST = 500_000;

const tokens = new SharedArray('tokens', () => JSON.parse(open('./tokens.json')));

export const options = {
  stages: [
    { duration: RAMP, target: USERS },
    { duration: HOLD, target: USERS },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    'http_req_duration{kind:core}': ['p(95)<500', 'p(99)<1000'],
    'http_req_failed{kind:core}': ['rate<0.01'],
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: true,
};

const between = (a, b) => a + Math.random() * (b - a);

export default function () {
  const token = tokens[(__VU - 1) % tokens.length];
  const params = (name, kind = 'core') => ({
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    tags: { name, kind },
  });

  const feed = http.get(`${BASE}/feed`, params('feed'));
  check(feed, { 'feed ok': (r) => r.status === 200 });
  sleep(between(3, 7));

  const id = 1 + Math.floor(Math.random() * MAX_POST);
  http.get(`${BASE}/posts/${id}`, params('post'));
  sleep(between(3, 8));

  if (Math.random() < 0.15) http.post(`${BASE}/posts/${id}/like`, null, params('like'));
  if (Math.random() < 0.02) {
    http.post(`${BASE}/posts`, JSON.stringify({ body: 'just shipped a thing' }), params('create'));
  }
  if (MOCKS && Math.random() < 0.05) http.post(`${BASE}/ai/summary`, null, params('ai', 'mock'));
  if (MOCKS && Math.random() < 0.01) http.post(`${BASE}/checkout`, null, params('checkout', 'mock'));

  sleep(between(5, 15));
}

export function handleSummary(data) {
  const m = data.metrics;
  const core = m['http_req_duration{kind:core}']?.values || {};
  const failed = m['http_req_failed{kind:core}']?.values?.rate ?? 0;
  const row = {
    users: USERS,
    rps: Math.round((m.http_reqs?.values?.rate || 0) * 10) / 10,
    requests: m.http_reqs?.values?.count || 0,
    median_ms: Math.round((core.med || 0) * 10) / 10,
    p95_ms: Math.round((core['p(95)'] || 0) * 10) / 10,
    p99_ms: Math.round((core['p(99)'] || 0) * 10) / 10,
    failed_pct: Math.round(failed * 10000) / 100,
  };
  row.pass = row.p95_ms < 500 && row.p99_ms < 1000 && row.failed_pct < 1;
  return { [OUT]: JSON.stringify(row), stdout: JSON.stringify(row) + '\n' };
}
