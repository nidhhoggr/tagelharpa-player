import _ from "lodash";

//Turns the list of bundled .abc files into the tunes the player starts with: the file names
//and the abc text, in matching order. It takes the file list and loader as arguments (instead
//of calling webpack's require.context itself, see abc-library.js) so it can be tested.
//
//keys: the file names, like "./Some_Tune.abc"
//load: key => abc text
//isCompliant: bundled files may be left out (the DMCA ones in a prod build)
export function buildBundledTunes({keys, load, isCompliant = () => true, debug = () => {}}) {
  //tunes are listed by their lowerFirst'ed name, and loaded by their real one
  const realNames = {};
  keys.filter(key => !key.includes("disabled")).forEach(key => {
    realNames["./" + _.lowerFirst(key.substring(2))] = key;
  });

  const abcFiles = [];
  const abcSongs = [];
  Object.keys(realNames).sort((a, b) => a.localeCompare(b)).forEach(listedName => {
    const file = realNames[listedName];
    if (!isCompliant(file.replace("./", ""))) {
      debug(`Omitting ${file} from DCMA non-compliance`);
      return;
    }
    const abc = load(file);
    if (abc) {
      abcFiles.push(file);
      abcSongs.push(abc);
    }
  });
  return {abcFiles, abcSongs};
}
