const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

//Fills the placeholders of the service worker (src/sw.js): the files of the build to keep for offline use,
//and a version made from their names and contents, so that a changed build replaces what was kept.
function renderServiceWorker(template, files, version) {
  return template
    .replace('__VERSION__', version)
    .replace('__PRECACHE__', JSON.stringify(files, null, 2));
}

class ServiceWorkerPlugin {
  constructor({ template, filename = 'sw.js', exclude = [/\.map$/, /(^|\/)sw\.js$/, /(^|\/)\.[^/]*$/] } = {}) {
    this.template = template;
    this.filename = filename;
    this.exclude = exclude;
  }

  apply(compiler) {
    compiler.hooks.emit.tapAsync('ServiceWorkerPlugin', (compilation, callback) => {
      const names = Object.keys(compilation.assets)
        .filter((name) => !this.exclude.some((pattern) => pattern.test(name)))
        .sort();
      const hash = crypto.createHash('sha1');
      names.forEach((name) => {
        hash.update(name);
        hash.update(compilation.assets[name].source());
      });
      const files = ['./'].concat(names);
      const source = renderServiceWorker(fs.readFileSync(path.resolve(this.template), 'utf8'), files, hash.digest('hex').slice(0, 12));
      // eslint-disable-next-line no-param-reassign
      compilation.assets[this.filename] = { source: () => source, size: () => source.length };
      callback();
    });
  }
}

module.exports = ServiceWorkerPlugin;
module.exports.renderServiceWorker = renderServiceWorker;
