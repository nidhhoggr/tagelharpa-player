import CustomSelect from "../src/js/vanilla-js-dropdown";
import { installFakeDom } from "./support/fakeDom";

function build(onChange) {
  const dom = installFakeDom(["One", "Two", "Three"]);
  const events = [];
  dom.select.addEventListener("change", (e) => events.push(e));
  const selector = new CustomSelect({ elem: dom.select, onChange });
  const item = (i) => dom.root.querySelector(`.js-Dropdown-list li[data-index="${i}"]`);
  const title = () => dom.root.querySelector(".js-Dropdown-title").textContent;
  return { ...dom, selector, events, item, title };
}

describe("CustomSelect.selectByIndex", () => {
  test("a click on an item reports the change", () => {
    const onChange = jest.fn();
    const { item, events, title } = build(onChange);
    item(2).click();
    expect(onChange).toHaveBeenCalledWith(2);
    expect(events).toHaveLength(1);
    expect(title()).toBe("Three");
  });

  test("selecting by index reports the change, as a click does", () => {
    const onChange = jest.fn();
    const { selector } = build(onChange);
    selector.selectByIndex(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(1);
  });

  test("silent selects without reporting a change", () => {
    const onChange = jest.fn();
    const { selector, events, select, item, title } = build(onChange);
    selector.selectByIndex(2, { silent: true });
    expect(onChange).not.toHaveBeenCalled();
    expect(events).toHaveLength(0);
    //but the dropdown shows it
    expect(title()).toBe("Three");
    expect(select.options.selectedIndex).toBe(2);
    expect(item(2).classList.contains("is-selected")).toBe(true);
    expect(item(0).classList.contains("is-selected")).toBe(false);
    expect(selector.getSelectedIndex()).toBe(2);
  });

  test("silent is not sticky: the next click or selectByIndex reports again", () => {
    const onChange = jest.fn();
    const { selector, item } = build(onChange);
    selector.selectByIndex(1, { silent: true });
    item(2).click();
    selector.selectByIndex(0);
    expect(onChange.mock.calls).toEqual([[2], [0]]);
  });

  test("a silent select that finds no item leaves nothing silenced", () => {
    const onChange = jest.fn();
    const { selector, item } = build(onChange);
    selector.selectByIndex(99, { silent: true });
    item(1).click();
    expect(onChange).toHaveBeenCalledWith(1);
  });
});
