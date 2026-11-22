// Speech to text on this Mac with Whisper (tiny, English). The model downloads once (~40 MB), then works offline.
import { pipeline, env } from '../vendor/transformers.min.js';
env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', location.href).href;
env.backends.onnx.wasm.numThreads = 1;
const MODEL = 'Xenova/whisper-tiny.en';
let loading = null;
export function load(onProgress) {
  if (!loading) {
    loading = pipeline('automatic-speech-recognition', MODEL, { device: 'wasm', dtype: 'q8', progress_callback: onProgress })
      .catch(e => { loading = null; throw e; });
  }
  return loading;
}
const NOISE = /^\s*(\[.*\]|\(.*\)|you\.?|thank you\.?|thanks for watching!?|bye\.?)\s*$/i;
export async function transcribe(audio) {
  const asr = await load();
  const out = await asr(audio, { chunk_length_s: 30 });
  const text = (Array.isArray(out) ? out[0].text : out.text || '').trim();
  return NOISE.test(text) ? '' : text;
}
