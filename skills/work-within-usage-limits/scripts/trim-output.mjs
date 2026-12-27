#!/usr/bin/env node
// Runs a command, prints a shortened version of its output, and exits with the
// command's own exit code.
//   node trim-output.mjs -- npm test
//   node trim-output.mjs -c "npm run build && npm test"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { trim } from './trim-core.mjs';

const args = process.argv.slice(2);
const viaShell = args[0] === '-c' && args.length === 2;
if (!viaShell && !(args[0] === '--' && args.length > 1)) {
  console.error('Usage: trim-output.mjs -- <command> [arguments]\n       trim-output.mjs -c "<command line>"');
  process.exit(2);
}
const quote = a => /^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`;
const command = viaShell ? args[1] : args.slice(1).map(quote).join(' ');

const stdio = ['inherit', 'pipe', 'pipe'];
// On Windows, npm, npx and similar programs are .cmd files, which only start through the shell.
const isCmdFile = process.platform === 'win32' && /^[\w.-]+$/.test(args[1])
  && (process.env.PATH ?? '').split(path.delimiter).some(d => d && fs.existsSync(path.join(d, `${args[1]}.cmd`)))
  && !(process.env.PATH ?? '').split(path.delimiter).some(d => d && fs.existsSync(path.join(d, `${args[1]}.exe`)));
const winQuote = a => /^[\w@+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`;
const child = viaShell ? spawn(command, { shell: true, stdio })
  : isCmdFile ? spawn(args.slice(1).map(winQuote).join(' '), { shell: true, stdio })
    : spawn(args[1], args.slice(2), { stdio });
const chunks = [];
child.stdout.on('data', d => chunks.push(d));
child.stderr.on('data', d => chunks.push(d));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));

let done = false;
const finish = (code, text) => {
  if (done) return;
  done = true;
  let out = text;
  try { out = trim(command, text)?.text ?? text; } catch { /* print it all */ }
  if (code && out !== text) out += `\n[exit code ${code}]`;
  process.exitCode = code;
  process.stdout.write(out.endsWith('\n') || !out ? out : `${out}\n`);
};
child.on('error', e => finish(e.code === 'ENOENT' ? 127 : 126, `${Buffer.concat(chunks)}${e.message}\n`));
child.on('close', (code, signal) => finish(code ?? 128 + (os.constants.signals[signal] ?? 0), Buffer.concat(chunks).toString('utf8')));
