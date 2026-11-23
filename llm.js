// Glance model calls (main process): Claude or Gemini with an API key, or a local model through Ollama.
module.exports = (() => {
  const GBASE = process.env.GLANCE_GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta/';
  const b64 = dataUrl => String(dataUrl).split(',')[1];
  const mimeOf = dataUrl => (String(dataUrl).match(/^data:([^;,]+)/) || [0, 'image/png'])[1];
  // A user message can carry the snip (m.image) and attachments (m.files: { name, kind: image|pdf|text, data | text }).
  // parts() flattens them into one list, in the order the model should see them, with the question last.
  function parts(m) {
    const out = [];
    if (m.image) out.push({ kind: 'image', mime: mimeOf(m.image), data: b64(m.image) });
    for (const f of m.files || []) {
      if (f.kind === 'text') out.push({ kind: 'text', text: 'Attached file "' + f.name + '":\n```\n' + f.text + '\n```' });
      else out.push({ kind: f.kind, mime: mimeOf(f.data), data: b64(f.data), name: f.name });
    }
    out.push({ kind: 'text', text: m.text });
    return out;
  }

  async function json(r) { const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error((j.error && (j.error.message || j.error)) || ('HTTP ' + r.status)); e.status = r.status; throw e; } return j; }

  async function pickGeminiModel(key) {
    const j = await json(await fetch(GBASE + 'models?pageSize=200', { headers: { 'x-goog-api-key': key } }));
    const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name);
    const ver = n => { const m = n.match(/^models\/gemini-(\d+(?:\.\d+)?)-flash$/); return m ? parseFloat(m[1]) : -1; };
    const best = ok.filter(n => ver(n) > 0).sort((a, b) => ver(b) - ver(a));
    const any = ok.filter(n => /flash/.test(n) && !/lite|live|tts|image|audio|embed|thinking/.test(n));
    return (best[0] || any[0] || 'models/gemini-2.5-flash').replace('models/', '');
  }
  // Every Gemini chat model this key can use (no speech, image-generation or embedding models), best default first.
  async function geminiModels(key) {
    const j = await json(await fetch(GBASE + 'models?pageSize=200', { headers: { 'x-goog-api-key': key } }));
    const list = (j.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /^models\/gemini-/.test(m.name) && !/tts|image|audio|embed|live/.test(m.name))
      .map(m => ({ id: m.name.replace('models/', ''), name: m.displayName || m.name.replace('models/', '') }));
    const best = await pickGeminiModel(key).catch(() => '');
    return { models: list, recommended: best };
  }

  async function gemini(s, system, msgs, signal) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: msgs.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: m.role === 'model' ? [{ text: m.text }] : parts(m).map(p => p.kind === 'text' ? { text: p.text } : { inline_data: { mime_type: p.mime, data: p.data } }) })),
      generationConfig: { temperature: 0.3 }
    };
    const j = await json(await fetch(GBASE + 'models/' + s.geminiModel + ':generateContent', { method: 'POST', headers: { 'x-goog-api-key': s.geminiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }));
    const c = j.candidates && j.candidates[0];
    const t = c && c.content && c.content.parts ? c.content.parts.map(p => p.text || '').join('') : '';
    if (!t) throw new Error(c && c.finishReason ? 'the model returned no text (' + c.finishReason + ')' : 'the model returned no text');
    return t;
  }

  async function ollama(s, system, msgs, signal) {
    const messages = [{ role: 'system', content: system }, ...msgs.map(m => {
      if (m.role === 'model') return { role: 'assistant', content: m.text };
      const ps = parts(m), pdf = ps.find(p => p.kind === 'pdf');
      if (pdf) throw new Error('local models cannot read PDFs ("' + pdf.name + '"). Snip or screenshot the page instead, or switch to Claude or Gemini in settings.');
      const imgs = ps.filter(p => p.kind === 'image').map(p => p.data);
      return { role: 'user', content: ps.filter(p => p.kind === 'text').map(p => p.text).join('\n\n'), ...(imgs.length ? { images: imgs } : {}) };
    })];
    let r;
    try {
      r = await fetch(s.ollamaUrl.replace(/\/$/, '') + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: s.ollamaModel, stream: false, messages }), signal });
    } catch (e) {
      if (signal && signal.aborted) throw e;
      throw new Error('could not reach Ollama at ' + s.ollamaUrl + '. Make sure Ollama is running: open Terminal and run ollama serve, or check the address in settings.');
    }
    if (r.status === 404) throw new Error('Ollama does not have the model "' + s.ollamaModel + '". In Terminal run: ollama pull ' + s.ollamaModel);
    const j = await json(r);
    const t = j.message && j.message.content;
    if (!t) throw new Error('Ollama returned no text');
    return t;
  }

  const CBASE = process.env.GLANCE_ANTHROPIC_BASE || 'https://api.anthropic.com/v1/';
  const cHeaders = key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' });
  async function cjson(r) {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = (j.error && j.error.message) || ('HTTP ' + r.status);
      const e = new Error(r.status === 401 ? 'Anthropic rejected that API key.' : /credit balance/i.test(m) ? 'Your Anthropic API credit balance is too low. Check Billing in the Claude Console.' : r.status === 529 ? 'Claude is overloaded right now. Try again in a minute.' : m);
      e.status = r.status; throw e;
    }
    return j;
  }
  // Checks the key and returns the models it can use, preferred first.
  async function claudeModels(key) {
    const j = await cjson(await fetch(CBASE + 'models?limit=100', { headers: cHeaders(key) }));
    return (j.data || []).map(m => ({ id: m.id, name: m.display_name || m.id }));
  }
  async function claude(s, system, msgs, signal) {
    const body = {
      model: s.claudeModel, max_tokens: 1200, system,
      messages: msgs.map(m => m.role === 'model' ? { role: 'assistant', content: m.text } : { role: 'user', content: parts(m).map(p =>
        p.kind === 'text' ? { type: 'text', text: p.text } : { type: p.kind === 'pdf' ? 'document' : 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }) })
    };
    const j = await cjson(await fetch(CBASE + 'messages', { method: 'POST', headers: cHeaders(s.claudeKey), body: JSON.stringify(body), signal }));
    const t = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    if (!t) throw new Error('Claude returned no text');
    return t;
  }

  // Returns { text, used } so the panel can say which model answered. signal (optional) cancels the request.
  async function chat(s, system, msgs, signal) {
    if (s.provider === 'ollama') return { text: await ollama(s, system, msgs, signal), used: s.ollamaModel + ' on this Mac' };
    if (s.provider === 'claude') return { text: await claude(s, system, msgs, signal), used: s.claudeModel };
    return { text: await gemini(s, system, msgs, signal), used: s.geminiModel };
  }
  return { pickGeminiModel, geminiModels, claudeModels, chat };
})();
