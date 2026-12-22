import _ from 'lodash';
import abcTransposer from "abc-transposer";
import "../scss/app.scss";
import config from "config";
import tippy from 'tippy.js';
import ldCover from "ldcover/dist/ldcv.min.js";
import abcjs from "./abcjs";
import "./abcjs/abcjs-audio.css";
import "../scss/audio.css";
import "../scss/vanilla-js-dropdown.css";
import ABCSongs from "./songs";
import ABCSong from "./song";
import ABCPlayer from "./player";
import Instrument from "./instruments/tagelharpa";
import Storage from "./storage";
import HPS from "./hps";
import StateManagement from "./state";
import "tippy.js/dist/tippy.css";
import CustomSelect from "./vanilla-js-dropdown";
import "ldcover/dist/ldcv.min.css";
import "lite-youtube-embed/src/lite-yt-embed.css";
import "lite-youtube-embed/src/lite-yt-embed.js";

const stateMgr = new StateManagement({options: config});
const songs = new ABCSongs({
  ioc: {
    ABCSong,
    Storage,
  }
});
const abcPlayer = new ABCPlayer({
  abcjs,
  abcTransposer,
  songs,
  ioc: {//classes that need instantation (inversion of control)
    Instrument,
    HPS,
    CustomSelect,
    ldCover,
    Storage,
    tippy,
  },
  stateMgr,
  options: config
});
abcPlayer.load().then(({player}) => {
  player.tooltipify();
});

//Keeps the app for offline use, and lets it be installed (the service worker is built by webpack in production)
if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
