#!/usr/bin/env node
import { start } from '../src/index.js';

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
