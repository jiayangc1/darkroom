# script.mjs format

A job's `script.mjs` exports `video` (settings) and `chapters` (narration with board cues inside it). `example-vienna.mjs` is a complete one.

## video
| key | meaning |
|---|---|
| `slug` | file name of the finished video |
| `name` | full name, used in the header and the YouTube chapter list |
| `title` | exactly two lines, e.g. `['Vienna', 'Gambit']`; the second is gold |
| `side` | `'w'` or `'b'`: who the viewer plays. That side sits at the bottom and its moves are gold; the opponent's are coral |
| `main` | the opening's defining moves, auto-played under the title |
| `recap` | 3 or 4 of `{ text, pos?, line }`. `text` is 25 characters or fewer. Without `pos` the line continues from the previous item |
| `end` | two short end-card lines |
| `thumb` | `{ piece: 'bq', cross?: false, text: [two short lines] }`. The board shown is the last position of the hook |
| `youtube` | `{ title, description, tags }` |
| `credits` | music credit line |
| `voice`, `model` | ElevenLabs ids; defaults are Chris and `eleven_v4` |

## chapters
`{ id, title, pos, text }`. `pos` is the move list on the board when the chapter starts (`''` = start position). The first chapter is the hook: `title: null`. The last is the recap. Every other chapter needs a title of about 2 to 5 words.

### Words
| markup | effect |
|---|---|
| `/` | ends a caption line. One thought each, 62 characters at most |
| `{!Nc3}` | plays Nc3 on this word, shows it as a tag, says "knight C three" |
| `{Nc3}` `{f7}` | mentions a move or square without playing it |
| `{!exf4\|E takes F four}` | custom spoken form. Required for captures, checks, castling and anything but a plain move or square |
| `*word*` | gold: good for the viewer, or the key idea |
| `~word~` | coral: danger, or a dry joke |

Notation must match the board exactly (`+`, `#`, `x`). A trailing `!` is shown but not checked. Spell squares in plain narration as `{e5}`, never as bare text, so the voice reads them properly.

### Cues
`<cue>` fires on the next word. Arrows and squares stay until `<clr>`, the next move or `<pos>`. Colour `g` = yours, `r` = danger.

| cue | effect |
|---|---|
| `<mv Nf6>` | plays a move while the narrator says something else |
| `<pos e4 e5 Nc3>` | jumps to a position (rewind sound) |
| `<ar c3 e4 g>` | arrow; knight moves bend |
| `<sq f7 r>` `<col f g>` | highlight a square / sweep a file |
| `<clr>` | clear highlights |
| `<sad g8>` | that piece slumps and cries, camera pushes in |
| `<zm f7 1.4>` | push in on a square; the next move, `<clr>` or `<pos>` resets it |
| `<boom>` | impact sound, for a piece that really falls |
| `<quiz 5>` | holds 5 seconds with a countdown before the next word, which should be the answer |
| `<card>` | hook only: the title appears and `main` plays |
| `<rc 1>` ... | recap only: ticks item 1 and plays its line |
| `<end>` | recap only: marks the sign-off |
