# Darkroom media engine: design

Status: waiting for owner approval. Covers project 1: the engine, the chess show, YouTube and the dashboard.
TikTok and Instagram are separate projects that follow it.

## Why

The owner wants Darkroom to run their own channel: every day it makes a new video, schedules it and posts
it, and they manage everything from a good-looking dashboard. It is for the owner's channel only.

## Goals

- A new chess edit every day with no manual work, started at 8:00 and posted at a set time.
- Rendering goes through Darkroom's existing job queue and Mac worker.
- Connect accounts, change settings, and preview, skip, remake or retry videos in the dashboard.
- Platform order: YouTube, then TikTok, then Instagram.
- A second kind of show can be added later without changing scheduling, posting or the dashboard shell.

## Non-goals

- Other users, teams, or selling the media engine.
- A video editor, or a visual builder for new kinds of show.
- Changes to the render API, MCP, credits or billing. They keep working as they do today.

## What would make this a failure

- Posting the same video twice, or two videos for one day.
- Posting a wrong chess line, or a visibly broken video.
- Stopping silently, so the owner finds out days later.

## Approaches considered

- **A. The Mac makes and renders.** Fewest machines, but everything depends on the Mac being on.
- **B. A home Proxmox server makes, the Mac only renders. Chosen by the owner.** Song and chess prep are
  independent of the Mac, and downloads come from a home connection, which YouTube is less likely to block
  than a datacenter. Costs one more machine to keep running. Rendering still needs the Mac.
- **C. A scheduled Claude session runs the skill.** Quickest, but least predictable and hard to control from
  a dashboard.

## How it fits together

    Darkroom server (Coolify)              maker (new container on Proxmox)
      schedule, settings, dashboard   <---   asks for work, outbound only
      run history, YouTube posting           song -> mate -> title -> plan -> bundle
             |                                          |
             +------ existing render queue <------------+
                            |
                      Mac worker renders -> mp4 on Bunny -> server checks and posts

The website, database and posting stay on the current server, so the dashboard URL does not change and
nothing at home is exposed to the internet.

### Maker

- New npm workspace `maker/`: a small Node poller that runs the chess Python tools. Linux container with
  2 cores, 2 GB RAM, about 20 GB disk. Needs ffmpeg, Python, Stockfish and yt-dlp. No Chrome or GPU.
- Authenticates like the render worker: a token stored as a hash, a lease on each run, and heartbeats. If it
  dies, the lease expires and the run resumes from its last finished step.
- Each kind of show is a module with named steps. Chess is the only one in this project.
- Creates render jobs through the normal API, using an account on the `internal` plan, so they are free.

### Chess show steps

1. **Song.** Take an unused ready song from the song list.
2. **Mate.** Find unused positions, then prove one with Stockfish. Only a VERIFIED line continues. If one
   fails, try the next, up to five.
3. **Words.** Claude (Claude Code on the owner's subscription, changed from the API at their request) writes the on-screen title, the YouTube title and the description from
   the verified line. Output is structured and length-checked. Earlier titles are passed in so it does not
   repeat them. If Claude can't be reached, a template is used so the day is not lost.
4. **Plan.** The existing `plan.py` and `audio.py` produce the edit and the sound mix.
5. **Render.** Put those files in a prebuilt Remotion bundle and submit it. The composition draws each frame
   by calling the chess engine's existing `renderFrame`, so the look carries over. 1080x1920 at 60 fps.
6. **Check.** Confirm length, size, loudness and peak. Claude looks at a contact sheet of key moments for
   cut-off pieces, covered action or blank frames. A failed check holds the video for the owner.

The used songs, positions, themes and titles move from the local history file into the database. The three
existing edits are imported so they are not repeated.

### Schedule and posting

- The server starts one run per show per local day. A unique key on show and date prevents a second one.
- Defaults: start 08:00, post 12:00, in the timezone of the browser that sets it up. Both are editable, as
  are the days of the week.
- Automatic posting is on by default. A switch makes every video wait for approval instead.
- Once a video passes its checks, it is uploaded to YouTube as private with `publishAt` set to the posting
  time. YouTube then publishes it, even if Darkroom is down at that moment.
- Skip or Remake before the posting time removes the scheduled upload from YouTube.
- If a video is late, it posts as soon as it is ready, up to six hours after the slot. After that it is held.
- The YouTube video id is saved as soon as the upload finishes. If an upload ends in an unknown state, the
  server looks for it on the channel before trying again, so a retry cannot post a duplicate.
- After the posting time, the server confirms the video is public and not rejected or blocked in any region.
- Videos waiting to be posted are exempt from the seven-day output cleanup.

### YouTube connection

- Google OAuth from the Channels page, with permission to upload and manage videos. The refresh token is
  encrypted in the database with a key from the environment.
- The owner creates the Google Cloud project once. Its consent screen must be set to production: in testing
  mode Google expires the login after seven days.
- Google's current docs say unaudited projects can publish publicly and allow 100 uploads a day by default.

### Songs

- The owner adds songs by name or link. The maker downloads and analyses each one and marks it ready or
  rejected, with the reason.
- Automatic top-up: when fewer than ten unused songs are ready, Claude suggests well-known phonk tracks and
  the same analysis decides which are kept. It can be turned off.
- If nothing unused is left, the song used longest ago is reused, provided that was at least 30 days ago.
- These are commercial tracks. YouTube may claim, mute or block a video. The owner accepts that risk; the
  dashboard shows blocks that YouTube reports.

### When something breaks

- Each step retries up to three times. After that the run is marked failed, naming the step and the reason.
- If the maker or the Mac is offline, the run waits and the dashboard says which one.
- An optional notification webhook (Discord format) fires when a run fails, is held, or YouTube needs
  reconnecting.

## Dashboard

The engine becomes the home page for the owner. It keeps Darkroom's current look (warm dark, amber accent,
film details), with the video itself as the largest thing on the page. Works on a phone.

    +----------------+--------------------------------------------------+
    | DARKROOM       |  TODAY                        posts in 2h 14m    |
    |                |  +---------+   SLEEPER AGENT                     |
    | Today          |  |         |   song - mate in 9 - theme          |
    | Videos         |  |  video  |   song ok  mate ok  words ok        |
    | Show           |  |         |   plan ok  render 64%  check -      |
    | Songs          |  +---------+   [Skip]  [Remake]  [Edit words]    |
    | Channels       |                                                  |
    |                |  NEXT 7 DAYS   Fri  Sat  Sun  Mon  Tue  Wed  Thu |
    | Render API  v  |  RECENT        [] [] [] [] []                    |
    +----------------+--------------------------------------------------+

- **Today:** current video, live steps, countdown, actions, the week ahead and recent posts.
- **Videos:** every run with its status, preview, YouTube link and error, plus retry.
- **Show:** on or off, start and posting times, days, approval switch, themes, handle, hashtags, and
  "Make one now".
- **Songs:** the list, its status, add, remove, and the top-up switch.
- **Channels:** connect, reconnect or disconnect YouTube. TikTok and Instagram appear as coming later.
- **Render API:** the current Jobs, Connect, Keys, Credits and Settings pages, grouped below.

Only accounts in `ADMIN_CLERK_USER_IDS` can see or call the engine. Everyone else sees Darkroom as it is now.

## Data

New tables: `shows` (type, schedule, settings), `runs` (show, date, state, chosen content, render job),
`run_steps` (state, attempts, error), `songs`, `channels` (encrypted tokens), `posts` (run, channel, external
id, scheduled time, state), `makers`.

## Constraints

- The repo is public. The sound effects came from the owner's Epidemic Sound account, so they live only on
  the maker's disk. Songs and secrets are never committed either.
- The stack, lint rules and renderer security model stay as they are. Renders still get no open internet.
- No automated tests unless the owner asks. The first real runs upload to YouTube as private with no publish
  time, and the owner watches one before automatic posting is turned on.

## Build order

1. Chess engine as a Remotion bundle, rendered on the Mac. This is the least certain part, so it goes first.
2. Tables, schedule and maker, ending in a finished video with no posting.
3. YouTube connection and posting.
4. Dashboard.
5. Maker container, one private end-to-end run, then automatic posting on.

## Later projects

- **TikTok.** Posts from an unaudited app are private only, and TikTok's guidelines say a tool for uploading
  to accounts you manage is not acceptable for the audit. The likely route is sending a draft to the TikTok
  app, which the owner finishes by hand. To be confirmed in that project.
- **Instagram.** Needs a professional account. Posts Reels from a public video URL, which Bunny provides.

## Left to the builder

Table columns, endpoint shapes, polling intervals, prompt wording, component structure and exact layout.

## Added after launch (2027-01-01, at the owner's request)

- **Songs** come only from the 55GMS music API, with its own key. yt-dlp is gone.
- **Instagram** posts Reels at the slot. **TikTok** goes public at the slot through Zernio, chosen over
  Upload-Post, Blotato, Post for Me, Postproxy, PostPeer, Ayrshare and Buffer because two accounts are free with no post
  limit. Without a Zernio key it delivers drafts through a sandbox app. Both take edits only. A platform
  that fails does not hold back the others; it can be posted again from the video's page.
- **Opening lessons** are a second show, from the owner's chess-opening-video skill: Claude picks an opening (or takes the
  next one the owner listed), asks Stockfish about up to 60 positions, writes the script, and fixes it until the skill's
  checker passes. A separate fact-check compares every claim with the engine's numbers. ElevenLabs voices it, and two
  background tracks from 55GMS play under it. YouTube only. Saturdays by default, starting off and in rehearsal.
