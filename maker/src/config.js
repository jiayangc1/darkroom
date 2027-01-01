import os from 'node:os';
import path from 'node:path';

const env = process.env;
const dataDir = env.DATA_DIR || path.join(os.homedir(), '.local/share/darkroom-maker');
const cacheDir = env.CHESS_CACHE || path.join(os.homedir(), '.cache/chess-edit'); // Python env and Stockfish

const config = {
  serverUrl: (env.SERVER_URL || 'http://localhost:3000').replace(/\/$/, ''),
  token: env.MAKER_TOKEN || '',
  model: env.CLAUDE_MODEL || 'claude-opus-5-6',
  claude: env.CLAUDE_BIN || 'claude',
  dataDir,
  cacheDir,
  python: env.PYTHON || path.join(cacheDir, 'venv/bin/python'),
  ytDlp: env.YT_DLP || path.join(cacheDir, 'venv/bin/yt-dlp'),
  sfxDir: env.CHESS_SFX || path.join(dataDir, 'sfx'), // private sound effects, never in the repo
  songsDir: path.join(dataDir, 'songs'),
  workDir: path.join(dataDir, 'work'),
};
export default config;
