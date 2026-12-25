//The parts of the player that the tagelharpa uses. The rest of the player is tested in folktabs-core.
import makePlayer from "folktabs-core/test/support/makePlayer";
import Tagelharpa from "../src/js/instruments/tagelharpa";
import { instrument as tagelharpaConfig } from "../src/js/config/base";

describe("a player with the tagelharpa", () => {
  const pitchToNoteName = require("folktabs-core/src/js/abcjs/src/synth/pitch-to-note-name");

  //the tagelharpa has eight tunings, and no plugs
  function playerWithTagelharpa() {
    const player = makePlayer();
    player.instrument = new Tagelharpa({ ...tagelharpaConfig, pitchToNoteName });
    player._updateTuning = jest.fn((index) => {
      player.instrument.setTuningKey(player.instrument.possibleTunings[index]);
    });
    return player;
  }

  test("tuningDown goes through the tunings and wraps to the first, tuningUp goes back the other way", () => {
    const player = playerWithTagelharpa();
    const { possibleTunings } = player.instrument;
    expect(possibleTunings).toHaveLength(8);
    for (let i = 0; i < possibleTunings.length; i++) player.tuningDown();
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([1, 2, 3, 4, 5, 6, 7, 0]);
    expect(player.instrument.tuningKey).toBe("gCG");
    player._updateTuning.mockClear();
    for (let i = 0; i < 3; i++) player.tuningUp();
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([7, 6, 5]);
    expect(player.instrument.tuningKey).toBe("A#D#A#"); //wrapped under the first
  });

  test("the pitch range follows the tuning", () => {
    const player = playerWithTagelharpa();
    expect(player.instrument.pitchRange).toEqual({ min: 55, max: 79, total: 24 });
    player.tuningDown(); //DAD
    expect(player.instrument.tuningKey).toBe("DAD");
    expect(player.instrument.pitchRange).toEqual({ min: 50, max: 74, total: 24 });
    player.tuningUp();
    expect(player.instrument.pitchRange).toEqual({ min: 55, max: 79, total: 24 });
  });

  test("it has no plugs, and drones for its strings", () => {
    const player = playerWithTagelharpa();
    expect(player.getPlugs()).toEqual([]);
    expect(player.hasPlugs()).toBe(false);
    expect(player.hasDrones()).toBe(true); //its open strings
  });

  test("fgp and sgp in the URL do nothing", () => {
    const player = playerWithTagelharpa();
    player.clientParams = { fgp: "0", sgp: "1" };
    const toSet = player.evaluateClientParams();
    expect(JSON.stringify(toSet)).not.toMatch(/GroupPlugged/);
  });
});
