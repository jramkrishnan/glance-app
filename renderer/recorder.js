// Records the microphone as 16 kHz mono and notices when the person starts and stops talking.
class Recorder {
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.ctx = new AudioContext({ sampleRate: 16000 });
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.proc = this.ctx.createScriptProcessor(2048, 1, 1);
    this.chunks = []; this.taken = 0; this.spoke = false; this.lastSpeech = 0; this.floor = []; this.threshold = 0.02;
    this.proc.onaudioprocess = e => {
      const d = new Float32Array(e.inputBuffer.getChannelData(0)); this.chunks.push(d);
      let sum = 0; for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
      const rms = Math.sqrt(sum / d.length);
      if (this.floor.length < 4) { this.floor.push(rms); this.threshold = Math.max(0.012, Math.max(...this.floor) * 2.5); return; }
      if (rms > this.threshold) { this.spoke = true; this.lastSpeech = Date.now(); }
      if (this.onLevel) this.onLevel(rms);
    };
    src.connect(this.proc); this.proc.connect(this.ctx.destination);
    this.active = true; this.startedAt = Date.now();
  }
  // The audio recorded since the last take(), for transcribing one stretch of speech while recording continues.
  take() {
    const part = this.chunks.slice(this.taken); this.taken = this.chunks.length;
    const out = new Float32Array(part.reduce((s, c) => s + c.length, 0));
    let o = 0; for (const c of part) { out.set(c, o); o += c.length; }
    return out;
  }
  stop() {
    if (!this.active) return new Float32Array(0);
    this.active = false;
    try { this.proc.disconnect(); } catch (e) {}
    this.stream.getTracks().forEach(t => t.stop());
    this.ctx.close();
    const n = this.chunks.reduce((s, c) => s + c.length, 0); const out = new Float32Array(n);
    let o = 0; for (const c of this.chunks) { out.set(c, o); o += c.length; }
    this.chunks = [];
    return out;
  }
}
window.Recorder = Recorder;
