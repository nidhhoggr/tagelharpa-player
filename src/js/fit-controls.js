import {
  findFit, heardShift, abcWithTransposition, pitchClassName,
} from "./fit-to-tuning";

//How long what a button says stays on the screen, in milliseconds
const STATUS_MILLISECONDS = 6000;

//The abc of a copy of the song to keep: transposed as it sounds now (the shift is written as the song's own
//transposition, so the copy sounds the same without the player's transposition being set), set to the tuning
//(tuning=N in the K: line), and with the tuning in its title so that the copy can be told from the song.
export function fittedSongCopy({ abc, shift, tuningIndex, tuningKey }) {
  let withTuning = false;
  let titled = false;
  const transposed = abcWithTransposition(abc, shift);
  return transposed.split("\n").map((line) => {
    const cr = line.endsWith("\r") ? "\r" : "";
    const bare = line.replace(/\r$/, "");
    if (!withTuning && /^K:/.test(bare)) {
      withTuning = true;
      return (/tuning=\d+/.test(bare) ? bare.replace(/tuning=\d+/, `tuning=${tuningIndex}`) : `${bare.trimEnd()} tuning=${tuningIndex}`) + cr;
    }
    if (!titled && /^T:/.test(bare)) {
      titled = true;
      const suffix = ` (${tuningKey})`;
      return (bare.endsWith(suffix) ? bare : `${bare.trimEnd()}${suffix}`) + cr;
    }
    return line;
  }).join("\n");
}

//What the player gives the fitting: the song as it is written now, and the instrument it is played on
function tuningOf(player) {
  const { instrument } = player;
  const { min, max } = instrument.pitchRange;
  return {
    range: { min, max },
    stringPitches: instrument.getOpenStringPitches(),
    index: instrument.tuningKeyIndex,
    key: instrument.tuningKey,
  };
}

//Fits the song that is playing to the tuning, by the player's transposition. Returns a sentence about what was done.
export function fitSong(player) {
  const tuning = tuningOf(player);
  const result = findFit({
    abc: player.currentSong.abc,
    abcjs: player.abcjs,
    abcOptions: player.abcOptions,
    range: tuning.range,
    stringPitches: tuning.stringPitches,
    limits: player.playerOptions.transpositionLimits,
  });
  if (!result) return "This song has no notes to fit.";
  if (!result.fits) return `This song is wider than the ${tuning.key} tuning: it cannot fit in its range.`;
  if (result.transposition !== player.transposition) {
    player.setTransposition(result.transposition, { from: player.transposition });
  }
  const moved = result.shift === 0 ? "as it is" : `${result.shift > 0 ? "up" : "down"} ${Math.abs(result.shift)}`;
  if (result.keyMatches) return `Fits ${tuning.key} ${moved}, in a key on the string ${pitchClassName(result.tonic)}.`;
  return `Fits ${tuning.key} ${moved}, but its key (${pitchClassName(result.tonic)}) is not on a string.`;
}

//Keeps a copy of the song that is playing, as it is heard now, in the tuning. Returns a sentence about what was done.
export function saveFittedSong(player) {
  const tuning = tuningOf(player);
  const { abc } = player.currentSong;
  const shift = heardShift({ abc, abcjs: player.abcjs, abcOptions: player.abcOptions, transposition: player.transposition });
  const copy = fittedSongCopy({ abc, shift, tuningIndex: tuning.index, tuningKey: tuning.key });
  player.songs.addSong({ song: copy, changeSong: true });
  return `Saved a copy for ${tuning.key}.`;
}

//Whether the song that is playing has been changed since it was loaded: fitted or transposed, or its tempo set.
//What it was loaded with is what the player keeps of it (song.original), or, for what the song does not say (a song
//with no tempo), what it was the first time the song was seen: baselines remembers that, by song.
export function isSongChanged(player, baselines = new WeakMap()) {
  const song = player.currentSong;
  if (!song) return false;
  if (!baselines.has(song)) {
    baselines.set(song, {
      transposition: song.original?.transposition ?? 0,
      tempo: song.original?.tempo ?? player.tempo,
    });
  }
  const loaded = baselines.get(song);
  return player.transposition !== loaded.transposition || player.tempo !== loaded.tempo;
}

//The methods of the player that change what the Save button is for: it looks again once each has run
//(setTune, which loads a song, finishes later)
const WATCHED = ["setTransposition", "setTempo", "setTune"];

//Makes the buttons work: .fitToTuning fits the song, .saveFitted keeps a copy of it (and is shown once the song has
//been changed), and .fitStatus says what happened
export function bindFitControls({ player, root = document }) {
  const fit = root.querySelector(".fitToTuning");
  const save = root.querySelector(".saveFitted");
  const status = root.querySelector(".fitStatus");
  let timer;
  const say = (text) => {
    if (!status) return;
    status.innerText = text;
    status.style.display = "";
    clearTimeout(timer);
    timer = setTimeout(() => { status.style.display = "none"; }, STATUS_MILLISECONDS);
  };
  const run = (action) => () => {
    try {
      say(action(player));
    }
    catch (err) {
      say("That did not work.");
      console.error(err); // eslint-disable-line no-console
    }
  };
  fit?.addEventListener("click", run(fitSong));
  save?.addEventListener("click", run(saveFittedSong));

  const baselines = new WeakMap();
  const refresh = () => {
    if (save) save.style.display = isSongChanged(player, baselines) ? "" : "none";
  };
  const refreshSoon = () => setTimeout(refresh, 0);
  WATCHED.forEach((name) => {
    const original = player[name];
    if (typeof original !== "function") return;
    player[name] = function watched(...args) {
      const result = original.apply(this, args);
      refreshSoon();
      Promise.resolve(result).then(refreshSoon, refreshSoon);
      return result;
    };
  });
  refreshSoon();
}
