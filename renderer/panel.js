// Glance panel: listens only during a snip, asks the model about the picture, keeps the conversation going.
(() => {
  const $ = s => document.querySelector(s);
  const G = window.glance;
  const S = { provider: 'api', apiVendor: '', geminiKey: '', geminiModel: '', claudeKey: '', claudeModel: 'claude-haiku-5-5', ollamaModel: 'gemma3:4b', ollamaUrl: 'http://localhost:11434', level: 'student', speak: true };
  const state = { session: null, card: null, busy: false, handled: new Set(), rec: null, snipTimer: null };
  const llmSettings = () => ({ ...S, provider: S.provider === 'ollama' ? 'ollama' : S.apiVendor });

  const LEVEL = {
    beginner: 'new to the subject. Avoid jargon and define every term you use.',
    student: 'a graduate student. Define specialised terms briefly the first time.',
    expert: 'an experienced practitioner. Be concise and technical; skip the basics.'
  };
  const systemPrompt = () => `You are Glance, a study buddy that floats beside whatever the user is working on. The user snipped part of their screen and asked about it.
The reader is ${LEVEL[S.level]}
When the user wants the snip explained:
1. One sentence naming what it is (for example: "This is a sequence diagram of an OAuth login").
2. How to read it: what the boxes, arrows, axes, symbols or notation mean.
3. The key idea in plain words.
4. One concrete example or analogy.
Keep a first answer under 160 words. Use short paragraphs and at most a few "- " bullets. No headings, no tables. Bold at most two key terms with **.
Describe only what is visible. If text is too small to read or the image is cut off, say so. If you are inferring, say "it looks like".
For follow-up questions, keep referring to the same image. Answers are also read aloud, so write the way you would say it.`;

  // ---------- settings ----------
  const save = () => { try { localStorage.setItem('glance.settings', JSON.stringify(S)); } catch (e) {} };
  function loadSettings() {
    try { Object.assign(S, JSON.parse(localStorage.getItem('glance.settings') || '{}')); } catch (e) {}
    document.querySelector(`input[name=provider][value=${S.provider}]`).checked = true;
    $('#level').value = S.level; $('#speak').checked = S.speak; $('#omodel').value = S.ollamaModel; $('#ourl').value = S.ollamaUrl; $('#cmodel').value = S.claudeModel;
    showProvider(); apiStatus();
    if (!ready()) { openSettings(true); G.panel('show'); }
  }
  const ready = () => S.provider === 'ollama' ? !!S.ollamaModel : S.apiVendor === 'claude' ? !!(S.claudeKey && S.claudeModel) : S.apiVendor === 'gemini' ? !!(S.geminiKey && S.geminiModel) : false;
  function showProvider() { $('#apiBox').hidden = S.provider !== 'api'; $('#ollamaBox').hidden = S.provider !== 'ollama'; }
  function apiStatus(msg) {
    $('#cmodelRow').hidden = S.apiVendor !== 'claude';
    $('#astatus').textContent = msg || (S.apiVendor === 'claude' && S.claudeKey ? 'Connected to Claude · ' + S.claudeModel : S.apiVendor === 'gemini' && S.geminiKey ? 'Connected to Gemini · ' + S.geminiModel : 'Not connected. The key is stored only on this Mac.');
  }
  function openSettings(open) { $('#settings').hidden = !open; $('#gear').setAttribute('aria-expanded', String(open)); }
  $('#gear').onclick = () => openSettings($('#settings').hidden);
  $('#close').onclick = () => G.panel('hide');
  G.onSettings(() => openSettings(true));
  document.querySelectorAll('input[name=provider]').forEach(r => r.onchange = () => { S.provider = r.value; showProvider(); save(); });
  $('#level').onchange = () => { S.level = $('#level').value; save(); };
  $('#speak').onchange = () => { S.speak = $('#speak').checked; save(); if (!S.speak) speechSynthesis.cancel(); };
  $('#omodel').onchange = () => { S.ollamaModel = $('#omodel').value.trim(); save(); };
  $('#ourl').onchange = () => { S.ollamaUrl = $('#ourl').value.trim(); save(); };
  const fail = r => { if (r && r.error) { const e = new Error(r.error); e.status = r.status; throw e; } return r; };
  async function connectApi() {
    const key = $('#akey').value.trim(); if (!key) return;
    apiStatus('Checking the key…');
    const asClaude = async () => {
      const ids = fail(await G.claudeModels(key)).ids;
      let want = $('#cmodel').value;
      if (ids.length && !ids.includes(want)) {
        const fam = want.includes('haiku') ? 'haiku' : 'sonnet';
        const alt = ids.find(i => i.includes(fam)) || ids[0];
        if (![...$('#cmodel').options].some(o => o.value === alt)) $('#cmodel').insertAdjacentHTML('beforeend', `<option value="${alt}">${alt}</option>`);
        want = alt;
      }
      Object.assign(S, { apiVendor: 'claude', claudeKey: key, claudeModel: want }); $('#cmodel').value = want;
    };
    const asGemini = async () => { const m = fail(await G.geminiModel(key)).model; Object.assign(S, { apiVendor: 'gemini', geminiKey: key, geminiModel: m }); };
    try {
      if (/^sk-ant-/.test(key)) await asClaude();
      else if (/^AIza/.test(key)) await asGemini();
      else { try { await asClaude(); } catch (e) { await asGemini(); } }
      save(); $('#akey').value = ''; apiStatus();
      setTimeout(() => openSettings(false), 900);
    } catch (e) {
      apiStatus((e.status === 400 || e.status === 401 || e.status === 403) ? 'That key was rejected. Copy it again from console.anthropic.com or aistudio.google.com.' : e.message);
    }
  }
  $('#aconnect').onclick = connectApi;
  $('#akey').addEventListener('keydown', e => { if (e.key === 'Enter') connectApi(); });
  $('#cmodel').onchange = () => { S.claudeModel = $('#cmodel').value; save(); apiStatus(); };
  $('#otest').onclick = async () => {
    S.ollamaModel = $('#omodel').value.trim(); S.ollamaUrl = $('#ourl').value.trim(); save();
    $('#ostatus').textContent = 'Testing… the first reply can take up to a minute while the model loads.';
    const r = await G.chat({ ...S, provider: 'ollama' }, 'Reply with the single word: ready', [{ role: 'user', text: 'Are you there?' }]);
    $('#ostatus').textContent = r.error ? r.error : 'Working. ' + S.ollamaModel + ' replied: ' + r.text.slice(0, 40);
  };
  async function micState() {
    let ok = false;
    try { const p = await navigator.permissions.query({ name: 'microphone' }); ok = p.state === 'granted'; } catch (e) {}
    $('#micstatus').textContent = ok ? 'Microphone allowed' : ''; $('#micperm').hidden = ok;
  }
  $('#micperm').onclick = async () => {
    const ok = await G.micAccess();
    if (ok) { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); } catch (e) {} }
    $('#micstatus').textContent = ok ? 'Microphone allowed' : 'Blocked. Turn on Glance (or Electron) in System Settings > Privacy & Security > Microphone.';
    micState();
  };

  // ---------- speech to text (Whisper, on this Mac) ----------
  let stt = null;
  async function voiceModel() {
    if (!stt) stt = await import('./stt.js');
    let last = 0;
    await stt.load(p => {
      if (p.status === 'progress' && p.file && /onnx/.test(p.file) && Date.now() - last > 400) { last = Date.now(); $('#voicestatus').textContent = 'Voice model: downloading ' + Math.round(p.progress || 0) + '% (one time, about 40 MB)'; }
    });
    $('#voicestatus').textContent = 'Voice model: ready (runs on this Mac)';
    return stt;
  }
  setTimeout(() => voiceModel().catch(e => { $('#voicestatus').textContent = 'Voice model could not load: ' + e.message + '. You can still type.'; }), 2500);

  // ---------- pill ----------
  let pillTimer;
  function pill(kind, text, ms) {
    clearTimeout(pillTimer); const p = $('#pill');
    if (!kind) { p.hidden = true; return; }
    p.hidden = false; p.className = 'pill ' + kind; $('#pilltext').textContent = text;
    if (ms) pillTimer = setTimeout(() => { p.hidden = true; }, ms);
  }

  // ---------- speaking ----------
  let voice = null;
  const pickVoice = () => { const v = speechSynthesis.getVoices(); voice = v.find(x => /Samantha|Ava|Allison/i.test(x.name)) || v.find(x => /^en[-_]US/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null; };
  pickVoice(); speechSynthesis.onvoiceschanged = pickVoice;
  function speak(text) {
    if (!S.speak) return; speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\*\*|`/g, '').replace(/^\s*[-•]\s*/gm, '').replace(/\n+/g, ' '));
    if (voice) u.voice = voice; u.rate = 1.05; speechSynthesis.speak(u);
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') speechSynthesis.cancel(); });

  // ---------- microphone: on only while a snip is in progress ----------
  async function startListening() {
    stopListening();
    const ok = await G.micAccess();
    if (!ok) { pill('error', 'Microphone not allowed. Click the gear, then Allow microphone. You can still type.', 6000); return; }
    const r = new window.Recorder();
    try { await r.start(); } catch (e) { pill('error', 'Could not open the microphone: ' + e.message, 5000); return; }
    state.rec = r;
    r.onLevel = () => { if (r.spoke) pill('listening', 'Hearing you…'); };
    pill('listening', 'Listening during this snip. Ask your question, or stay quiet.');
    clearTimeout(state.snipTimer); state.snipTimer = setTimeout(stopListening, 30000); // never leave it on
  }
  function stopListening() { clearTimeout(state.snipTimer); const r = state.rec; state.rec = null; return r ? { audio: r.stop(), spoke: r.spoke } : null; }
  function waitForQuestion(cropAt) {
    return new Promise(res => {
      const t = setInterval(() => {
        const r = state.rec, now = Date.now();
        if (!r) { clearInterval(t); return res(null); }
        const done = r.spoke ? now - r.lastSpeech > 1300 : now - cropAt > 2500;
        if (done || now - cropAt > 12000) { clearInterval(t); res(stopListening()); }
      }, 120);
    });
  }

  // ---------- snipping ----------
  $('#snip').onclick = () => { if (!ready()) { openSettings(true); return pill('error', 'Connect a model first.', 3000); } G.snip(); };
  G.onSnipStart(() => { if (!ready()) { openSettings(true); pill('error', 'Connect a model first.', 3000); return; } speechSynthesis.cancel(); startListening(); });
  G.onCancel(() => { stopListening(); pill('', ''); G.mood('idle'); });
  G.onError(msg => { stopListening(); pill('error', msg, 9000); G.mood('idle'); });
  G.onCrop(async msg => {
    if (!msg || state.handled.has(msg.id)) return; state.handled.add(msg.id);
    const cropAt = Date.now();
    state.session = { image: msg.image, msgs: [] };
    const card = newCard(msg.image);
    let q = '';
    if (state.rec) {
      pill('listening', state.rec.spoke ? 'Hearing you…' : 'Got the picture. Ask now, or stay quiet to get it explained.');
      const got = await waitForQuestion(cropAt);
      if (got && got.spoke && got.audio.length > 4000) {
        pill('thinking', 'Turning your question into text on this Mac…');
        try { q = await (await voiceModel()).transcribe(got.audio); }
        catch (e) { pill('error', 'Could not understand the audio (' + e.message + '). Explaining the snip instead.', 4000); }
      }
    }
    ask(q || 'Explain this.', q ? 'voice' : 'default', card);
  });

  // ---------- thread ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function md(t) {
    const blocks = esc(t.trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').split(/\n\s*\n/);
    return blocks.map(b => {
      const lines = b.split('\n');
      if (lines.every(l => /^\s*[-•*]\s+/.test(l))) return '<ul>' + lines.map(l => '<li>' + l.replace(/^\s*[-•*]\s+/, '') + '</li>').join('') + '</ul>';
      return '<p>' + lines.map(l => l.replace(/^\s*[-•*]\s+/, '• ')).join('<br>') + '</p>';
    }).join('');
  }
  function newCard(image) {
    $('#empty') && $('#empty').remove();
    const c = document.createElement('article'); c.className = 'snipcard';
    c.innerHTML = `<img alt="Your snip"><div class="src">Snip · ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div><div class="turns"></div>`;
    const im = c.querySelector('img'); im.onload = scrollEnd; im.src = image;
    $('#thread').appendChild(c); state.card = c; scrollEnd(); return c;
  }
  function scrollEnd() { requestAnimationFrame(() => { const t = $('#thread'); t.scrollTop = t.scrollHeight; }); }
  const ACTIONS = [
    ['Simpler', 'Explain that again more simply, as if I am new to this.'],
    ['Go deeper', 'Go deeper: what is the reasoning or math behind this, and what would an expert notice?'],
    ['Example', 'Give me one concrete, real-world example of this.'],
    ['Quiz me', 'Quiz me: ask me one short question that checks whether I understood this. Do not give the answer; wait for my reply, then tell me if I am right and why.'],
    ['Copy', null]
  ];
  async function ask(text, how, card) {
    text = (text || '').trim(); if (!text || state.busy) return;
    if (!state.session) { pill('error', 'Snip something first, then ask about it.', 3500); return; }
    if (!ready()) { openSettings(true); return pill('error', 'Connect a model first.', 3000); }
    card = card || state.card;
    const turns = card.querySelector('.turns');
    turns.querySelectorAll('.acts').forEach(a => a.remove());
    const label = { voice: 'said', default: 'no question asked', typed: 'typed', action: '' }[how] || '';
    const qEl = document.createElement('div'); qEl.className = 'q'; qEl.innerHTML = esc(text) + (label ? `<span class="how">${label}</span>` : '');
    const aEl = document.createElement('div'); aEl.className = 'a'; aEl.innerHTML = '<span class="typing">Thinking…</span>';
    turns.append(qEl, aEl); scrollEnd();
    state.busy = true; G.mood('thinking');
    pill('thinking', (S.provider === 'ollama' ? S.ollamaModel + ' on this Mac' : S.apiVendor === 'claude' ? 'Claude' : 'Gemini') + ' is looking at your snip…' + (S.provider === 'ollama' ? ' The first answer can take up to a minute.' : ''));
    const sess = state.session;
    const userMsg = { role: 'user', text };
    if (!sess.msgs.length) userMsg.image = sess.image;
    const res = await G.chat(llmSettings(), systemPrompt(), [...sess.msgs, userMsg]);
    if (res.error) {
      aEl.className = 'a err'; aEl.textContent = 'No answer: ' + res.error;
      pill('error', 'The model did not answer.', 4000);
    } else {
      sess.msgs.push(userMsg, { role: 'model', text: res.text });
      aEl.innerHTML = md(res.text) + `<span class="note">Answered by ${esc(res.used)}</span>`;
      const acts = document.createElement('div'); acts.className = 'acts';
      for (const [name, prompt] of ACTIONS) {
        const b = document.createElement('button'); b.textContent = name;
        b.onclick = () => prompt ? ask(prompt, 'action') : navigator.clipboard.writeText(res.text).then(() => pill('ready', 'Copied.', 1500));
        acts.appendChild(b);
      }
      turns.appendChild(acts);
      pill('', ''); speak(res.text);
    }
    state.busy = false; G.mood('idle'); scrollEnd();
  }
  const sendTyped = () => { const t = $('#q').value; $('#q').value = ''; ask(t, 'typed'); };
  $('#send').onclick = sendTyped;
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendTyped(); } });

  loadSettings(); micState();
})();
