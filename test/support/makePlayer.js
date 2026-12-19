import _ from "lodash";
import ABCPlayer from "../../src/js/player";
import Instrument from "../../src/js/instruments/tagelharpa";
import config from "./config";

const pitchToNoteName = require("../../src/js/abcjs/src/synth/pitch-to-note-name");

// An ABCPlayer with the browser pieces stubbed out, for testing its logic without a DOM or
// audio. The constructor needs window.location and AudioContext; everything else is injected.
// Each call gets its own copy of the config, because the constructor writes to it.
export default function makePlayer({ clientParams = {} } = {}) {
  global.window = { location: { hostname: "localhost", search: "" } };
  global.AudioContext = class {};

  const player = new ABCPlayer({
    abcjs: { synth: { pitchToNoteName } },
    abcTransposer: {},
    songs: {},
    ioc: {
      ldCover: class {},
      Storage: class {
        get() {}
        set() {}
        setMerge() {}
      },
    },
    stateMgr: { onAssessState: jest.fn() },
    options: _.cloneDeep(config),
  });

  player.instrument = new Instrument({ ...player.instrumentOptions });
  player.clientParams = clientParams;
  return player;
}
