import ABCSong from "../src/js/song";

// Build a song from ABC lines; `extra` is merged into the ABCSong constructor argument.
const TUNINGS = ["E/A", "D/G", "C/F"];//the sackpipa's; a song gets its tunings from the instrument
const song = (lines, extra = {}) => new ABCSong({ abc: lines.join("\n"), possibleTunings: TUNINGS, ...extra });
const linesOf = (s) => s.abc.split("\n");
const startingWith = (s, prefix) => linesOf(s).filter((l) => l.startsWith(prefix));
const noRepeats = { playerInstance: { isEnabled: { disableRepeatingSegments: true } } };

describe("header parsing", () => {
  test("joins repeated T: lines into the name", () => {
    expect(song(["X:1", "T:First", "T:Second", "K:C", "|C|"]).name).toBe("First Second");
  });

  test("reads the media field (F:)", () => {
    expect(song(["X:1", "T:t", "F:https://youtu.be/abcdefghijk", "K:C", "|C|"]).media)
      .toBe("https://youtu.be/abcdefghijk");
  });

  test("reads the BPM convenience directive from Q:", () => {
    const s = song(["X:1", "T:t", 'Q:"BPM=90"', "K:C", "|C|"]);
    expect(s.tempo).toBe(90);
    expect(s.original.tempo).toBe(90);
  });

  test("knows whether the song says which tuning it is for", () => {
    expect(song(["X:1", "T:t", "K:Am fgp=1 tuning=1", "|C|"]).hasTuning).toBe(true);
    expect(song(["X:1", "T:t", "K:Am fgp=1 tuning=0", "|C|"]).hasTuning).toBe(true);
    expect(song(["X:1", "T:t", "K:Am fgp=1", "|C|"]).hasTuning).toBe(false);
    //an index that the instrument has no tuning for is ignored
    expect(song(["X:1", "T:t", "K:Am tuning=9", "|C|"]).hasTuning).toBe(false);
  });

  test("reads fgp, sgp and tuning from the K: line", () => {
    const s = song(["X:1", "T:t", "K:Am fgp=1 sgp=0 tuning=2", "|C|"]);
    expect(s.fgp).toBe(1);
    expect(s.sgp).toBe(0);
    expect(s.tuning).toBe(2);
    expect(s._tuning).toBe("C/F");
  });

  // Covers the whole player range (-12..12), including two-digit values.
  test.each([0, 1, 5, 9, 10, 11, 12, -1, -9, -10, -12])("reads transposition=%i from the K: line", (n) => {
    expect(song(["X:1", "T:t", `K:Am transposition=${n}`, "|C|"]).transposition).toBe(n);
  });

  test("records the K: line transposition as the original", () => {
    const s = song(["X:1", "T:t", "K:Am transposition=3", "|C|"]);
    expect(s.transposition).toBe(3);
    expect(s.original.transposition).toBe(3);
  });

  test("only the first K: line sets the transposition", () => {
    const s = song(["X:1", "T:t", "K:Am transposition=3", "|C|", "K:G transposition=7", "|D|"]);
    expect(s.transposition).toBe(3);
    expect(s.original.transposition).toBe(3);
  });
});

describe("disableRepeatingSegments", () => {
  test("strips repeat bars from music lines", () => {
    const s = song(["X:1", "T:t", "K:C", "|: A B c d :|"], noRepeats);
    expect(s.abc).toContain("| A B c d |");
    expect(s.abc).not.toContain("|:");
    expect(s.abc).not.toContain(":|");
  });

  test("leaves the ABC untouched when repeats are enabled", () => {
    const lines = ["X:1", "T:t", "K:C", "|: A B c d :|"];
    expect(song(lines).abc).toBe(lines.join("\n"));
  });

  test("keeps a later K: line", () => {
    const s = song(
      ["X:1", "T:t", "M:4/4", "K:Am transposition=3", "|: A B :|", "K:G", "|: e f :|"],
      noRepeats
    );
    expect(startingWith(s, "K:")).toEqual(["K:Am transposition=3", "K:G"]);
  });

  test("keeps a later Q: line", () => {
    const s = song(
      ["X:1", "T:t", 'Q:"BPM=90"', "K:C", "|: A :|", 'Q:"BPM=120"', "|: B :|"],
      noRepeats
    );
    expect(startingWith(s, "Q:")).toEqual(['Q:"BPM=90"', 'Q:"BPM=120"']);
  });

  test("changes only the music lines", () => {
    const lines = ["X:1", "T:t", "M:4/4", "K:Am transposition=3", "|: A B :|", "K:G", "|: e f :|"];
    const out = linesOf(song(lines, noRepeats));
    expect(out).toHaveLength(lines.length);
    expect(out).toEqual(["X:1", "T:t", "M:4/4", "K:Am transposition=3", "| A B |", "K:G", "| e f |"]);
  });
});

describe("setTempo", () => {
  test("replaces an existing Q: line", () => {
    const s = song(["X:1", "T:t", 'Q:"BPM=90"', "K:C", "|C|"]);
    s.setTempo(120);
    expect(s.tempo).toBe(120);
    expect(linesOf(s)).toContain("Q: 120");
    expect(s.abc).not.toContain("BPM=90");
  });

  test("inserts a Q: line ahead of the music when there is none", () => {
    const s = song(["X:1", "T:t", "K:C", "|C|"]);
    s.setTempo(100);
    const lines = linesOf(s);
    expect(lines).toContain("Q: 100");
    expect(lines.indexOf("Q: 100")).toBeLessThan(lines.indexOf("|C|"));
  });

  test("works on a tune with a header and no music lines", () => {
    const s = song(["X:1", "T:t", "K:C"]);
    s.setTempo(100);
    expect(linesOf(s)).toEqual(["X:1", "T:t", "K:C", "Q: 100"]);
  });

  test("adds the field before trailing blank lines on a header-only tune", () => {
    const s = song(["X:1", "T:t", "K:C", "", ""]);
    s.setTempo(100);
    expect(linesOf(s)).toEqual(["X:1", "T:t", "K:C", "Q: 100", "", ""]);
  });
});

describe("setTransposition", () => {
  test("appends transpose= to a K: line that has none", () => {
    const s = song(["X:1", "T:t", "K:Am", "|C|"]);
    s.setTransposition(5);
    expect(startingWith(s, "K:")).toEqual(["K:Am transpose=5"]);
  });

  test("replaces a transpose= value at the end of the K: line", () => {
    const s = song(["X:1", "T:t", "K:Am transpose=2", "|C|"]);
    s.setTransposition(-3);
    expect(startingWith(s, "K:")).toEqual(["K:Am transpose=-3"]);
  });

  test("replaces transpose= in the middle of the K: line", () => {
    const s = song(["X:1", "T:t", "K:Am fgp=1 transpose=0 tuning=0", "|C|"]);
    s.setTransposition(5);
    expect(startingWith(s, "K:")).toEqual(["K:Am fgp=1 transpose=5 tuning=0"]);
  });

  test("is repeatable", () => {
    const s = song(["X:1", "T:t", "K:Am fgp=1 transpose=0 tuning=0", "|C|"]);
    [5, -2, 12, 0].forEach((n) => s.setTransposition(n));
    expect(startingWith(s, "K:")).toEqual(["K:Am fgp=1 transpose=0 tuning=0"]);
  });

  test("leaves the custom transposition= parameter alone", () => {
    const s = song(["X:1", "T:t", "K:Am transposition=3", "|C|"]);
    s.setTransposition(5);
    expect(startingWith(s, "K:")).toEqual(["K:Am transposition=3 transpose=5"]);
  });

  test("updates each K: line once, even when two lines are identical", () => {
    const s = song(["X:1", "T:t", "K:Am", "|C|", "K:Am", "|D|"]);
    s.setTransposition(5);
    expect(startingWith(s, "K:")).toEqual(["K:Am transpose=5", "K:Am transpose=5"]);
  });

  test("inserts a K: line when the tune has none", () => {
    const s = song(["X:1", "T:t", "|C|"]);
    s.setTransposition(4);
    expect(linesOf(s)).toContain("K: transpose=4");
  });

  test("calls back with isSet and the new abc", () => {
    const s = song(["X:1", "T:t", "K:Am", "|C|"]);
    const cb = jest.fn();
    s.setTransposition(2, cb);
    expect(cb).toHaveBeenCalledWith({ isSet: true, abc: s.abc });
  });

  test("reports isSet when it had to insert a K: line", () => {
    const s = song(["X:1", "T:t", "|C|"]);
    const cb = jest.fn();
    s.setTransposition(2, cb);
    expect(cb).toHaveBeenCalledWith({ isSet: true, abc: s.abc });
  });
});

describe("getDistinctNotes / getDistinctPitches", () => {
  const withSequence = (entireNoteSequence) => {
    const s = song(["X:1", "T:t", "K:C", "|C|"]);
    s.entireNoteSequence = entireNoteSequence;
    return s;
  };

  test("returns each note name once, without octave marks", () => {
    const s = withSequence([{ noteName: "C" }, { noteName: "C" }, { noteName: "Gb" }, { noteName: "Db5" }]);
    expect(s.getDistinctNotes()).toEqual(["C", "Gb", "Db"]);
  });

  test("skips rests and names that do not start with a letter, instead of throwing", () => {
    const s = withSequence([{ noteName: "C" }, {}, { noteName: undefined }, { noteName: "" }, { noteName: "5" }, { noteName: "^" }]);
    expect(() => s.getDistinctNotes()).not.toThrow();
    expect(s.getDistinctNotes()).toEqual(["C"]);
  });

  test("returns each pitch once and drops rests", () => {
    const s = withSequence([{ pitchIndex: 62 }, { pitchIndex: 62 }, {}, { pitchIndex: 64 }]);
    expect(s.getDistinctPitches()).toEqual([62, 64]);
  });

  test("returns undefined before the note sequence exists", () => {
    const s = song(["X:1", "T:t", "K:C", "|C|"]);
    s.entireNoteSequence = undefined;
    expect(s.getDistinctNotes()).toBeUndefined();
    expect(s.getDistinctPitches()).toBeUndefined();
  });
});

describe("tunings come from the instrument", () => {
  const withTuning = (n, extra) => song(["X:1", "T:t", `K:C tuning=${n}`, "|C|"], extra);

  test("tuning=N indexes into the instrument's tunings", () => {
    const s = withTuning(1, { possibleTunings: ["Solo", "Duo", "Trio"] });
    expect([s.tuning, s._tuning, s.original.tuning]).toEqual([1, "Duo", 1]);
  });

  test("an instrument with fewer tunings ignores an index it does not have", () => {
    const s = withTuning(1, { possibleTunings: ["Solo"] });
    expect(s.tuning).toBe(0);
    expect(s._tuning).toBeUndefined();
    expect(s.original.tuning).toBe(0);
  });

  test("an instrument with more tunings accepts indexes past 2", () => {
    const s = withTuning(4, { possibleTunings: ["a", "b", "c", "d", "e"] });
    expect([s.tuning, s._tuning]).toEqual([4, "e"]);
  });

  test("a multi-digit index is read whole (tuning=12 used to be read as 1)", () => {
    expect(withTuning(12).tuning).toBe(0);
    const s = withTuning(12, { possibleTunings: Array.from({ length: 13 }, (_, i) => `t${i}`) });
    expect(s.tuning).toBe(12);
  });

  test("uses the tunings of the player's instrument when none are given", () => {
    const playerInstance = { instrument: { possibleTunings: ["Only"] }, isEnabled: {} };
    const s = withTuning(0, { possibleTunings: undefined, playerInstance });
    expect(s._tuning).toBe("Only");
  });

  test("knows no tunings, and ignores tuning=, when there is no instrument", () => {
    const s = withTuning(1, { possibleTunings: undefined });
    expect(s.possibleTunings).toEqual([]);
    expect(s.tuning).toBe(0);
  });
});
