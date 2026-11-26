import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3456);
const publicUrlFile = path.join(__dirname, '.public-url');

try { fs.unlinkSync(publicUrlFile); } catch {}

const serverProc = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
  stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT) },
});

console.log('  Opening public 4G/Wi-Fi HTTPS tunnel (over port 443)...');

const tunnelProc = spawn(
  'npx',
  [
    '-y',
    'cloudflared',
    'tunnel',
    '--url',
    `http://127.0.0.1:${PORT}`,
    '--protocol',
    'http2',
    '--no-autoupdate',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] }
);

let announced = false;
const handleChunk = (chunk) => {
  const text = chunk.toString();
  const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (match && !announced) {
    announced = true;
    const url = match[0];
    fs.writeFileSync(publicUrlFile, url, 'utf8');
    console.log(`\n  ============================================================`);
    console.log(`  PUBLIC 4G / WI-FI URL:  ${url}`);
    console.log(`  (Scan the QR code in the app from ANY phone on 4G or Wi-Fi!)`);
    console.log(`  ============================================================\n`);
  }
};

tunnelProc.stdout.on('data', handleChunk);
tunnelProc.stderr.on('data', handleChunk);

tunnelProc.on('close', () => {
  try { fs.unlinkSync(publicUrlFile); } catch {}
});

function cleanup() {
  try { fs.unlinkSync(publicUrlFile); } catch {}
  try { tunnelProc.kill(); } catch {}
  try { serverProc.kill(); } catch {}
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
