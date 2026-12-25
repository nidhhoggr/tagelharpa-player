//The parts of the player that the tagelharpa uses. The rest of the player is tested in folktabs-core.
import makePlayer from "folktabs-core/test/support/makePlayer";
import Tagelharpa from "../src/js/instruments/tagelharpa";
import { instrument as tagelharpaConfig } from "../src/js/config/base";

describe("a player with the tagelharpa", () => {
  const pitchToNoteName = require("folktabs-core/src/js/abcjs/src/synth/pitch-to-note-name");

  //the tagelharpa has one tuning and neither plugs nor drones
  function playerWithTagelharpa() {
    const player = makePlayer();
    player.instrument = new Tagelharpa({ ...tagelharpaConfig, pitchToNoteName });
    player._updateTuning = jest.fn((index) => {
      player.instrument.setTuningKey(player.instrument.possibleTunings[index]);
    });
    return player;
  }

  test("tuningDown and tuningUp wrap onto the only tuning", () => {
    const player = playerWithTagelharpa();
    for (let i = 0; i < 3; i++) {
      player.tuningDown();
      player.tuningUp();
    }
    expect(player.instrument.possibleTunings).toEqual(["gCG"]);
    expect(player.instrument.tuningKey).toBe("gCG");
    expect(player.instrument.tuningKeyIndex).toBe(0);
    expect(player._updateTuning.mock.calls.map(([index]) => index)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("the pitch range stays G to G", () => {
    const player = playerWithTagelharpa();
    player.tuningDown();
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
