#!/usr/bin/env node
// scripts/check-bundle-secrets.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath: đúng cả với đường dẫn Windows có dấu cách/ký tự bị mã hóa trong URL.
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
// hustalo-server: đọc .env của backend để biết giá trị secret cần quét trong bundle.
const serverDir = process.env.HUSTALO_SERVER_DIR ?? join(root, '..', 'hustalo-server');
const parseEnvFile = (p) =>
  existsSync(p)
    ? Object.fromEntries(
        readFileSync(p, 'utf8')
          .split(/\r?\n/)
          .filter((l) => /^[A-Z0-9_]+=/.test(l))
          .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
      )
    : {};

const serverEnv = { ...parseEnvFile(join(serverDir, '.env')), ...process.env };
const secrets = [];
for (const name of ['JWT_ACCESS_SECRET', 'TURN_SECRET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY']) {
  if ((serverEnv[name] ?? '').length >= 8) secrets.push([name, serverEnv[name]]);
}
const mongoPass = /^mongodb(?:\+srv)?:\/\/[^:]*:([^@]+)@/.exec(serverEnv.MONGODB_URI ?? '')?.[1];
if (mongoPass && mongoPass.length >= 8) secrets.push(['MONGODB_URI(password)', mongoPass]);

let failed = false;
const forbiddenName = /SECRET|PASSWORD|CREDENTIAL|PRIVATE|JWT|AWS_|TURN_/i;
const clientEnvNames = [
  ...['.env', '.env.local', '.env.production', '.env.production.local'].flatMap((f) =>
    Object.keys(parseEnvFile(join(root, f))),
  ),
  ...Object.keys(process.env),
];
for (const name of new Set(clientEnvNames)) {
  if (name.startsWith('VITE_') && forbiddenName.test(name)) {
    console.error(`[bundle-secrets] Biến client bị cấm: ${name}`);
    failed = true;
  }
}

if (!existsSync(dist)) {
  console.error('[bundle-secrets] Chưa build client (dist/ không tồn tại)');
  process.exit(1);
}
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
for (const file of walk(dist)) {
  const content = readFileSync(file, 'latin1');
  for (const [name, value] of secrets) {
    if (content.includes(value)) {
      console.error(`[bundle-secrets] Giá trị của ${name} xuất hiện trong ${file}`);
      failed = true;
    }
  }
}
if (failed) process.exit(1);
console.log(`[bundle-secrets] OK — đã quét ${secrets.length} giá trị bí mật`);
