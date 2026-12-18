import HPS from "../src/js/hps";

// isHoveringWithinWrapper only needs this.wrapper, so it is called on a stand-in
const isHovering = (wrapper, e) => HPS.prototype.isHoveringWithinWrapper.call({ wrapper }, e);

describe("isHoveringWithinWrapper", () => {
  const inside = { id: "inside" };
  const outside = { id: "outside" };
  const wrapper = { contains: (node) => node === inside };

  test("is true for an event whose target is inside the wrapper", () => {
    expect(isHovering(wrapper, { target: inside })).toBe(true);
  });

  test("is true for the wrapper itself", () => {
    expect(isHovering(wrapper, { target: wrapper })).toBe(true);
  });

  test("is false for an event outside the wrapper", () => {
    expect(isHovering(wrapper, { target: outside })).toBe(false);
  });

  test("works without the legacy e.path (removed from Chrome in v109)", () => {
    const e = { target: inside };
    expect(e.path).toBeUndefined();
    expect(isHovering(wrapper, e)).toBe(true);
  });

  test("is false without an event, a target, or a wrapper", () => {
    expect(isHovering(wrapper, undefined)).toBe(false);
    expect(isHovering(wrapper, {})).toBe(false);
    expect(isHovering(undefined, { target: inside })).toBe(false);
  });
});
