import { Howl } from 'howler';

function effect(seconds, volume, sample) {
  const rate = 16000;
  const count = Math.floor(seconds * rate);
  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  for (const [offset, tag] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']]) {
    for (let i = 0; i < tag.length; i++) bytes[offset + i] = tag.charCodeAt(i);
  }
  view.setUint32(4, bytes.length - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const x = Math.max(-1, Math.min(1, sample(i / rate, i / count)));
    view.setInt16(44 + i * 2, x * 32767, true);
  }
  const data = btoa(Array.from(bytes, v => String.fromCharCode(v)).join(''));
  return new Howl({ src: ['data:audio/wav;base64,' + data], volume });
}

const noise = () => Math.random() * 2 - 1;
const sine = (f, t) => Math.sin(f * 2 * Math.PI * t);
const impulse = (f, decay) => (t, u) => (noise() * 0.67 + sine(f, t) * 0.5) * Math.exp(-u * decay);
export const sounds = {
  pistol: effect(0.21, 0.26, impulse(112, 8)),
  rifle: effect(0.18, 0.24, impulse(92, 7)),
  shotgun: effect(0.34, 0.30, impulse(61, 7)),
  blast: effect(0.55, 0.38, impulse(46, 6)),
  reload: effect(0.20, 0.18, impulse(590, 12)),
  step: effect(0.12, 0.09, impulse(69, 8)),
  damage: effect(0.24, 0.2, impulse(52, 5)),
  pickup: effect(0.32, 0.18, (t, u) => sine(u < 0.42 ? 415 : 622, t) * Math.sin(Math.PI * u) * 0.65),
  zombie: effect(0.62, 0.11, (t, u) => (sine(77 - u * 20, t) * 0.6 + noise() * 0.16) * Math.sin(Math.PI * u)),
};
