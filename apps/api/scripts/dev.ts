/**
 * `pnpm dev` of the API (005, research R2): the HTTP server and the batch worker, both with
 * `--watch`, as two processes like in Compose, so development and production differ only in
 * `.env`. A process that exits (the worker without DATABASE_URL, for example) leaves the other
 * running; Ctrl-C stops both.
 */
import { spawn } from 'node:child_process';

const children = ['src/server.ts', 'src/batch/worker.ts'].map((entry) =>
  spawn(process.execPath, ['--watch', entry], { stdio: 'inherit' }),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    for (const child of children) child.kill(signal);
  });

let running = children.length;
for (const child of children)
  child.on('exit', () => {
    running -= 1;
    if (running === 0) process.exit(0);
  });
