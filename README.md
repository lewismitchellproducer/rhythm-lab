# Rhythm Lab RL-8S — Educational Rhythm Composer

A browser drum machine and 16-step sequencer for teaching drum programming,
rhythm, groove and basic sound design. Its workflow is inspired by classic
hardware rhythm composers. The design and all sounds are original.

## Running it
Open `index.html` in Chrome or Safari by double-clicking it. You don't need a server,
an internet connection or an install. Click anywhere once to start the audio (browsers require a click before playing sound).

## Features
- 12 synthesised instruments (BD SD CP CH OH LT MT HT RS CC RC CB) plus an Accent row
- 16-step grid with a 1-e-&-a counting ruler and colour-coded beats
- Step modes: **TRIG** (on/off, drag to paint), **VELOCITY**, **PROBABILITY**, **SUB STEP** (ratchets ×2/×3/×4)
- Tempo 40–250 BPM, tap tempo, shuffle 0–100 %, accent level, master volume
- Per-instrument Tune / Decay / Attack / Tone / Pan / Level, plus your own samples (LOAD SAMPLE)
- Mixer: faders, pan, mute, solo, master fader and L/R meter
- Variations A–H with chaining (Shift+click). Changes happen on the bar line.
- Copy / paste / clear / random / reset
- Starts on a blank pattern; menus under the display: PATTERN (new, save, save as, resume last session, export/import MIDI files), LOAD (saved patterns), GENRES and CLASSICS (example patterns)
- Genre examples and classic tracks transcribed from drum programming videos, plus a collapsible "Learn" section

Keys: `Space` start/stop · `T` tap tempo · `1`–`4` step mode.

## Code layout
| File | Purpose |
|---|---|
| `js/core.js` | Namespace, instrument definitions, data model |
| `js/voices.js` | Drum synthesis (oscillators, noise, filters, envelopes), plus sample playback |
| `js/audio-engine.js` | AudioContext, mixer channels, mute/solo, limiter, meters, hi-hat choke |
| `js/sequencer.js` | Look-ahead scheduler (Web Worker timer and AudioContext clock), swing, probability, ratchets, variation chaining |
| `js/patterns.js` | Example patterns, random generator, localStorage, older .json import |
| `js/midi.js` | Standard MIDI File export and import (GM drum notes on channel 10, song order, tempo, swing, velocity, ratchets) |
| `js/controls.js` | Knob and fader widgets with value syncing |
| `js/ui.js` | Panel construction, grid editing, playhead and LED animation |
| `js/app.js` | Start-up |

Timing: audio is scheduled ~120 ms ahead on the AudioContext clock. The playhead
is drawn with `requestAnimationFrame` from a queue of scheduled step times, so
screen redraws never affect the audio.

Note: loaded samples are kept only for the current session. They are not saved
with patterns.
