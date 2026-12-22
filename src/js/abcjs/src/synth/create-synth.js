//    Copyright (C) 2019-2020 Paul Rosen (paul at paulrosen dot net)
//
//    Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
//    documentation files (the "Software"), to deal in the Software without restriction, including without limitation
//    the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
//    to permit persons to whom the Software is furnished to do so, subject to the following conditions:
//
//    The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
//
//    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
//    BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
//    NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
//    DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

var getNote = require('./load-note');
var createNoteMap = require('./create-note-map');
var registerAudioContext = require('./register-audio-context');
var activeAudioContext = require('./active-audio-context');
var supportsAudio = require('./supports-audio');
var pitchToNoteName = require('./pitch-to-note-name');
var instrumentIndexToName = require('./instrument-index-to-name');
var downloadBuffer = require('./download-buffer');
var placeNote = require('./place-note');

// The audio of a tune is mixed in slices of at most this long, so that the page is not frozen while it is made.
var MIX_SLICE_MS = 12;
// Play can start when this much of the tune is mixed (the rest is mixed while it plays).
var LEAD_SECONDS = 4;
// When playing before the whole tune is mixed, this much is played at a time.
var CHUNK_SECONDS = 3;

// TODO-PER: remove the midi tests from here: I don't think the object can be constructed unless it passes.
var notSupportedMessage = "MIDI is not supported in this browser.";

var defaultSoundFontUrl = "https://paulrosen.github.io/midi-js-soundfonts/FluidR3_GM/";


function CreateSynth() {
	var self = this;
	self.audioBufferPossible = undefined;
	self.directSource = []; // type: AudioBufferSourceNode
	self.startTimeSec = undefined; // the time (in seconds) that the audio started: used for pause to get the pausedTimeSec.
	self.pausedTimeSec = undefined; // the position (in seconds) that the audio was paused: used for resume.
	self.audioBuffers = []; // cache of the buffers so starting play can be fast.
	self.duration = undefined; // the duration of the tune in seconds.
	self.isRunning = false; // whether there is currently a sound buffer running.
	self.readyFrames = 0; // how many samples of the audio are final: the rest of the tune is still being mixed.
	self.isBuilt = false; // whether all of the tune is mixed.
	self.chunkTimer = null; // the timer that schedules the next part, when playing before the whole tune is mixed.

	// Load and cache all needed sounds
	self.init = function(options) {
		if (!options)
			options = {};
		registerAudioContext(options.audioContext); // This works no matter what - if there is already an ac it is a nop; if the context is not passed in, then it creates one.
		var startTime = activeAudioContext().currentTime;
		self.debugCallback = options.debugCallback;
		if (self.debugCallback)
			self.debugCallback("init called");
		self.audioBufferPossible = self._deviceCapable();
		if (!self.audioBufferPossible)
			return Promise.reject({ status: "NotSupported", message: notSupportedMessage});
		var params = options.options ? options.options : {};
		self.soundFontUrl = params.soundFontUrl ? params.soundFontUrl : defaultSoundFontUrl;
		self.millisecondsPerMeasure = options.millisecondsPerMeasure ? options.millisecondsPerMeasure : (options.visualObj ? options.visualObj.millisecondsPerMeasure(options.bpm) : 1000);
		self.pan = params.pan;
		self.meterSize = 1;
		if (options.visualObj) {
			self.flattened = options.visualObj.setUpAudio(params);
			var meter = options.visualObj.getMeterFraction();
			if (meter.den)
				self.meterSize = options.visualObj.getMeterFraction().num / options.visualObj.getMeterFraction().den;
		} else if (options.sequence)
			self.flattened = options.sequence;
		else
			return Promise.reject(new Error("Must pass in either a visualObj or a sequence"));
		self.sequenceCallback = params.sequenceCallback;
		self.callbackContext = params.callbackContext;
		self.onEnded = params.onEnded;

		var allNotes = {};
		var currentInstrument = instrumentIndexToName[0];
		self.flattened.tracks.forEach(function(track) {
			track.forEach(function(event) {
				if (event.cmd === "program" && instrumentIndexToName[event.instrument])
					currentInstrument = instrumentIndexToName[event.instrument];
				if (event.pitch !== undefined) {
					var pitchNumber = event.pitch;
					var noteName = pitchToNoteName[pitchNumber];
					if (noteName) {
						if (!allNotes[currentInstrument])
							allNotes[currentInstrument] = {};
						allNotes[currentInstrument][pitchToNoteName[pitchNumber]] = true;
					} else
						console.log("Can't find note: ", pitchNumber);
				}
			});
		});
		if (self.debugCallback)
			self.debugCallback("note gathering time = " + Math.floor((activeAudioContext().currentTime - startTime)*1000)+"ms");
		startTime = activeAudioContext().currentTime;

		var notes = [];
		Object.keys(allNotes).forEach(function(instrument) {
			Object.keys(allNotes[instrument]).forEach(function(note) {
				notes.push({ instrument: instrument, note: note });
			});
		});
		// If there are lots of notes, load them in batches
		var batches = [];
		var CHUNK = 256;
		for (var i=0; i < notes.length; i += CHUNK) {
			batches.push(notes.slice(i, i + CHUNK));
		}

		return new Promise(function(resolve, reject) {
			var results = [];

			var index = 0;
			var next = function() {
				if (index < batches.length) {
					self._loadBatch(batches[index], self.soundFontUrl, startTime).then(function(data) {
						startTime = activeAudioContext().currentTime;
						results.push(data);
						index++;
						next();
					}, reject);
				} else {
					resolve(results);
				}
			};
			next();
		});
	};

	self._loadBatch = (function(batch, soundFontUrl, startTime, delay) {
		// This is called recursively to see if the sounds have loaded. The "delay" parameter is how long it has been since the original call.
		var promises = [];
		batch.forEach(function(item) {
			promises.push(getNote(soundFontUrl, item.instrument, item.note, activeAudioContext()));
		});
		return Promise.all(promises).then(function(response) {
			if (self.debugCallback)
				self.debugCallback("mp3 load time = " + Math.floor((activeAudioContext().currentTime - startTime)*1000)+"ms");
			var loaded = [];
			var cached = [];
			var pending = [];
			var error = [];
			for (var i = 0; i < response.length; i++) {
				var oneResponse = response[i];
				var which = oneResponse.instrument + ":" + oneResponse.name;
				if (oneResponse.status === "loaded")
					loaded.push(which);
				else if (oneResponse.status === "pending")
					pending.push(which);
				else if (oneResponse.status === "cached")
					cached.push(which);
				else
					error.push(which + ' ' + oneResponse.message);
			}
			if (pending.length > 0) {
				// There was probably a second call for notes before the first one finished, so just retry a few times to see if they stop being pending.
				// Retry quickly at first so that there isn't an unnecessary delay, but increase the delay each time.
				if (!delay)
					delay = 50;
				else
					delay = delay * 2;
				if (delay < 90000) {
					return new Promise(function (resolve, reject) {
						setTimeout(function () {
							var newBatch = [];
							for (i = 0; i < pending.length; i++) {
								which = pending[i].split(":");
								newBatch.push({instrument: which[0], note: which[1]});
							}
							self._loadBatch(newBatch, soundFontUrl, startTime, delay).then(function (response) {
								resolve(response);
							});
						}, delay);
					});
				} else
					return Promise.reject(new Error("time out attempting to load: " + batch.join("/")));
			} else
				return Promise.resolve({loaded: loaded, cached: cached, error: error});
		});
	});

	self.prime = function() {
		// At this point all of the notes are loaded. This function writes them into the output buffer.
		// Most music has a lot of repeating notes. If a note is the same pitch, volume, length, etc. as another one,
		// It saves a lot of time to just create it once and place it repeatedly where ever it needs to be.
		self.isRunning = false;
		if (!self.audioBufferPossible)
			return Promise.reject(new Error(notSupportedMessage));
		if (self.debugCallback)
			self.debugCallback("prime called");
		return new Promise(function(resolve) {
			var startTime = activeAudioContext().currentTime;
			var tempoMultiplier = self.millisecondsPerMeasure / 1000 / self.meterSize;
			self.duration = self.flattened.totalDuration * tempoMultiplier;
			if(self.duration <= 0) {
				self.audioBuffers = [];
				return resolve({ status: "empty", seconds: 0});
			}
			var totalSamples = Math.floor(activeAudioContext().sampleRate * self.duration);

			// There might be a previous run that needs to be turned off.
			self.stop();
			// Let go of the audio of the previous tune before the next is made: each is a stereo buffer of the
			// whole tune (tens of megabytes), and holding both at once is what makes changing the tune heavy on phones.
			self.audioBuffers = [];

			var noteMapTracks = createNoteMap(self.flattened);
			if (self.sequenceCallback)
				self.sequenceCallback(noteMapTracks, self.callbackContext);

			var panDistances = setPan(noteMapTracks.length, self.pan);

			// Create a simple list of all the unique sounds in this music and where they should be placed.
			// There appears to be a limit on how many audio buffers can be created at once so this technique limits the number needed.
			var uniqueSounds = {};
			noteMapTracks.forEach(function(noteMap, trackNumber) {
				var panDistance = panDistances && panDistances.length > trackNumber ? panDistances[trackNumber] : 0;
				noteMap.forEach(function(note) {
					var key = note.instrument + ':' + note.pitch + ':' +note.volume + ':' + (note.end-note.start) + ':' + panDistance + ':' + tempoMultiplier;
					if (!uniqueSounds[key])
						uniqueSounds[key] = [];
					uniqueSounds[key].push(note.start);
				});
			});

			// Now that we know what we are trying to create, construct the audio buffer: make the sound of each note, then
			// place them where they are played.
			var sampleRate = activeAudioContext().sampleRate;
			var audioBuffer = activeAudioContext().createBuffer(2, totalSamples, sampleRate);
			var channels = [audioBuffer.getChannelData(0), audioBuffer.getChannelData(1)];
			self.audioBuffers = [audioBuffer];
			self.readyFrames = 0;
			self.isBuilt = false;

			var soundKeys = Object.keys(uniqueSounds);
			var renders = soundKeys.map(function(k) {
				var parts = k.split(":");
				var volume = parts[2];
				if (volume && typeof volume == "string" && volume == "true") volume = 127;
				volume = parseInt(volume, 10);
				parts = { instrument: parts[0], pitch: parseInt(parts[1],10), volume, len: parseFloat(parts[3]), pan: parseFloat(parts[4]), tempoMultiplier: parseFloat(parts[5])};
				return placeNote.render(sampleRate, parts);
			});

			if (self.debugCallback) {
				self.debugCallback("sampleRate = " + sampleRate);
				self.debugCallback("totalSamples = " + totalSamples);
			}

			var isResolved = false;
			var done = function() {
				if (isResolved) return;
				isResolved = true;
				resolve({
					status: "ok",
					seconds: 0
				});
			};

			Promise.all(renders).then(function(rendered) {
				// Everything that is placed, in the order it is played
				var placements = [];
				soundKeys.forEach(function(k, index) {
					if (!rendered[index]) return;
					var tempo = parseFloat(k.split(":")[5]);
					uniqueSounds[k].forEach(function(start) {
						placements.push({ start: Math.floor(start * tempo * sampleRate), note: rendered[index] });
					});
				});
				placements.sort(function(a, b) { return a.start - b.start; });

				var next = 0;
				var mixSlice = function() {
					// Made over, or let go of (the audio of the tune is let go of when another is set): stop here.
					if (self.audioBuffers[0] !== audioBuffer)
						return done();
					var sliceEnd = Date.now() + MIX_SLICE_MS;
					while (next < placements.length && Date.now() < sliceEnd) {
						placeNote.mix(channels, placements[next].note, placements[next].start);
						next++;
					}
					// Notes are only ever added from their start on, so up to the start of the next one is final.
					self.readyFrames = next < placements.length ? placements[next].start : totalSamples;
					if (next >= placements.length) {
						self.isBuilt = true;
						if (self.debugCallback)
							self.debugCallback("creationTime = " + Math.floor((activeAudioContext().currentTime - startTime)*1000) + "ms");
						return done();
					}
					if (self.readyFrames >= LEAD_SECONDS * sampleRate)
						done();
					setTimeout(mixSlice, 0);
				};
				mixSlice();
			});
		});
	};

	function setPan(numTracks, panParam) {
		if (panParam === null || panParam === undefined)
			return null;

		var panDistances = [];
		if (panParam.length) {
			if (numTracks === panParam.length) {
				var ok = true;
				for (var pp = 0; pp < panParam.length; pp++){
					var x = parseFloat(panParam[pp]);
					if (x >= -1 && x <= 1)
						panDistances.push(x);
					else
						ok = false;
				}
				if (ok)
					return panDistances;
			}
		} else {
			var panNumber = parseFloat(panParam);
			// the separation needs to be no further than 2 (i.e. -1 to 1) so test to see if there are too many tracks for the passed in distance
			if (panNumber*(numTracks-1) > 2)
				return null;

			// If there are an even number of tracks, then offset so that the first two are centered around the middle
			var even = numTracks % 2 === 0;
			var currLow = even ? 0 - panNumber/2 : 0;
			var currHigh = currLow+panNumber;
			// Now add the tracks to either side
			for (var p = 0; p < numTracks; p++) {
				even = p % 2 === 0;
				if (even) {
					panDistances.push(currLow);
					currLow -= panNumber;
				} else {
					panDistances.push(currHigh);
					currHigh += panNumber;
				}
			}
			return panDistances;
		}
		// There was either no panning, or the parameters were illegal
		return null;
	}

	// This is called after everything is set up, so it can quickly make sound
	self.start = function() {
		if (!self.audioBufferPossible)
			throw new Error(notSupportedMessage);
		if (self.debugCallback)
			self.debugCallback("start called");

		var resumePosition = self.pausedTimeSec ? self.pausedTimeSec : 0;
		self._kickOffSound(resumePosition);
		self.startTimeSec = activeAudioContext().currentTime - resumePosition;
		self.pausedTimeSec = undefined;

		if (self.debugCallback)
			self.debugCallback("MIDI STARTED", self.startTimeSec);
	};

	self.pause = function() {
		if (!self.audioBufferPossible)
			throw new Error(notSupportedMessage);
		if (self.debugCallback)
			self.debugCallback("pause called");

	 	self.stop();
		self.pausedTimeSec = activeAudioContext().currentTime - self.startTimeSec;
	};

	self.resume = function() {
		self.start();
	};

	self.seek = function(percent) {
		var offset = self.duration * percent;

		// TODO-PER: can seek when paused or when playing
		if (!self.audioBufferPossible)
			throw new Error(notSupportedMessage);
		if (self.debugCallback)
			self.debugCallback("seek called sec=" + offset);

		if (self.isRunning) {
			self.stop();
			self._kickOffSound(offset);
		} else {
			self.pausedTimeSec = offset;
		}
		self.pausedTimeSec = offset;
	};

	self.stop = function() {
		self.isRunning = false;
		self.pausedTimeSec = undefined;
		clearTimeout(self.chunkTimer);
		self.directSource.forEach(function(source) {
			try {
				source.stop();
			} catch (error) {
				// We don't care if self succeeds: it might fail if something else turned off the sound or it ended for some reason.
				console.log("direct source didn't stop:", error)
			}
		});
		self.directSource = [];
	};
	self.finished = function() {
		self.startTimeSec = undefined;
		self.pausedTimeSec = undefined;
		self.isRunning = false;
	};

	self.download = function() {
		return downloadBuffer(self);
	};

	/////////////// Private functions //////////////

	self._deviceCapable = function() {
		if (!supportsAudio()) {
			console.warn(notSupportedMessage);
			if (self.debugCallback)
				self.debugCallback(notSupportedMessage);
			return false;
		}
		return true;
	};

	self._kickOffSound = function(seconds) {
		self.isRunning = true;
		self.directSource = [];
		if (self.isBuilt || self.audioBuffers.length !== 1) {
			self.audioBuffers.forEach(function(audioBuffer, trackNum) {
				self.directSource[trackNum] = activeAudioContext().createBufferSource(); // creates a sound source
				self.directSource[trackNum].buffer = audioBuffer; // tell the source which sound to play
				self.directSource[trackNum].connect(activeAudioContext().destination); // connect the source to the context's destination (the speakers)
			});
			self.directSource.forEach(function(source) {
				source.start(0, seconds);
			});
			if (self.onEnded) {
				self.directSource[0].onended = function () {
					self.onEnded(self.callbackContext);
				};
			}
		} else {
			self._playWhileMixing(seconds);
		}
	};

	// The tune is not all mixed yet, so the part that is is played, a little at a time, from copies (a source that is
	// playing from a buffer that is still being written to is not something to rely on). Each part is started where the
	// one before it ends, and the next is made while the one before it plays.
	self._playWhileMixing = function(seconds) {
		var ctx = activeAudioContext();
		var audioBuffer = self.audioBuffers[0];
		var sampleRate = audioBuffer.sampleRate;
		var position = Math.floor(seconds * sampleRate);
		var when = ctx.currentTime;
		var sources = [];
		self.directSource = sources;

		var playNext = function() {
			if (self.directSource !== sources || self.audioBuffers[0] !== audioBuffer)
				return; // stopped, or another tune
			var source = ctx.createBufferSource();
			source.connect(ctx.destination);
			if (self.isBuilt) {
				// The rest is all there: play it from the buffer.
				// (or, if it was all played, an instant of silence, which ends when the last part does)
				source.buffer = position < audioBuffer.length ? audioBuffer : ctx.createBuffer(2, 1, sampleRate);
				source.start(Math.max(when, ctx.currentTime), position < audioBuffer.length ? position / sampleRate : 0);
				if (self.onEnded) {
					source.onended = function () {
						self.onEnded(self.callbackContext);
					};
				}
				sources.push(source);
				return;
			}
			var end = Math.min(self.readyFrames, position + Math.floor(CHUNK_SECONDS * sampleRate), audioBuffer.length);
			if (end - position < sampleRate * 0.1) {
				// Not mixed far enough yet
				self.chunkTimer = setTimeout(playNext, 25);
				return;
			}
			var part = ctx.createBuffer(2, end - position, sampleRate);
			for (var ch = 0; ch < 2; ch++)
				part.copyToChannel(audioBuffer.getChannelData(ch).subarray(position, end), ch);
			source.buffer = part;
			source.start(Math.max(when, ctx.currentTime));
			sources.push(source);
			when = Math.max(when, ctx.currentTime) + part.duration;
			position = end;
			// Make the next part when this one is about to need it
			self.chunkTimer = setTimeout(playNext, Math.max(0, (when - ctx.currentTime - 1.5) * 1000));
		};
		playNext();
	};
}

module.exports = CreateSynth;
