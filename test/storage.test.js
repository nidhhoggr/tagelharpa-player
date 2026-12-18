import Storage from "../src/js/storage";

function fakeLocalStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    clear() {
      if (this !== global.window.localStorage) throw new TypeError("Illegal invocation");
      Object.keys(data).forEach((k) => delete data[k]);
    },
  };
}

beforeEach(() => {
  global.window = { localStorage: fakeLocalStorage({ other: "keep me", player: '{"a":1}' }) };
});

describe("Storage.clear", () => {
  test("can be called as a method without throwing", () => {
    const storage = new Storage({ namespace: "player" });
    expect(() => storage.clear()).not.toThrow();
  });

  test("clears its own namespace", () => {
    const storage = new Storage({ namespace: "player" });
    storage.clear();
    expect(storage.get()).toBeUndefined();
  });

  test("leaves other namespaces alone", () => {
    new Storage({ namespace: "player" }).clear();
    expect(window.localStorage.getItem("other")).toBe("keep me");
  });
});

describe("Storage get/set", () => {
  test("round-trips JSON", () => {
    const storage = new Storage({ namespace: "player" });
    storage.set({ b: 2 });
    expect(storage.get()).toEqual({ b: 2 });
    storage.setMerge({ key: "c", val: 3 });
    expect(storage.get()).toEqual({ b: 2, c: 3 });
  });
});
