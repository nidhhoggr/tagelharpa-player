import _ from "lodash";

//Fitting a song to the tuning of the instrument, in memory: the song as it is written is not changed. The song is
//transposed the way the player transposes it (setTransposition), by a number of semitones that
//  - puts all of its notes in the range of the tuning, and
//  - puts its tonic on a string that is tuned to that note (an open string, which sounds as a drone), so that the
//    song is in a key the drones agree with.
//Of the transpositions that do both, the one that moves the song the least is used. When none puts the tonic on a
//string, the one that only fits the range is used, and the result says that the key does not match.

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const mod12 = (n) => ((n % 12) + 12) % 12;

//The pitch class (0 is C) of the tonic of a key signature, as abcjs gives it: { root: "E", acc: "", mode: "m" }
export function tonicPitchClass({ root, acc = "" } = {}) {
  if (!(root in LETTERS)) return undefined;
  const sharps = (acc.match(/#/g) || []).length;
  const flats = (acc.match(/b/g) || []).length;
  return mod12(LETTERS[root] + sharps - flats);
}

export const pitchClassName = (pitchClass) => NOTE_NAMES[mod12(pitchClass)];

//The abc with its transposition set the way the song does it (song.setTransposition): in the first K: line
export function abcWithTransposition(abc, semitones) {
  let done = false;
  return abc.split("\n").map((line) => {
    if (done || !/^K:/.test(line)) return line;
    done = true;
    const cr = line.endsWith("\r") ? "\r" : "";
    const bare = line.replace(/\r$/, "");
    if (/transpose=-?\d*/.test(bare)) return bare.replace(/transpose=-?\d*/, `transpose=${semitones}`) + cr;
    return `${bare.trimEnd()} transpose=${semitones}${cr}`;
  }).join("\n");
}

//What the player plays of the song when it is transposed by a number of semitones: the lowest and highest
//pitch, and the key signature. It renders the tune as the player does (the transposition is in the K: line, and
//is also given as the visual transposition), so that what is measured is what is heard.
export function measureSong({ abc, abcjs, abcOptions = {}, transposition = 0 }) {
  const tune = abcjs.parseOnly(abcWithTransposition(abc, transposition), { ...abcOptions, visualTranspose: transposition })?.[0];
  if (!tune) return undefined;
  const sequence = tune.setUpAudio({ chordsOff: true, voicesOff: true });
  let min = Infinity;
  let max = -Infinity;
  (sequence?.tracks || []).forEach((track) => track.forEach((event) => {
    if (event.cmd !== "note") return;
    min = Math.min(min, event.pitch);
    max = Math.max(max, event.pitch);
  }));
  if (min === Infinity) return undefined;
  return { min, max, keySignature: tune.getKeySignature() };
}

//The transposition (in the player's terms, within limits) that fits the song to a tuning:
//  range         { min, max }: the lowest and highest pitch of the tuning
//  stringPitches the pitches of its open strings
//  limits        { min, max }: the transpositions the player allows
//Returns { transposition, shift, fits, keyMatches, tonic } or undefined if the song has no notes.
//  shift is how far the song is moved as it is heard (by the player's transposition, which can be more than it says)
//  fits: all of its notes are in the range; keyMatches: its tonic is on a string. When nothing fits, the
//  transposition is the one that leaves the least outside the range.
export function findFit({ abc, abcjs, abcOptions, range, stringPitches, limits = { min: -12, max: 12 } }) {
  const base = measureSong({ abc, abcjs, abcOptions, transposition: 0 });
  if (!base) return undefined;
  const tonic = tonicPitchClass(base.keySignature);
  const stringClasses = _.uniq(stringPitches.map(mod12));
  const candidates = _.range(limits.min, limits.max + 1).map((transposition) => {
    const measured = transposition === 0 ? base : measureSong({ abc, abcjs, abcOptions, transposition });
    if (!measured) return undefined;
    const shift = measured.min - base.min;
    const outside = Math.max(0, range.min - measured.min) + Math.max(0, measured.max - range.max);
    const soundingTonic = tonic === undefined ? undefined : mod12(tonic + shift);
    return {
      transposition,
      shift,
      outside,
      fits: outside === 0,
      keyMatches: soundingTonic !== undefined && stringClasses.includes(soundingTonic),
      tonic: soundingTonic,
    };
  }).filter(Boolean);
  const fitting = candidates.filter((c) => c.fits);
  const pool = fitting.length ? fitting : candidates;
  const matching = pool.filter((c) => c.keyMatches);
  const best = fitting.length
    ? _.sortBy(matching.length ? matching : pool, [(c) => Math.abs(c.shift), (c) => Math.abs(c.transposition), "shift"])[0]
    : _.sortBy(pool, ["outside", (c) => Math.abs(c.shift)])[0];
  return best;
}

//How far the song is heard moved from how it is written, when the player transposes it by a number of semitones
export function heardShift({ abc, abcjs, abcOptions, transposition }) {
  const base = measureSong({ abc, abcjs, abcOptions, transposition: 0 });
  const now = measureSong({ abc, abcjs, abcOptions, transposition });
  return base && now ? now.min - base.min : 0;
}
