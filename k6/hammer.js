// The flat-out test: hits one endpoint at a fixed speed with no waiting.
// It finds the most requests a second the server can take. The reference video did the same.
//
// Run: k6 run -e BASE_URL=http://localhost:3000 -e RATE=500 k6/hammer.js
import http from 'k6/http';
import { SharedArray } from 'k6/data';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';
const RATE = Number(__ENV.RATE || 200);
const DURATION = __ENV.DURATION || '30s';
const OUT = __ENV.OUT || `results/hammer-${RATE}.json`;

const tokens = new SharedArray('tokens', () => JSON.parse(open('./tokens.json')));

export const options = {
  scenarios: {
    hammer: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.min(RATE, 2000),
      maxVUs: 4000,
    },
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: true,
};

export default function () {
  http.get(`${BASE}/feed`, {
    headers: { Authorization: `Bearer ${tokens[__VU % tokens.length]}` },
  });
}

export function handleSummary(data) {
  const m = data.metrics;
  const d = m.http_req_duration?.values || {};
  const row = {
    asked_rps: RATE,
    got_rps: Math.round((m.http_reqs?.values?.rate || 0) * 10) / 10,
    median_ms: Math.round((d.med || 0) * 10) / 10,
    p95_ms: Math.round((d['p(95)'] || 0) * 10) / 10,
    p99_ms: Math.round((d['p(99)'] || 0) * 10) / 10,
    failed_pct: Math.round((m.http_req_failed?.values?.rate || 0) * 10000) / 100,
    dropped: m.dropped_iterations?.values?.count || 0,
  };
  return { [OUT]: JSON.stringify(row), stdout: JSON.stringify(row) + '\n' };
}
