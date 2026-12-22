import StateManagement from "../src/js/state";

// onAssessState writes the player's state into the URL and storage
function assess(instrument) {
  const written = [];
  global.window = { location: { search: "" } };
  global.history = { replaceState: jest.fn() };
  const playerInstance = {
    tempo: 100,
    transposition: 0,
    currentTuneIndex: 3,
    instrument,
    instrumentOptions: { isFirstGroupPlugged: true, isSecondGroupPlugged: false },
    isEnabled: {},
    getCurrentTuningIndex: () => 1,
    storage: { setMerge: ({ key, val }) => written.push([key, val]) },
  };
  new StateManagement({ options: {} }).onAssessState({ playerInstance });
  return Object.fromEntries(written);
}

describe("onAssessState and the plugs", () => {
  test("each plug is saved by its own parameter", () => {
    const state = assess({
      getPlugSlots: () => [{ index: 0, param: "fgp", plugged: true }, { index: 1, param: "sgp", plugged: false }],
    });
    expect(state).toMatchObject({ fgp: 1, sgp: 0, cci: 1, cti: 3, ct: 100 });
  });

  test("they are not saved for an instrument without", () => {
    const state = assess({ getPlugSlots: () => [] });
    expect(state).not.toHaveProperty("fgp");
    expect(state).not.toHaveProperty("sgp");
    expect(state).toMatchObject({ cci: 1, cti: 3, ct: 100 });
  });
});
