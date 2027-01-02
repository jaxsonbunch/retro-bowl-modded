TFM's Retro Bowl Ultimate — generic commentary MP3s
Source: https://rbc27-1178a0.gitlab.io/ html5game/CollegeAudio banks
Sliced from the public announcer banks and encoded to 64 kbps mono MP3.

What is included
- Play-by-play that is NOT tied to a player surname or a school id.
- Folders follow the game's catalog group names:
    call/   main booth calls (down, score, kick, tackle, opening, ...)
    extra/  color / situation lines
    spot/   generic field calls that are not a specific yard line

What was left out (the bulk of the ~100 MB bank)
- name/          player surnames
- school-specific lines (call.opening.<school id>, venues, visits, hosts, cadence, rivalries)
- yard-line spots (own 25, their 40, and similar)

The "Welcome to Friday night football" kickoff
- Generic openers: call/opening/  (6 takes, used when no school line is picked)
- Conference night openers: call/conference/night/<CONF>/  (one take each)
  These are the lines that fire at the start of a night conference game.
- Day versions are in call/conference/day/.

A second announcer is not in these files. The game plays one clip at a time
from a single booth. Lines that feel like they cut out are the short takes
already in the matching folder (same words, different length).

File names are the catalog sample ids (CFB######.mp3).

Integration notes (game/js/commentary.js)
- commentary-bank.js lists every group, take and loudness trim; the game loads
  each mp3 on demand from commentary/<group>/<id>.mp3 and keeps the recent
  ones decoded in memory.
- Two booth voices come from the same takes: play-by-play runs at normal pitch
  and level, analyst colour is pitched down and EQ'd, crowd shouts are
  band-limited and sit under the booth.
- Pre-snap, live-play and result lines are queued by priority so a result is
  never cut off mid-sentence; colour waits behind the calls.
