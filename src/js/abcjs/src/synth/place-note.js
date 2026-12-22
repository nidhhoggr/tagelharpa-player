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

var soundsCache = require('./sounds-cache');
var pitchToNoteName = require('./pitch-to-note-name');

// Making the sound of a note is in two parts, so that the audio of a tune can be mixed a little at a time (see prime in
// create-synth.js): render makes the sound of one note, and mix adds it to the audio of the tune where it is played.

// sound contains { instrument, pitch, volume, len, pan, tempoMultiplier
// len is in whole notes. Multiply by tempoMultiplier to get seconds.
// This returns a promise of { buffer, audible }, or of null if the note is not available: audible is how many of the
// samples of the buffer are not silent.
function render(sampleRate, sound) {
	var OfflineAC = window.OfflineAudioContext ||
		window.webkitOfflineAudioContext;

	var len = sound.len * sound.tempoMultiplier;
	// The note is silent from len+0.5 seconds on (it is stopped then, and its gain is 0 from len+0.3), so
	// nothing longer needs rendering or copying.
	var offlineCtx = new OfflineAC(2,Math.floor((len+0.5)*sampleRate),sampleRate);
	var noteName = pitchToNoteName[sound.pitch];
	var noteBuffer = soundsCache[sound.instrument][noteName];
	if (noteBuffer === "error") { // If the note isn't available, just leave a blank spot
		console.log("Didn't load note: " + sound.instrument + " " + noteName);
		return Promise.resolve(null);
	}

	// create audio buffer
	var source = offlineCtx.createBufferSource();
	source.buffer = noteBuffer;

	// add gain
	// volume can be between 1 to 127. This translation to gain is just trial and error.
	// The smaller the first number, the more dynamic range between the quietest to loudest.
	// The larger the second number, the louder it will be in general.
	var volume = (sound.volume / 96) * 3.0;
	source.gainNode = offlineCtx.createGain();

	// add pan if supported and present
	if (sound.pan && offlineCtx.createStereoPanner) {
		source.panNode = offlineCtx.createStereoPanner();
		source.panNode.pan.setValueAtTime(sound.pan, 0);
	}
	source.gainNode.gain.value = volume; // Math.min(2, Math.max(0, volume));
	source.gainNode.gain.linearRampToValueAtTime(source.gainNode.gain.value, len);
	source.gainNode.gain.linearRampToValueAtTime(0.0, len + 0.3);

	// connect all the nodes
	if (source.panNode) {
		source.panNode.connect(offlineCtx.destination);
		source.gainNode.connect(source.panNode);
	} else {
		source.gainNode.connect(offlineCtx.destination);
	}
	source.connect(source.gainNode);

	// Do the process of creating the sound
	source.start(0);

	if (source.noteOff) {
		source.noteOff(len + 0.5);
	} else {
		source.stop(len + 0.5);
	}
	var fnResolve;
	offlineCtx.oncomplete = function(e) {
		// If the system gets overloaded then renderedBuffer can be missing. Just drop the note if so.
		if (e.renderedBuffer) {
			// Past len+0.3 the gain is 0, so only what comes before it is needed.
			var audible = Math.min(e.renderedBuffer.length, Math.ceil((len+0.3)*sampleRate)+1);
			fnResolve({
				audible: audible,
				channels: [e.renderedBuffer.getChannelData(0), e.renderedBuffer.getChannelData(1)]
			});
		} else
			fnResolve(null);
	};
	offlineCtx.startRendering();
	return new Promise(function(resolve) {
		fnResolve = resolve;
	});
}

// Mixes what render made into the channels of the audio of the tune (toChannels: [left, right]) from the sample start.
function mix(toChannels, rendered, start) {
	for (var ch = 0; ch < 2; ch++) {
		var fromChannel = rendered.channels[ch];
		var toChannel = toChannels[ch];
		// Mix the current note into the existing track (what is past the end of the track is dropped)
		var end = Math.min(rendered.audible, toChannel.length - start);
		for (var n = 0; n < end; n++) {
			toChannel[n + start] += fromChannel[n];
		}
	}
}

module.exports = {render: render, mix: mix};
