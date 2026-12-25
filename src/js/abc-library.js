import config from "config";
import utils from "folktabs-core/src/js/utils";
import { buildBundledTunes } from "folktabs-core/src/js/bundled-tunes";

const { debugErr } = utils({from: "songs"});

//The only part of the song list that needs webpack (require.context), kept on its own so the
//rest (songs.js) can be tested without it.
const context = require.context("./../abc/", true, /\.abc$/);

const isDMCACompliant = (filename) => !(config.environment === "prod" && filename.includes("dmca-"));

export const bundledTunes = buildBundledTunes({
  keys: context.keys(),
  load: (key) => context(key),
  isCompliant: isDMCACompliant,
  debug: debugErr,
});
