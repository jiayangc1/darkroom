# Media Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Darkroom makes one chess edit a day, renders it, and schedules it on YouTube, all managed from the dashboard.

**Architecture:** The server owns the schedule, state and posting. A new `maker/` workspace on Proxmox polls it for
tasks (make, check, song, topup) the same way the render worker does. Renders use the existing job queue.

**Tech Stack:** Existing stack, plus Remotion and the Claude Code CLI in `maker/` only. Python tools from the chess skill.

**Spec:** `docs/superpowers/specs/2027-01-01-media-engine-design.md`

## Global Constraints

- No automated tests (owner's standing rule). Each task is checked with lint, a build, or by producing its real output.
- Never commit sound effects, songs, tokens or keys. The repo is public.
- Engine endpoints are for `ADMIN_CLERK_USER_IDS` only. The render API, MCP and billing behave as before.
- One run per show per local day. Start 08:00, post 12:00, late window 6 hours, song reuse after 30 days,
  top-up below 10 songs, 3 attempts per task, 5 mates tried per run.
- New shows start switched off and in rehearsal (uploads stay private, no publish time).
- Commits are semantic, with no AI attribution.

## Review Focus

- Server dies during a YouTube upload: the saved upload session is queried first, so no duplicate is posted.
- Show switched on after today's start time: nothing is made until tomorrow.
- Skip or Remake pressed while the maker, renderer or upload is mid-way: late results for the old take are ignored.
- Clock changes: times are resolved in the show's timezone by Postgres, never by adding 24 hours.
- Google login revoked or expired: the run is held, the channel shows Reconnect, and a notification goes out.

## Decisions that refine the spec

- The maker sends its bundle to `/maker`, and the server creates the render job itself. The maker then needs one
  credential instead of two. Jobs belong to an automatically created `internal` account named `engine`.
- Steps are a jsonb column on `runs`, not a `run_steps` table. Used songs and mates go in `show_history`.
- A videos made with "Make one now" waits for approval and has no slot; approving it posts it straight away.
- "Edit words" changes the YouTube title and description. On-screen words need a remake.

## States

`runs.state`: `making → rendering → checking → ready → posting → scheduled → posted`, plus `held`, `failed`, `skipped`.
In rehearsal the last state is `rehearsed`. Each remake increments `runs.take`; maker tasks carry the take they belong to.

### Task 1: Chess engine as a Remotion bundle

**Files:** Create `maker/package.json`, `maker/chess/engine/*` (from the skill, no `sfx`), `maker/chess/scripts/*.py`,
`maker/chess/references/famous.json`, `maker/chess/remotion/{index.jsx,Edit.jsx}`, `maker/chess/build-bundle.js`.
Modify root `package.json` workspaces, `.gitignore`, `worker/src/child/render.js`, both npm-ci stages in `server/Dockerfile`.

**Produces:** composition `ChessEdit`, reading `public/job/{edit.json,eq.json,mix.wav}`; built to `maker/chess/bundle/`.
Render options `jpegQuality` and `colorSpace`, honoured by the worker and set only by the server's own jobs.

- [ ] Vendor engine and scripts. Paths come from `CHESS_CACHE`, `CHESS_STATE`, `CHESS_SFX`.
- [ ] Composition calls `renderFrame(frame, 9)` under `delayRender`; length is `round(T.end * B * 60)` frames.
- [ ] Render a real edit and look at key frames against the original renderer. Commit.

### Task 2: Engine tables and scheduler

**Files:** Create `server/migrations/004_media_engine.sql`, `server/src/engine/{repo,scheduler,tasks,notify,secrets}.js`.
Modify `server/src/{config,sweeper,index,admin}.js`.

**Produces:** tables `shows, songs, runs, show_history, maker_tasks, makers, channels, posts, oauth_states`;
`startEngine(): stop`; `createRun(c, show, {kind, localDate, postAt})`; `remakeRun(id)`; `skipRun(id)`; `approveRun(id)`;
`encrypt(text)`, `decrypt(blob)` (AES-256-GCM, key from `ENGINE_SECRET`).

- [ ] Partial unique index on `runs (show_id, local_date) WHERE kind = 'daily'`.
- [ ] Scheduler loop: due runs, finished renders, expired maker leases, song top-up, posting, confirmation.
- [ ] Output cleanup skips jobs whose run is not finished. Admin command `maker:register <name> <sha256>`. Commit.

### Task 3: Maker API and maker

**Files:** Create `server/src/routes/maker.js`, `maker/bin/darkroom-maker.js`,
`maker/src/{config,api,index,exec,claude}.js`, `maker/src/shows/chess.js`, `maker/.env.example`, `maker/linux/setup.sh`.

**Produces:** `POST /maker/claim`, `POST /maker/tasks/:id/progress {step,state,detail}`, `PUT /maker/tasks/:id/bundle`,
`POST /maker/tasks/:id/complete {result}`, `POST /maker/tasks/:id/fail {message,retryable}`. Tokens start with `drm_`.

- [ ] Make: song, mate (up to 5), words (Claude, then template), plan, bundle upload. Finished steps are kept on disk.
- [ ] Check: duration, 1080x1920, loudness, peak, then Claude on a contact sheet. Returns `{ok, problems, poster}`.
- [ ] Song and top-up tasks. Run it for real, ending in a finished video with no posting. Commit.

### Task 4: YouTube

**Files:** Create `server/src/engine/youtube.js`, `server/src/routes/oauth.js`.

**Produces:** `authUrl()`, `connect(code)`, `publishRun(run)`, `removeVideo(post)`, `updateWords(post, words)`, `confirm(post)`.

- [ ] Save the resumable session URI before sending bytes; on retry, query it, then look for the run's tag on the channel.
- [ ] `publishAt` with `private` when the slot is ahead; public when late within 6 hours; held after that.
- [ ] `invalid_grant` marks the channel for reconnecting and holds the run. Commit.

### Task 5: Dashboard

**Files:** Create `server/src/routes/engine-api.js`, `web/src/pages/engine/{Today,Videos,Show,Songs,Channels}.jsx`,
`web/src/components/engine/*`. Modify `web/src/App.jsx`, `web/src/components/Layout.jsx`, CSP in `server/src/index.js`.

- [ ] Endpoints under `/api/engine`, admin only. Admins land on Today; `/app/jobs` holds the old Jobs page for everyone.
- [ ] Five pages as sketched in the spec, usable on a phone. Lint and build. Commit.

### Task 6: Go live (with the owner)

- [ ] README, env examples. Owner supplies the Google OAuth client and a `claude setup-token` login.
- [ ] Deploy the server, update the Mac worker, create the Proxmox container, import the three past edits.
- [ ] One rehearsal run end to end. Owner watches it, then turns rehearsal off.
