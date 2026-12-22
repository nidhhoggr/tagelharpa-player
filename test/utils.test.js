import utils from "../src/js/utils";

const { isSafeFilename, parseYTVideoId } = utils({ from: "test" });

describe("isSafeFilename", () => {
  test.each(["good-tune", "Tune_01", "a", "ABC-123_def"])("accepts %p", (name) => {
    expect(isSafeFilename(name)).toBe(true);
  });

  test.each([
    "",
    "../x",
    "../../../evil-bucket/x",
    "a/b",
    "a\\b",
    "a.b",
    "a b",
    'a"b',
    "a?b",
    "a#b",
    "a%2e%2e",
    "a\n",
    "tune.abc",
  ])("rejects %p", (name) => {
    expect(isSafeFilename(name)).toBe(false);
  });

  test.each([undefined, null, 5, ["a"], { a: 1 }])("rejects non-string %p", (value) => {
    expect(isSafeFilename(value)).toBe(false);
  });
});

describe("parseYTVideoId", () => {
  const id = "dQw4w9WgXcQ";

  test.each([
    `https://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/watch?v=${id}&t=5`,
    `https://youtu.be/${id}`,
    `https://youtu.be/${id}?t=5`,
    `https://www.youtube.com/embed/${id}`,
  ])("extracts the id from %s", (url) => {
    expect(parseYTVideoId(url)).toBe(id);
  });

  test.each([
    "https://example.com/video",
    "https://youtu.be/tooshort",
    "https://youtu.be/waytoolongtobeanid",
    "",
  ])("returns false for %p", (url) => {
    expect(parseYTVideoId(url)).toBe(false);
  });

  test.each([undefined, null, 5])("returns false for non-string %p", (value) => {
    expect(parseYTVideoId(value)).toBe(false);
  });

  // An 11-character "id" containing quote or angle-bracket characters used to be accepted,
  // which allowed attribute injection when it was interpolated into HTML.
  test.each(['https://youtu.be/ab"cdefghij', "https://youtu.be/ab<cdefghij", "https://youtu.be/ab cdefghij"])(
    "rejects ids with unsafe characters: %p",
    (url) => {
      expect(parseYTVideoId(url)).toBe(false);
    }
  );
});

describe("timeoutElOp", () => {
  const { timeoutElOp } = utils({ from: "test" });
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("runs fn on an element that is already there", () => {
    const el = { id: "here" };
    const fn = jest.fn();
    timeoutElOp({ el, fn });
    jest.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledWith(el);
  });

  test("keeps polling a getter until the element exists, then stops", () => {
    const el = { id: "later" };
    let calls = 0;
    const getter = jest.fn(() => (++calls >= 3 ? el : null));
    const fn = jest.fn();
    timeoutElOp({ el: getter, fn });
    jest.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(el);
    expect(getter).toHaveBeenCalledTimes(3);
  });

  test("gives up after the retries and leaves no interval running", () => {
    const getter = jest.fn(() => null);
    const fn = jest.fn();
    timeoutElOp({ el: getter, fn, retries: 4 });
    jest.advanceTimersByTime(60000);
    expect(fn).not.toHaveBeenCalled();
    expect(getter).toHaveBeenCalledTimes(5);//the first try plus 4 retries
    expect(jest.getTimerCount()).toBe(0);
  });

  test("polls at most every 500ms", () => {
    const getter = jest.fn(() => null);
    timeoutElOp({ el: getter, fn: jest.fn(), timeout: 300 });
    jest.advanceTimersByTime(300);
    expect(getter).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10000);
    timeoutElOp({ el: getter, fn: jest.fn(), timeout: 5000 });
    getter.mockClear();
    jest.advanceTimersByTime(1000);
    expect(getter).toHaveBeenCalledTimes(2);//capped at 500ms, not the 5000 asked for
  });
});

describe("clickBinder", () => {
  const { clickBinder } = utils({ from: "test" });
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function fakeEl() {
    const handlers = {};
    return {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      fire: (name) => handlers[name]?.({}),
      handlers,
    };
  }

  test("a click calls eventCb once with no argument", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb });
    el.fire("click");
    expect(eventCb).toHaveBeenCalledTimes(1);
    expect(eventCb).toHaveBeenCalledWith();
  });

  test("holding the mouse does not repeat unless asked to", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb });
    expect(el.handlers.pointerdown).toBeUndefined();
    el.fire("pointerdown");
    jest.advanceTimersByTime(2000);
    expect(eventCb).not.toHaveBeenCalled();
  });

  test("with repeat, nothing happens until the button has been held a moment, then eventCb(1) repeats until it is released", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb, repeat: true });
    el.fire("pointerdown");
    jest.advanceTimersByTime(399);
    expect(eventCb).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1 + 120 * 3);
    expect(eventCb.mock.calls).toEqual([[1], [1], [1]]);
    el.fire("pointerup");
    jest.advanceTimersByTime(2000);
    expect(eventCb).toHaveBeenCalledTimes(3);
  });

  test("with repeat, a long hold ramps up to steps of 5", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb, repeat: true });
    el.fire("pointerdown");
    jest.advanceTimersByTime(400 + 120 * 12);
    expect(eventCb.mock.calls.map(([by]) => by)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5, 5]);
  });

  test("a quick click before the hold starts is one step and starts no repeating", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb, repeat: true });
    el.fire("pointerdown");
    jest.advanceTimersByTime(100);
    el.fire("pointerup");
    el.fire("click");
    jest.advanceTimersByTime(2000);
    expect(eventCb.mock.calls).toEqual([[]]);
  });

  test("the click that ends a hold that repeated is not one more step, but the next click is", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb, repeat: true });
    el.fire("pointerdown");
    jest.advanceTimersByTime(400 + 120 * 2);
    el.fire("pointerup");
    el.fire("click");
    expect(eventCb).toHaveBeenCalledTimes(2);
    el.fire("click");
    expect(eventCb).toHaveBeenCalledTimes(3);
  });

  test("with repeat, leaving the element stops it and a second press does not stack timers", () => {
    const el = fakeEl();
    const eventCb = jest.fn();
    clickBinder({ el, eventCb, repeat: true });
    el.fire("pointerdown");
    el.fire("pointerdown");
    jest.advanceTimersByTime(400 + 120);
    expect(eventCb).toHaveBeenCalledTimes(1);
    el.fire("pointerleave");
    jest.advanceTimersByTime(2000);
    expect(eventCb).toHaveBeenCalledTimes(1);
  });
});
