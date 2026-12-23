// Short wooden knocks, synthesised so there is nothing to download.
import { settings } from "../store.js";

let audio;

function knock({ freq, gain, length, at = 0 }) {
  const t = audio.currentTime + at;
  const tone = audio.createOscillator();
  const toneGain = audio.createGain();
  tone.type = "triangle";
  tone.frequency.setValueAtTime(freq, t);
  tone.frequency.exponentialRampToValueAtTime(freq * 0.55, t + length);
  toneGain.gain.setValueAtTime(gain, t);
  toneGain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  tone.connect(toneGain).connect(audio.destination);
  tone.start(t);
  tone.stop(t + length);

  const noise = audio.createBufferSource();
  const buffer = audio.createBuffer(1, audio.sampleRate * 0.02, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  noise.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq * 6;
  const noiseGain = audio.createGain();
  noiseGain.gain.value = gain * 0.8;
  noise.connect(filter).connect(noiseGain).connect(audio.destination);
  noise.start(t);
}

const SOUNDS = {
  move: [{ freq: 260, gain: 0.22, length: 0.07 }],
  capture: [{ freq: 340, gain: 0.26, length: 0.05 }, { freq: 210, gain: 0.26, length: 0.09, at: 0.045 }],
  check: [{ freq: 260, gain: 0.22, length: 0.07 }, { freq: 520, gain: 0.12, length: 0.16, at: 0.06 }],
  right: [{ freq: 440, gain: 0.12, length: 0.14 }, { freq: 660, gain: 0.12, length: 0.2, at: 0.1 }],
  wrong: [{ freq: 180, gain: 0.2, length: 0.2 }],
  win: [{ freq: 523, gain: 0.12, length: 0.16 }, { freq: 659, gain: 0.12, length: 0.16, at: 0.11 }, { freq: 784, gain: 0.13, length: 0.2, at: 0.22 }, { freq: 1047, gain: 0.13, length: 0.5, at: 0.35 }],
  lose: [{ freq: 330, gain: 0.12, length: 0.25 }, { freq: 262, gain: 0.12, length: 0.45, at: 0.18 }],
  end: [{ freq: 392, gain: 0.12, length: 0.25 }, { freq: 294, gain: 0.12, length: 0.4, at: 0.16 }],
};

const BUZZ = { move: 8, capture: 18, check: [10, 40, 14], right: [12, 50, 12], wrong: 45, end: [20, 60, 20], win: [15, 50, 15, 50, 60], lose: 60 };

export function play(name) {
  if (settings.value.haptics) navigator.vibrate?.(BUZZ[name]);
  if (!settings.value.sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume();
    SOUNDS[name].forEach(knock);
  } catch {}
}

export const playMove = (node) => play(node.check ? "check" : node.captured ? "capture" : "move");
