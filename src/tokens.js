// Makes one signed login token for each test user, so every virtual user
// is a different person, like the reference video. Run: npm run tokens
import jwt from 'jsonwebtoken';
import fs from 'node:fs';

const COUNT = Number(process.env.TOKENS || 10_000);
const SECRET = process.env.JWT_SECRET || 'load-test-only-not-a-real-secret';

const tokens = [];
for (let i = 1; i <= COUNT; i++) tokens.push(jwt.sign({ sub: i }, SECRET, { expiresIn: '30d' }));
fs.writeFileSync('k6/tokens.json', JSON.stringify(tokens));
console.log(`wrote ${COUNT} tokens to k6/tokens.json`);
