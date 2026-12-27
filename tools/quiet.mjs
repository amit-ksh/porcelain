// Dev: a real Chrome that can never make a sound. --mute-audio does not cover the
// system speech engine, so that is replaced, and Web Audio gets no output device.
import { chromium } from 'playwright-core';
// cam: true for captures/cam.mjpeg, or the name of another clip in captures/
export async function quietBrowser({ cam = false, viewport }) {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(cam ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${process.cwd()}/captures/${cam === true ? 'cam.mjpeg' : cam}`] : [])] });
  const p = await b.newPage({ viewport }); await p.addInitScript(() => { window.speechSynthesis.speak = () => {}; const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(o) { super({ ...o, sinkId: { type: 'none' } }); } }; }); return { b, p };
}
