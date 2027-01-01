import { spawn } from 'node:child_process';

export class CommandError extends Error {
  constructor(cmd, code, output) {
    super(output.trim().split('\n').slice(-3).join(' ').slice(0, 600) || `${cmd} exited with ${code}`);
    this.code = code;
    this.output = output;
  }
}

/** Run a program (no shell). Resolves { stdout, output }; rejects with its last lines of output. */
export function run(cmd, args, { signal, timeoutMs = 10 * 60_000, env = {}, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const limit = AbortSignal.timeout(timeoutMs);
    const child = spawn(cmd, args, {
      cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], killSignal: 'SIGKILL',
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    let stdout = '';
    let output = '';
    child.stdout.on('data', (d) => {
      stdout += d;
      output += d;
    });
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (err) => reject(limit.aborted ? new Error(`${cmd} took too long`) : err));
    child.on('close', (code) => (code === 0 ? resolve({ stdout, output }) : reject(new CommandError(cmd, code, output))));
  });
}
