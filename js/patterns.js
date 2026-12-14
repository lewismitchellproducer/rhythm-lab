/* ==========================================================================
   patterns.js — example patterns, random generator, local storage, files
   ========================================================================== */
(function (RL) {
  'use strict';

  var P = {};

  /* ---------- example pattern notation ----------
     One character per 16th step:
       .  rest              x  normal hit (vel 100)    X  loud hit (vel 127)
       o  medium (vel 76)   g  ghost note (vel 45)
       p  50% probability   r  ratchet x2   t  ratchet x3   q  ratchet x4
     The AC line marks accented steps with any non-dot character. */
  var CHARS = {
    'x': { vel: 0.8 }, 'X': { vel: 1 }, 'o': { vel: 0.6 }, 'g': { vel: 0.35 },
    'p': { vel: 0.6, prob: 0.5 }, 'r': { vel: 0.7, sub: 2 }, 't': { vel: 0.65, sub: 3 },
    'q': { vel: 0.6, sub: 4 }
  };

  /* Sound settings for the songs transcribed from TR-808 programming. */
  var KIT_808 = { BD: { decay: 0.75, tune: -3, tone: 0.3 }, SD: { decay: 0.35, tone: 0.55 },
                  CH: { decay: 0.2, tone: 0.55 }, OH: { decay: 0.35 }, CB: { decay: 0.3 } };

  P.EXAMPLES = [
    {
      id: 'house', title: 'Four-on-the-Floor House', bpm: 124, swing: 10,
      text: 'A kick on every beat (that is the "four on the floor"), a clap on beats 2 and 4, and the open hi-hat on every off-beat "&". The closed hats fill the gaps at lower velocity and the hats choke each other like a real hi-hat. Variation B adds a ride and a tom fill — press A and B together (hold Shift) to chain them.',
      vars: {
        A: { BD: 'x...x...x...x...', CP: '....x.......x...',
             CH: 'gg.ggg.ggg.ggg.g', OH: '..x...x...x...x.', AC: '....x.......x...' },
        B: { BD: 'x...x...x...x...', CP: '....x.......x...',
             CH: 'gg.ggg.ggg.gg...', OH: '..x...x...x.....', RC: 'o.o.o.o.o.o.o.o.',
             MT: '............x.x.', LT: '.............x.x', AC: '....x.......x...' }
      }
    },
    {
      id: 'hiphop', title: 'Classic Hip-Hop (Boom Bap)', bpm: 90, swing: 55,
      text: 'A slow, swung groove. The kick is syncopated (it falls between beats) while the snare stays solid on 2 and 4 — the "boom" and the "bap". Ghost notes on the snare and heavy swing on the hi-hats give it a laid-back human feel. Try setting SHUFFLE to 0% to hear how stiff it becomes.',
      kit: { BD: { decay: 0.55, tone: 0.35 }, SD: { tune: -2, decay: 0.45, tone: 0.45 } },
      vars: {
        A: { BD: 'x......x..x.....', SD: '....x.......x..g',
             CH: 'x.o.x.o.x.o.x.oo', OH: '..............x.', RS: '.........g......',
             AC: '....x.......x...' },
        B: { BD: 'x......x..x..x..', SD: '....x..g....x...',
             CH: 'x.o.x.o.x.o.x.o.', OH: '......x.........', AC: '....x.......x...' }
      }
    },
    {
      id: 'break', title: 'Basic Breakbeat', bpm: 132, swing: 0,
      text: 'Breakbeats come from funk drum breaks. The kick and snare play a broken, syncopated pattern instead of a steady pulse, and ghost notes on the snare (low velocity) add movement. Notice how the snare on step 10 ("e" of beat 3) pushes the groove forward.',
      kit: { SD: { tone: 0.65, decay: 0.35 } },
      vars: {
        A: { BD: 'x.x.......xx....', SD: '....x..g.x..x..g',
             CH: 'x.x.x.x.x.x.x.x.', OH: '..............x.', AC: '....x.......x...' },
        B: { BD: 'x.x.......x.....', SD: '....x..g.x..x.xg',
             RC: 'x.x.x.x.x.x.x.x.', CC: 'x...............', AC: 'x...x.......x...' }
      }
    },
    {
      id: 'techno', title: 'Driving Techno', bpm: 132, swing: 0,
      text: 'A relentless four-on-the-floor kick with off-beat open hats. The closed hats and rim shots use PROBABILITY (the faint steps) so they change every bar — the pattern never repeats exactly. Switch the step mode to PROB to see the values.',
      kit: { BD: { decay: 0.6, tone: 0.55, tune: -1 }, OH: { decay: 0.3 }, RS: { decay: 0.2 } },
      vars: {
        A: { BD: 'X...x...x...x...', CP: '....x.......x...',
             CH: 'pg.gpg.gpg.gpg.g', OH: '..x...x...x...x.', RS: '...p..p....p..p.',
             LT: '..............g.', AC: 'x...x...x...x...' },
        B: { BD: 'X...x...x...x...', CP: '....x.......x..x',
             CH: 'gg.ggg.ggg.ggg.g', OH: '..x...x...x...x.', RC: 'x.x.x.x.x.x.x.x.',
             RS: '...x..x..x..x...', AC: 'x...x...x...x...' }
      }
    },
    {
      id: 'trap', title: 'Half-Time Trap', bpm: 140, swing: 0,
      text: 'At 140 BPM the snare/clap lands only on beat 3, so the groove feels like 70 BPM — that is "half-time". The long, low-tuned kick imitates an 808 bass drum, and the hi-hats use RATCHETS (sub-steps) to fire 2, 3 or 4 rapid hits inside one step. Switch to SUB mode to see them.',
      kit: { BD: { decay: 0.95, tune: -5, tone: 0.3 }, CP: { decay: 0.45 }, SD: { tune: 2, decay: 0.3 },
             CH: { decay: 0.2, tone: 0.65 } },
      vars: {
        A: { BD: 'x......x.x......', CP: '........x.......', SD: '........x.......',
             CH: 'x.x.x.xrx.x.x.tq', OH: '...........o....', AC: '........x.......' },
        B: { BD: 'x......x.x....x.', CP: '........x.......', SD: '........x.....g.',
             CH: 'x.xrx.x.x.xtx.qq', RS: '.....g.........g', AC: '........x.......' }
      }
    },

    {
      id: 'pianohouse', title: 'Piano House', bpm: 124, swing: 0,
      text: 'The core house grid: kick on every beat, clap on 2 and 4, an open hi-hat on every off-beat "&", and closed hats filling the other 16ths. The closed hats are quieter than the kick and clap, and slightly stronger on the beat, so they add drive without cluttering the groove. (Played in A Dorian in the original lesson.)',
      vars: {
        A: { BD: 'x...x...x...x...', CP: '....x.......x...',
             CH: 'og.gog.gog.gog.g', OH: '..x...x...x...x.' }
      }
    },
    {
      id: 'reggaeton', title: 'Reggaeton (Dembow)', bpm: 95, swing: 0,
      text: 'The dembow rhythm from Puerto Rico, used from the 2000s to now (Daddy Yankee, Bad Bunny, J Balvin). Kick on every beat, 8th-note hats, and the snare on the "a" of 1, the "&" of 2, the "a" of 3 and the "&" of 4. That snare pattern is the 3+3+2 feel that makes the dembow bounce. Mute the snare (M) and the groove turns into plain four-on-the-floor.',
      kit: { BD: { decay: 0.4, tone: 0.5 }, SD: { tune: 1, decay: 0.3, tone: 0.6 } },
      vars: {
        A: { BD: 'x...x...x...x...', SD: '...x..x....x..x.', CH: 'x.x.x.x.x.x.x.x.' }
      }
    },

    /* ---------- CLASSIC TRACKS ----------
       Drum parts of well-known records, programmed by ear with this
       machine's own synth sounds. They are simplified study versions of the
       drum pattern only: no audio from the records is used. */
    {
      id: 'billiejean', cat: 'tracks', verified: true, title: 'Billie Jean', artist: 'Michael Jackson (1982)', bpm: 117, swing: 0,
      chain: ['A', 'A', 'A', 'B'],
      text: 'One of the most famous pop drum parts — and one of the simplest. Kick on 1 and 3, snare on 2 and 4, steady 8th-note hi-hats. It works because nothing gets in the way of the bass line. Notice the hat accents on the beat. Variation B adds a crash for a new section.',
      kit: { BD: { decay: 0.35, tone: 0.55 }, SD: { decay: 0.3, tone: 0.6 }, CH: { decay: 0.25 } },
      vars: {
        A: { BD: 'x.......x.......', SD: '....x.......x...', CH: 'X.o.X.o.X.o.X.o.' },
        B: { BD: 'x.......x.......', SD: '....x.......x...', CH: '..o.X.o.X.o.X.o.', CC: 'x...............' }
      }
    },
    {
      id: 'iwannadance', cat: 'tracks', verified: true, title: 'I Wanna Dance with Somebody', artist: 'Whitney Houston (1987)', bpm: 118.7, swing: 0,
      chain: ['A', 'B', 'C', 'D', 'C', 'E', 'F', 'G', 'F', 'G', 'F', 'G', 'F', 'G', 'F'],
      text: 'A whole song section rather than a loop: intro (A, B), verse (C, D), then the chorus groove (E, F, G). Watch how the CLAP joins in on the build and how the open hi-hat doubles in the chorus. Variation H is the short fill before the chorus: it is shorter than a full bar on the original, so it is not in the chain. Play it from the grid to hear it.',
      kit: KIT_808,
      vars: {
        A: { CB: '..........xx.x.x', CP: '.xx.x.......x...', BD: 'x.......x.......' },
        B: { CB: '.x..x.x.x.......', CP: '..........xx.x.x', BD: 'x...x...x.......' },
        C: { CB: '..........xx.x.x', OH: '....x.....x.x...', CH: 'xxxxxxxxxxxxxxxx', CP: '.xx.x.......x...', BD: 'x.....x.x.......' },
        D: { CB: '.x..x.x.x.......', OH: '..x.x.....x.x...', CH: 'xxxxxxxxxxxxxxxx', CP: '..........xx.x.x', BD: 'x.....x.x.....x.' },
        E: { CB: '.x..x.x.x.......', OH: '....xxxx....xxxx', CH: 'xxxxxxxxxxxxxxxx', CP: '.........xxxxx..', SD: '..........xxxxxx', BD: 'x.....x.x.....x.' },
        F: { CB: '..........xx.x.x', OH: '....xxxx....xxxx', CH: 'xxxxxxxxxxxxxxxx', CP: '.........xxxxx..', SD: '....x.......x...', BD: 'x.....x.........' },
        G: { CB: '.x..x.x.x.......', OH: '....xxxx....xxxx', CH: 'xxxxxxxxxxxxxxxx', CP: '.........xxxxx..', SD: '....x.......x...', BD: 'x..x..x.x.......' },
        H: { CB: 'x...x.x.........', OH: '....xxx.........', CH: 'xxxxxxx.........', SD: 'x.x.x.x.........', BD: 'x.x.x.x.........' }
      }
    },
    {
      id: 'superstition', cat: 'tracks', verified: true, title: 'Superstition', artist: 'Stevie Wonder (1972)', bpm: 98, swing: 36,
      chain: ['A', 'B', 'C', 'D'],
      text: 'A four-bar acoustic groove: kick on every beat and snare on 2 and 4, but the HI-HAT is the star. Its loud and soft hits change every bar, which is what makes the part feel played rather than programmed. Switch to VELOCITY mode to see the accents, and try SHUFFLE at 0% to hear the swing disappear.',
      kit: { BD: { decay: 0.35, tone: 0.5 }, SD: { decay: 0.35, tone: 0.6 }, CH: { decay: 0.2 } },
      vars: {
        A: { BD: 'x...X...x...X...', SD: '....X.......X...', CH: 'o.x.x.oXoXo.x.oX' },
        B: { BD: 'x...X...x...X...', SD: '....X.......X...', CH: 'o.x.x.oXo.xXxXo.' },
        C: { BD: 'x...X...x...X...', SD: '....X.......X...', CH: 'o.xXx.oXo.oXxXoX' },
        D: { BD: 'x...X...x...X...', SD: '....X.......X...', CH: 'o.x.x.oXo.x.xXoX' }
      }
    },
    {
      id: 'sexualhealing', cat: 'tracks', verified: true, title: 'Sexual Healing', artist: 'Marvin Gaye (1982)', bpm: 94.5, swing: 0,
      chain: ['A', 'B'],
      text: 'Marvin Gaye\'s TR-808 part, with the rim shot switched to CLAVE (CL). It is a TWO-BAR loop (A then B): the kick and clap patterns are deliberately uneven, which gives the song its laid-back sway. Transcribed from the video, which replaces the earlier approximate version.',
      kit: KIT_808,
      vars: {
        A: { OH: '......x.........', CH: 'x.xxx.x.x.x.x.xx', CP: '....x...........', CL: 'x..x..x.........', HT: '..x.............', SD: '..........xx....', BD: 'x......xx.x.x..x' },
        B: { OH: '..x...x...x..x..', CH: 'x.x.x.x.xxx.x.xx', CP: '....x...........', CL: 'x..x..x...x..x..', HT: '..x.............', MT: '......x.........', LT: '............x.x.', SD: '....x.xx.x.x.x..', BD: 'x.......x......x' }
      }
    },
    {
      id: 'onemorenight', cat: 'tracks', verified: true, title: 'One More Night', artist: 'Phil Collins (1984)', bpm: 68, swing: 0,
      chain: ['A', 'A', 'B', 'C', 'B', 'C'],
      text: 'A very slow (68 BPM) ballad groove using three of the 808\'s alternate sounds: MARACAS on the clap track, CLAVES on the rim shot track and CONGAS on the toms. The steady 16th-note maracas keep time so the kick and snare can stay sparse.',
      kit: KIT_808,
      vars: {
        A: { MA: 'xxxxxxxxxxxxxxxx', SD: '....x.......x...', BD: 'x......xx......x' },
        B: { MA: 'xxxxxxxxxxxxxxxx', CL: 'xx..............', HC: '...x....x.......', MC: '............x...', LC: '.....x..........', SD: '....x.......x...', BD: 'x......xx......x' },
        C: { MA: 'xxxxxxxxxxxxxxxx', HC: '...x....x.......', MC: '............x...', LC: '.....x..........', SD: '....x.......x...', BD: 'x......xx......x' }
      }
    },
    {
      id: 'brassmonkey', cat: 'tracks', verified: true, title: 'Brass Monkey', artist: 'Beastie Boys (1986)', bpm: 116.5, swing: 0,
      chain: ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'C', 'D'],
      text: 'Straight 16th-note hi-hats over a kick and snare backbeat. Bars A and B differ only in the kick: listen for how B pushes the kick onto the "a" of beat 4 to lead into the next bar. C is a snare fill and D drops everything except the hats.',
      kit: KIT_808,
      vars: {
        A: { CH: 'xxxxxxxxxxxxxxxx', SD: '....x.......x...', BD: 'x.......x.x.....' },
        B: { CH: 'xxxxxxxxxxxxxxxx', SD: '....x.......x...', BD: 'x.....x...x....x' },
        C: { SD: '..x.x..x..x.x.x.', BD: 'x...............' },
        D: { CH: 'xxxxxxxxxxxxxxxx' }
      }
    },
    {
      id: 'planetrock', cat: 'tracks', verified: true, title: 'Planet Rock', artist: 'Afrika Bambaataa & Soulsonic Force (1982)', bpm: 128, swing: 0,
      chain: ['A', 'B'],
      text: 'The track that launched electro, programmed on a Roland TR-808. It is a TWO-BAR pattern: the hi-hats, cowbell and the snare + clap on 2 and 4 stay the same, and only the kick changes. Bar A has just two kicks (step 1 and the "&" of 2); bar B adds two more (the "&" of 3 and the "e" of 4). The busy cowbell is the hook, so try muting it (M) to hear how much of the song it carries.',
      kit: { BD: { decay: 0.8, tune: -3, tone: 0.3 }, SD: { decay: 0.35, tone: 0.55 }, CP: { decay: 0.4 },
             CH: { decay: 0.2, tone: 0.55 }, CB: { decay: 0.3 } },
      vars: {
        A: { BD: 'x.....x.........', SD: '....x.......x...', CP: '....x.......x...',
             CH: 'x.xxx.xxx.xxxxxx', CB: 'x.x.x.xx.x.xx.x.' },
        B: { BD: 'x.....x...x..x..', SD: '....x.......x...', CP: '....x.......x...',
             CH: 'x.xxx.xxx.xxxxxx', CB: 'x.x.x.xx.x.xx.x.' }
      }
    },
    {
      id: 'situation', cat: 'tracks', verified: true, title: 'Situation', artist: 'Yazoo (1982)', bpm: 119, swing: 0,
      chain: ['A', 'A', 'A', 'A', 'A', 'B', 'C', 'D', 'E', 'F'],
      text: 'Synth-pop on the 808: 16th-note hi-hats, kick and snare, then MARACAS (on the clap track) join for the later sections. The chain follows the video: A is the main beat, then B to F add the maracas and open hats. The video labels these bars C, D, B, B, E and F.',
      kit: KIT_808,
      vars: {
        A: { CH: 'xxxxxxxxxxxxxxxx', SD: '....x.......x...', BD: 'x.......x.......' },
        B: { CH: 'xxxxxxxxxxxxxxxx', SD: '....x.....x.x.x.', BD: 'x.......x.......' },
        C: { OH: '............x...', MA: '........x.x.x.xx', SD: '....x.......x...', BD: 'x.......x.......' },
        D: { OH: '............x...', MA: '..x.....x.x.x.xx', SD: '....x.......x...', BD: 'x.......x.......' },
        E: { OH: '............x...', CH: 'xxxxxxxxxxxx..xx', MA: '........x.x.x.xx', SD: '....x.......x...', BD: 'x.......x.......' },
        F: { OH: '............x...', CH: 'xxxxxxxxxxxx..xx', MA: '..x.....x.x.x.xx', SD: '....x.......x...', BD: 'x.......x.......' }
      }
    },
    {
      id: 'voodooray', cat: 'tracks', verified: true, title: 'Voodoo Ray', artist: 'A Guy Called Gerald (1988)', bpm: 120, swing: 0,
      chain: ['A', 'A', 'B', 'C', 'D', 'C', 'E', 'F', 'E', 'F'],
      text: 'Early acid house. It opens with just a kick and congas, then the rim shot builds up across B, C and D, and the full groove with hats and snare arrives in E and F. Each new bar adds one idea: a great example of how to arrange a track by building up layers.',
      kit: KIT_808,
      vars: {
        A: { HC: '.......xx..x..x.', MC: '.x..x...........', BD: 'x...x...x...x...' },
        B: { RS: '.......x......x.', HC: '.......xx..x..x.', MC: '.x..x...........', BD: 'x...x...x...x...' },
        C: { RS: '...x...x......x.', HC: '.......xx..x..x.', MC: '.x..x...........', BD: 'x...x...x...x...' },
        D: { RS: '...x....x....x..', HC: '.......xx..x..x.', MC: '.x..x...........', BD: 'x...x...x...x...' },
        E: { OH: '......x...x.....', CH: 'xxx.xx.x.x.xxxxx', CP: '....x.......x...', RS: '...x...x......x.', HC: '.......xx..x..x.', MC: '.x..x...........', LC: '.........x..x..x', SD: '....x.......x...', BD: 'x...x...x...x...' },
        F: { OH: '.........x..x...', CH: 'xxxxxxxxx.xx.xxx', CP: '....x.......x...', RS: '...x....x....x..', HC: '.......xx..x..x.', MC: '.x..x...........', SD: '....x.......x...', BD: 'x...x...x...x...' }
      }
    },
    {
      id: 'coldblooded', cat: 'tracks', verified: true, title: 'Cold Blooded', artist: 'Rick James (1983)', bpm: 118, swing: 0,
      chain: ['A', 'B'],
      text: 'Rick James on the 808 with its tom switch set to CONGAS (the LC/MC/HC tracks). The kick is syncopated, the clap sits on 2 and 4, and the congas play a two-bar answering phrase. Compare bars A and B: small kick and conga changes make the two-bar loop feel like a conversation.',
      kit: KIT_808,
      vars: {
        A: { OH: 'x...............', CH: '....x...x...x...', CP: '....x.......x...', MC: 'x..x............', LC: '......xx......xx', BD: 'x...x...x..xx...' },
        B: { CH: 'x...x...x...x...', CP: '....x.......x...', MC: 'x..x....x.......', LC: '......xx......xx', SD: '...............x', BD: 'x...x.x.x...x...' }
      }
    },
    {
      id: 'hanginonastring', cat: 'tracks', verified: true, title: 'Hangin\' on a String', artist: 'Loose Ends (1984)', bpm: 105, swing: 0,
      chain: ['A', 'B', 'C', 'B', 'C', 'B', 'C', 'B', 'C'],
      text: 'Starts with a short TOM pickup (bar A) and then alternates B and C. The cowbell figure in bar B is the hook, and the toms answer it in bar C. On the original video these bars are labelled H, A and B.',
      kit: KIT_808,
      vars: {
        A: { HT: '..........xxx...', MT: '.............x..', LT: '..............x.' },
        B: { CB: '..........xxxxx.', OH: 'x...............', CH: '...x..x.x..x..x.', RS: '...x.......x....', SD: '....x.......x...', BD: 'x.....x.x.......' },
        C: { OH: '........x.......', CH: 'x..x..x..x.xxxx.', RS: '...x.......x....', HT: '..........xxx...', MT: '.............x..', LT: '..............x.', SD: '....x.......x...', BD: 'x.....x.x.......' }
      }
    },
    {
      id: 'funkydrummer', cat: 'tracks', verified: true, title: 'Funky Drummer', artist: 'James Brown (1970)', bpm: 102, swing: 12,
      chain: ['A', 'A', 'A', 'B'],
      text: 'One of the most sampled drum breaks ever. Listen to the snare GHOST NOTES (quiet hits between the backbeats) and the open hi-hat on the "a" of 2 — together they create the funk. Switch to VELOCITY mode to see how quiet the ghost notes are.',
      kit: { BD: { decay: 0.35, tone: 0.5 }, SD: { tune: 1, decay: 0.35, tone: 0.6 }, OH: { decay: 0.2 } },
      vars: {
        A: { BD: 'x.x.......x..x..', SD: '....X..g.g.gX..g', CH: 'xoxoxox.xoxoxo.o', OH: '.......x......x.', AC: '....x.......x...' },
        B: { BD: 'x.x.......x.....', SD: '....X..g.g..X.gg', CH: 'xoxoxox.xoxoxoxo', OH: '.......x........', AC: '....x.......x...' }
      }
    },
    {
      id: 'curious', cat: 'tracks', verified: true, title: 'Curious', artist: 'Midnight Star (1984)', bpm: 100.5, swing: 0,
      chain: ['A', 'B'],
      text: 'An 808 R&B groove with the rim shot switched to CLAVES (CL). The off-beat open hats, the busy kick and the claves all lock together; the clap in bar B gets extra hits to push into the next loop.',
      kit: KIT_808,
      vars: {
        A: { OH: '.x..xx...x..x...', CH: 'xxx.xxx.xxx.xxxx', CP: '....x.......x...', CL: '.x.x....x..x...x', LT: '.x.x...x...x...x', SD: '....x.......x...', BD: 'x..x..x...x..xx.' },
        B: { OH: '.x..xx...x..x...', CH: 'xxx.xxx.xxx.xxxx', CP: '....x....xx.x...', CL: '.x.x....x..x...x', LT: '.x.x...x...x...x', SD: '....x....xx.x...', BD: 'x..x..x...x..xx.' }
      }
    },
    {
      id: 'amen', cat: 'tracks', verified: true, title: 'Amen Break', artist: 'The Winstons (1969)', bpm: 136, swing: 0,
      chain: ['A', 'B', 'C', 'D'],
      text: 'The four-bar drum break behind jungle, drum & bass and countless hip-hop records, here as a TR-808 version. Bars A and B are the same, C delays the last snare, and D starts with a kick pickup and an open hi-hat. The accent (AC) row marks the loudest snare in each bar. Try raising the tempo to 170 for a drum & bass feel.',
      kit: { SD: { tone: 0.7, decay: 0.35 }, CH: { decay: 0.25 } },
      vars: {
        A: { BD: 'x.x.......xx....', SD: '....x..x.x..x..x', CH: 'x.x.x.x.x.x.x.x.', AC: '............x...' },
        B: { BD: 'x.x.......xx....', SD: '....x..x.x..x..x', CH: 'x.x.x.x.x.x.x.x.', AC: '............x...' },
        C: { BD: 'x.x.......x.....', SD: '....x..x.x....x.', CH: 'x.x.x.x.x.x.x.x.', AC: '....x...........' },
        D: { BD: '..xx......x.....', SD: '.x..x..x.x....x.', CH: 'x.x.x.x.x...x.x.', OH: '..........x.....' }
      }
    },
    {
      id: 'thousandknives', cat: 'tracks', verified: true, title: '1000 Knives', artist: 'Yellow Magic Orchestra (1981)', bpm: 104, swing: 0,
      chain: ['A'],
      text: 'According to the video this was the first commercial use of the TR-808 on a record. It is a single bar that loops: the kick lands on steps 1-2 and 9-10 (double hits), with a busy hi-hat and open hat pattern and rim shots on the backbeat. Notice there is no snare at all: the RIM SHOT does that job.',
      kit: KIT_808,
      vars: {
        A: { CC: '.........x......', OH: '....x.......x...', CH: '..xx...x..xx...x', CP: '..............x.', RS: '....x.......x...', BD: 'xx......xx......' }
      }
    },
    {
      id: 'intimateconnection', cat: 'tracks', verified: true, title: 'Intimate Connection', artist: 'Kleeer (1984)', bpm: 104, swing: 0,
      chain: ['A', 'B'],
      text: 'Only the HIGH tom is switched to a CONGA (HC); the mid and low toms stay as toms. The hi-hat plays straight 8ths while the conga and tom phrases fill the gaps: a good example of a two-bar "call and response".',
      kit: KIT_808,
      vars: {
        A: { CC: 'x...............', OH: '.......x........', CH: 'x.x.x.x.x.x.x.x.', CP: '....x.......x...', HC: 'x..xxx..x..xx...', LT: '...x.......x....', SD: '....xx......x...', BD: 'x.........x..x..' },
        B: { CH: 'x.x.x.x.x.x.x.x.', CP: '....x.......x...', HC: 'x..xx...x..xxx..', LT: '...x.......x....', SD: '....x.......x...', BD: 'x...x...x.....x.' }
      }
    },
    {
      id: 'lightyearsaway', cat: 'tracks', verified: true, title: 'Light Years Away', artist: 'Warp 9 (1983)', bpm: 116, swing: 0,
      chain: ['A', 'B', 'A', 'B', 'C', 'D', 'C', 'D'],
      text: 'Electro boogie. Bars A and B are a stripped-back kick-and-conga groove; C and D bring in hats, rim shot and the full kit. Try muting the congas (LC, MC, HC) to hear how much of the groove they carry.',
      kit: KIT_808,
      vars: {
        A: { HC: '...x...x...x....', BD: 'xxxx...xx...x.x.' },
        B: { HC: '...x...x........', BD: 'xxxx...xx...x...' },
        C: { OH: '...........x....', CH: 'xxxxx.xxx.x.x.xx', CP: '...x........x...', RS: 'xx..x...x.x.....', HC: '...x...x...x....', MC: 'xx...x...x......', LC: '.......x...x....', SD: '...x........x...', BD: 'xxxx...xx...x.x.' },
        D: { OH: '...............x', CH: 'xxxxx.xxx.x.x.x.', CP: '...x........x...', RS: '....xx...x.x.xx.', HC: '...x...x........', MC: 'xx...x..........', LC: '......x.........', SD: '...x........x...', BD: 'xxxx...xx...x...' }
      }
    }
  ];

  P.buildExample = function (ex) {
    var p = RL.newPattern();
    p.name = ex.title.toUpperCase().slice(0, 24);
    p.bpm = ex.bpm;
    p.swing = ex.swing;
    if (ex.kit) {
      Object.keys(ex.kit).forEach(function (id) {
        var i = RL.indexOf(id), o = ex.kit[id];
        Object.keys(o).forEach(function (k) { p.kit[i][k] = o[k]; });
      });
    }
    Object.keys(ex.vars).forEach(function (vName) {
      var v = p.variations[RL.VAR_NAMES.indexOf(vName)];
      var def = ex.vars[vName];
      Object.keys(def).forEach(function (id) {
        var str = def[id];
        var alt = RL.ALT_VOICES[id];
        if (alt) { id = alt.base; p.kit[RL.indexOf(id)].voice = Object.keys(RL.ALT_VOICES).filter(function (a) { return RL.ALT_VOICES[a].base === id; })[0]; }
        for (var s = 0; s < RL.NUM_STEPS; s++) {
          var c = str.charAt(s);
          if (!c || c === '.') continue;
          if (id === 'AC') { v.accent[s] = true; continue; }
          var spec = CHARS[c] || CHARS.x;
          v.steps[RL.indexOf(id)][s] = {
            on: true, vel: spec.vel, prob: spec.prob || 1, sub: spec.sub || 1
          };
        }
      });
    });
    return p;
  };

  /* ---------- random pattern generator ----------
     Not purely random: each instrument has a probability for each position
     in the beat, so results stay musical (kicks favour downbeats, snares
     favour beats 2 and 4, hats favour 8th notes, etc). */
  function chance(tr, s) {
    var id = RL.INSTRUMENTS[tr].id;
    var beat = s % 4 === 0, eighth = s % 2 === 0;
    switch (id) {
      case 'BD': return s === 0 ? 0.95 : beat ? 0.55 : eighth ? 0.2 : 0.12;
      case 'SD': return (s === 4 || s === 12) ? 0.85 : 0.07;
      case 'CP': return (s === 4 || s === 12) ? 0.4 : 0.03;
      case 'CH': return eighth ? 0.75 : 0.35;
      case 'OH': return (s % 4 === 2) ? 0.3 : 0.02;
      case 'LT': case 'MT': case 'HT': return s >= 12 ? 0.15 : 0.04;
      case 'RS': return eighth ? 0.06 : 0.12;
      case 'CC': return s === 0 ? 0.25 : 0;
      case 'RC': return eighth ? 0.12 : 0.03;
      case 'CB': return eighth ? 0.07 : 0.03;
    }
    return 0.1;
  }

  P.randomVariation = function () {
    var v = RL.newVariation();
    for (var tr = 0; tr < RL.NUM_TRACKS; tr++) {
      for (var s = 0; s < RL.NUM_STEPS; s++) {
        if (Math.random() >= chance(tr, s)) continue;
        var st = v.steps[tr][s];
        st.on = true;
        st.vel = s % 4 === 0 ? 0.8 : [0.35, 0.6, 0.8][Math.floor(Math.random() * 3)];
        var id = RL.INSTRUMENTS[tr].id;
        if (id === 'CH' && Math.random() < 0.1) st.sub = 2 + Math.floor(Math.random() * 3);
        if ((id === 'CH' || id === 'RS') && Math.random() < 0.15) st.prob = 0.5;
      }
    }
    // a closed hat on the same step as an open hat would choke it straight away
    var oh = RL.indexOf('OH'), ch = RL.indexOf('CH');
    for (var a = 0; a < RL.NUM_STEPS; a++) {
      if (v.steps[oh][a].on) v.steps[ch][a].on = false;
      v.accent[a] = a % 4 === 0 && Math.random() < 0.4;
    }
    return v;
  };

  /* ---------- local storage ---------- */
  var KEY = 'rhythmlab.patterns.v1';

  function readAll() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; }
    catch (e) { return {}; }
  }
  function writeAll(obj) {
    try { localStorage.setItem(KEY, JSON.stringify(obj)); return true; }
    catch (e) { var m = 'Could not save: browser storage is full or disabled.'; if (RL.UI) RL.UI.alert(m); else alert(m); return false; }
  }

  P.list = function () { return Object.keys(readAll()).sort(); };
  P.save = function (name, pattern) {
    var all = readAll();
    var copy = RL.clone(pattern);
    copy.name = name;
    all[name] = copy;
    return writeAll(all);
  };
  P.load = function (name) {
    var all = readAll();
    return all[name] ? RL.sanitizePattern(all[name]) : null;
  };
  P.remove = function (name) {
    var all = readAll();
    delete all[name];
    writeAll(all);
  };

  /* Autosave the working pattern so a refresh never loses work. */
  var AUTO = 'rhythmlab.autosave.v1';
  P.autosave = function () {
    if (!RL.state.variations.some(RL.variationHasNotes)) return;   // never overwrite work with a blank page
    try { localStorage.setItem(AUTO, JSON.stringify(RL.state)); } catch (e) { /* ignore */ }
  };
  P.restoreAutosave = function () {
    try {
      var raw = localStorage.getItem(AUTO);
      return raw ? RL.sanitizePattern(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  };

  /* ---------- files (share patterns between computers) ---------- */
  P.exportFile = function (pattern) {
    var blob = new Blob([JSON.stringify(pattern, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (pattern.name || 'pattern').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + '.rhythmlab.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  P.importFile = function (file) {
    return file.text().then(function (txt) { return RL.sanitizePattern(JSON.parse(txt)); });
  };

  RL.Patterns = P;
})(window.RL);
