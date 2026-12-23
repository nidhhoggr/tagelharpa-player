# Tagelharpa Player

## Features

* Bootstrapped with [Webpack4 Boiler Plate](https://weareathlon.github.io/frontend-webpack-boilerplate/)
* Built on top of a customized version of [ABCJS](https://paulrosen.github.io/abcjs/)
* Build with local ABC files and add more ABC songs at runtime.
* Page View Mode to view the entire song in portait view instead of in a sliding scroller.
* Full Screen Mode with mobile compatibility in mind.
* Disable Repeating Segments to remove any repeating bars. This helps when you need to learn the song without scrolling everywhere.
* Realtime compatibility shows which notes are incompatible with the selected tuning.
* Eight tunings, each with its own range, note diagram and scrolling notes (see [Tunings](#tunings)).
* All three strings are bowed, so the strings the melody is not on ring open, as they do on the instrument (see [Open strings](#open-strings)).
* Open a tune and it starts playing at once: the audio is made in the background and the first seconds play while the rest is still being built.
* The player's state (tune, tempo, transposition, tuning, page view, open strings) is kept in the URL, so a link opens the player as you left it.
* Works on a phone: the controls are centred, a tune does not take over the screen when it starts, and the scrolling notes scroll by touch or wheel.
* Installable, and works offline: a service worker keeps the files of the build, and a new version is picked up when there is a connection.
* The tests run on GitHub Actions (Node 20 and 22) for every push and pull request to `master`.
* **Simple setup** instructions
  * Start development of a project right away with *simple*, *configured*, *browser synced*, *linter monitored* asset files.
* Example assets directory for reference and **demo** building of:
  * *JavaScript*
  * *SASS*
  * *Images*
  * *Fonts*
* Support for **assets optimization** for production:
  * **Minification** of *JavaScript* and *CSS* files.
  * **Inline** **images** / **fonts** files having file size below a *configurable* threshold value.
* Code style and formatting **linters** configuration and setup for:
  * *SASS*
  * *JavaScript*
* Latest [Webpack 4](https://github.com/webpack/webpack) - *JavaScript* module bundler.
* Latest [SASS/CSS](https://github.com/sass/node-sass) compiler based on `node-sass` which provides bindings to `libsass`.
* Latest [Babel 7](https://github.com/babel/babel) (`@babel/core`) - JavaScript compiler - _Use next generation JavaScript, today._
* Configured and ready to use **BrowserSync** plugin - `browser-sync-webpack-plugin`

## Custom ABC Directives

### BPM

* The BPM can be controlled using native abcjs implementation with major difficulties. A convenience directive was added to simplify this.
* The directive must be wrapped in double qoutes
```
Q: "BPM=100"
```

### Transposition

* Not reccomended, it's instead ideal to transpose the song to your preference before adding it to the player. 
* This will add additional steps to the rendering process which could introduce bugs and slower load times.
* This can be added to the Key header (K:) but do not specify this header twice or one will be ignored (as with all headers).
```
K: Amin transpose=1
```
### Setting the instrument tuning

* You can specify an integer value for tuning, which is the position of the tuning in the list under [Tunings](#tunings).

```
K: Amin tuning=1
```

### Ommiting DMCA protected Songs

This is useful when you want to load a song in the loader without both committing it to git and deploying it to your production environment. I have several songs that are copyrighted and would otherwise feel best not making them available to the general public, yet still want it to load in my non-production environment:

> simply prefix the filename with `dmca-{songnamehere}.abc`

### Disabling Songs

This is useful when you want to disable a song without completely removing it from your project directory. Any file matching this criteria won't load in any environment(prod, dev or mobile) nor be commited to version control.

> simply prefix the filename with `disabled-{songnamehere}.abc` or put it in the `src/abc/disabled` folder.

## Tunings

The strings are tuned in a fourth and a fifth, and the range played is every semitone from the lowest string to an octave above the highest. The Lower and Raise buttons go through the tunings in this order, and wrap around:

| `tuning=` | Tuning | Strings |
|---|---|---|
| `0` | gCG (the default) | G3 C4 G4 |
| `1` | DAD | D3 A3 D4 |
| `2` | CGC | C3 G3 C4 |
| `3` | BF#B | B2 F#3 B3 |
| `4` | BEB | B3 E4 B4 |
| `5` | A#D#A# | A#3 D#4 A#4 |
| `6` | ADA | A3 D4 A4 |
| `7` | G#C#G# | G#3 C#4 G#4 |

`gCG`, `G#C#G#`, `ADA`, `A#D#A#` and `BEB` are the same tuning moved up by semitones; `DAD`, `CGC` and `BF#B` go up a fifth and then a fourth. A tune with notes outside the range of the tuning shows them as incompatible. The tuning is in the URL (`cci`).

The tunings, and the note diagram and the scrolling notes of each, are made from the notes of their strings: to add one, add it to `TUNINGS` in `src/js/instruments/tagelharpa.js`, and a style for it (named by `getTuningAbbr`) in `src/scss/app.scss` and `src/scss/scrollingnotes.scss`.

## Open strings

All three strings are bowed at once, so a string that the melody is not on sounds as an open drone, and stops while the melody is on it. The Open strings group has an `All` button, which turns all three off and on, and a button each for the two lowest strings (`1` and `2`). The state is in the URL: `dro` (on) and `drd` (the strings that are off, as a mask: string 1 is 1, string 2 is 2).

What they do can be set in `instrument` in `src/js/config/base.js`:

* `openStringMode`: `"others"` (the default) rings the strings the melody is not on, `"all"` rings all three all the time like a drone, `"off"` has none.
* `openNotesOnOwnString`: `true` (the default) plays the C and the G that are the open notes of the strings above on those strings, open; `false` plays them stopped on the string below, as the note diagram shows them.
* `openStringsRingInRests`: `true` (the default) keeps the open strings ringing through the rests of the tune.

## Instruments

The three players (Sackpipa, Tagelharpa and GHB) are copies of one codebase, and are kept so that everything but the instrument is the same file in each. What differs is the markup (`src/index.html`), the styles, the config, the images and the instrument, which is a class in `src/js/instruments/` that extends `base.js`. It supplies the tunings and the notes of each, the plugs and the drones, and says which of these the instrument has (its `capabilities`), so that the player has no code of its own for any one instrument.

## Requirements

* `node` : `^10 || ^12 || >=14`
* `npm`

# Setup

## Installation

1. Install all dependencies using `npm` clean install. 

```sh 
$ npm ci
```

> More on the clean install npm command can be read here [`npm ci`](https://docs.npmjs.com/cli/ci.html)

> You can still use `npm install` in cases the `npm ci` raises system error due to specific platform incompatibilities.

## Development / Build Assets

### Assets Source

* ABC files are located under `/src/abc/`
* _SASS_ files are located under `/src/scss/`
* _JavaScript_ files with support of _ES6 / ECMAScript 2016(ES7)_ files are located under `/src/js/`
* _Image_ files are located under `/src/images/`
* _Font_ files are located under `/src/fonts/`
* _HTML_ files are located under `/src/`

### Build Assets

```sh
$ npm run build
```

### Enable Source Files Watcher

```sh
$ npm run watch
```

> Define any other files that needs syncing in `files:[]` section under `BrowserSyncPlugin` in `webpack.config.js`

*BrowserSync UI* can be reached by default on this location: http://localhost:3001

## Testing

```
npm test
```

Jest runs the tests in `test/` (the vendored `src/js/abcjs` suite is not included).
Tests marked `test.failing` document known bugs: the suite stays green, and the change that
fixes a bug turns its test into a plain `test`. `npm run lint-js` lints `src/js/`.

The same tests run on GitHub Actions (`.github/workflows/test.yml`).
