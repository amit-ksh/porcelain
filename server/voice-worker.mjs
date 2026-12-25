// Ambrose's voice: Supertonic, an open neural speech model that runs on this
// computer. It has its own process and only two threads, so talking never
// delays the camera signals. The model (about 250 MB) downloads once into .models/.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { env, pipeline } from '@huggingface/transformers';

const ID = 'onnx-community/Supertonic-TTS-ONNX'; env.cacheDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.models');
try { os.setPriority(0, Number(process.env.VOICE_PRIORITY || -7)); } catch { /* fine */ }
const send = (m) => { if (process.connected) process.send(m); }; let tts; let shown = -1; const sizes = {};
const speak = async (text, voice, speed) => {
  const a = await tts(text, { speaker_embeddings: `https://huggingface.co/${ID}/resolve/main/voices/${voice}.bin`, num_inference_steps: Number(process.env.VOICE_STEPS || 4), speed }); const f = a.audio; let s = 0; let e = f.length; while (s < e && Math.abs(f[s]) < 0.004) s++; while (e > s && Math.abs(f[e - 1]) < 0.004) e--; // trim the silence at both ends
  const cut = f.subarray(Math.max(0, s - 400), Math.min(f.length, e + 1500)); const pcm = new Int16Array(cut.length); for (let i = 0; i < cut.length; i++) pcm[i] = Math.max(-1, Math.min(1, cut[i])) * 32767; return { pcm: Buffer.from(pcm.buffer).toString('base64'), rate: a.sampling_rate, sec: cut.length / a.sampling_rate };
};
try {
  tts = await pipeline('text-to-speech', ID, { dtype: 'fp32', device: 'cpu', session_options: { intraOpNumThreads: Number(process.env.VOICE_THREADS || 2), interOpNumThreads: 1 }, progress_callback: (p) => { if (p.status !== 'progress' || !p.total) return; sizes[p.file] = [p.loaded, p.total]; const [l, t] = Object.values(sizes).reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]); const k = Math.floor((l / Math.max(t, 25e7)) * 20); if (k !== shown) { shown = k; send({ progress: Math.min(99, k * 5) }); } } });
  await speak('Good evening.', process.env.AMBROSE_VOICE || 'M5', 1); send({ ready: true });
} catch (e) { send({ failed: e.message }); process.exit(0); }
let queue = Promise.resolve(); process.on('message', ({ id, text, voice, speed }) => { queue = queue.then(async () => { const t = Date.now(); try { const r = await speak(text, voice, speed); send({ id, ...r, ms: Date.now() - t }); } catch (e) { send({ id, error: e.message }); } }); });
process.on('disconnect', () => process.exit(0));
