const fs = require("fs");
const path = require("path");
const ServiceWorkerPlugin = require("../build/ServiceWorkerPlugin");

const { renderServiceWorker } = ServiceWorkerPlugin;
const template = fs.readFileSync(path.resolve(__dirname, "../src/sw.js"), "utf8");

describe("the service worker template", () => {
  test("has both placeholders, and each once", () => {
    expect(template.split("__VERSION__")).toHaveLength(2);
    expect(template.split("__PRECACHE__")).toHaveLength(2);
  });

  test("renders into a script that parses, with the files and the version in it", () => {
    const source = renderServiceWorker(template, ["./", "index.html", "js/app.js"], "abc123");
    expect(source).not.toMatch(/__VERSION__|__PRECACHE__/);
    expect(() => new Function(source)).not.toThrow(); // eslint-disable-line no-new-func
    expect(source).toContain('const VERSION = "abc123";');
    expect(source).toContain('"js/app.js"');
  });
});

describe("the plugin", () => {
  function run(assets, options = {}) {
    let emit;
    const compiler = { hooks: { emit: { tapAsync: (name, fn) => { emit = fn; } } } };
    new ServiceWorkerPlugin({ template: path.resolve(__dirname, "../src/sw.js"), ...options }).apply(compiler);
    const compilation = { assets: Object.fromEntries(Object.entries(assets).map(([name, text]) => [name, { source: () => text }])) };
    emit(compilation, () => {});
    return compilation.assets["sw.js"].source();
  }

  test("keeps the files of the build, but not source maps or itself", () => {
    const source = run({ "index.html": "a", "js/app.js": "b", "js/app.js.map": "c", "sw.js": "old" });
    expect(source).toContain('"index.html"');
    expect(source).toContain('"js/app.js"');
    expect(source).not.toContain("app.js.map");
    expect(source).toContain('"./"');
  });

  test("leaves out hidden files such as .DS_Store, which the server does not serve", () => {
    const source = run({ "index.html": "a", "images/content/.DS_Store": "b", ".hidden": "c" });
    expect(source).toContain('"index.html"');
    expect(source).not.toContain("DS_Store");
    expect(source).not.toContain(".hidden");
  });

  test("the version follows the contents, so a changed build replaces the kept files", () => {
    const version = (source) => /const VERSION = "(\w+)"/.exec(source)[1];
    const first = version(run({ "js/app.js": "one" }));
    expect(version(run({ "js/app.js": "one" }))).toBe(first);
    expect(version(run({ "js/app.js": "two" }))).not.toBe(first);
  });
});
