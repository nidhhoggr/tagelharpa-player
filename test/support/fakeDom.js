// Just enough of a DOM to build the custom dropdown and click its items, so the dropdown
// can be tested without a browser. It mirrors the one browser rule that matters here:
// element.click() does nothing while that same element is already handling a click.
class FakeClassList {
  constructor(el) { this.el = el; this.names = new Set(); }
  add(...names) { names.forEach((n) => this.names.add(n)); }
  remove(...names) { names.forEach((n) => this.names.delete(n)); }
  toggle(name) { if (this.names.has(name)) this.names.delete(name); else this.names.add(name); }
  contains(name) { return this.names.has(name); }
}

function matchesCompound(el, compound) {
  const [, tag = "", rest = ""] = compound.match(/^([a-zA-Z]*)(.*)$/);
  if (tag && el.tagName !== tag.toUpperCase()) return false;
  const attr = rest.match(/\[([\w-]+)="([^"]*)"\]/);
  if (attr && el.getAttribute(attr[1]) !== attr[2]) return false;
  const classes = rest.replace(/\[[^\]]*\]/, "").split(".").filter(Boolean);
  return classes.every((c) => el.classList.contains(c));
}

function matches(el, selector) {
  const parts = selector.trim().split(/\s+/);
  if (!matchesCompound(el, parts.pop())) return false;
  let ancestor = el.parentNode;
  while (parts.length && ancestor) {
    if (matchesCompound(ancestor, parts[parts.length - 1])) parts.pop();
    ancestor = ancestor.parentNode;
  }
  return parts.length === 0;
}

export class FakeElement {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.classList = new FakeClassList(this);
    this.style = {};
    this.textContent = "";
    this.parentNode = null;
    this.clickInProgress = false;
  }
  //as in a browser, writing either one changes what the other reads
  get innerText() { return this.textContent; }
  set innerText(value) { this.textContent = value; }
  get dataset() {
    const data = {};
    Object.keys(this.attrs).filter((k) => k.startsWith("data-")).forEach((k) => { data[k.slice(5)] = this.attrs[k]; });
    return data;
  }
  get className() { return [...this.classList.names].join(" "); }
  set className(value) { this.classList.names = new Set(String(value).split(" ").filter(Boolean)); }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  insertBefore(child) { child.parentNode = this; this.children.push(child); return child; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  dispatchEvent(event) {
    for (let el = this; el; el = el.parentNode) {
      (el.listeners[event.type] || []).forEach((fn) => fn(event));
    }
    return true;
  }
  contains(node) {
    for (let el = node; el; el = el.parentNode) if (el === this) return true;
    return false;
  }
  querySelectorAll(selector) {
    const found = [];
    const walk = (el) => el.children.forEach((c) => { if (matches(c, selector)) found.push(c); walk(c); });
    walk(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  click() {
    if (FakeElement.clickGuard && this.clickInProgress) return;
    this.clickInProgress = true;
    try {
      this.dispatchEvent({ type: "click", target: this, preventDefault() {} });
    }
    finally {
      this.clickInProgress = false;
    }
  }
}

//set to false to model an engine that lacks the browser's click re-entrancy guard
FakeElement.clickGuard = true;

// A <select> with the given option titles, attached to a page. Installs the globals the
// dropdown reaches for; returns what a test needs to drive it.
export function installFakeDom(titles = ["A", "B", "C"]) {
  const root = new FakeElement("body");
  const documentListeners = [];
  //CustomEvent is a global only from Node 19; the dropdown does `new CustomEvent('change')`
  if (typeof global.CustomEvent === "undefined") {
    global.CustomEvent = class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail ?? null; } };
  }
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    addEventListener: (type, fn) => documentListeners.push([type, fn]),
    querySelector: (selector) => root.querySelector(selector),
  };
  const select = new FakeElement("select");
  select.options = titles.map((t, i) => ({ textContent: t, value: String(i) }));
  //a browser turns what is assigned to selectedIndex into a number
  let selected = 0;
  Object.defineProperty(select.options, "selectedIndex", { get: () => selected, set: (v) => { selected = Number(v); } });
  //as in a browser, select.selectedIndex and select.options.selectedIndex are the same value
  Object.defineProperty(select, "selectedIndex", { get: () => select.options.selectedIndex });
  select.getElementsByTagName = () => [];
  root.appendChild(select);
  return { select, root, changeEvents: () => select.listeners.change || [] };
}
