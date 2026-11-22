// Glance panel: listens only during a snip, asks the model about the picture, keeps the conversation going.
(() => {
  const $ = s => document.querySelector(s);
  const G = window.glance;
  const S = { provider: 'api', apiVendor: '', geminiKey: '', geminiModel: '', claudeKey: '', claudeModel: '', models: [], ollamaModel: 'gemma3:4b', ollamaUrl: 'http://localhost:11434', level: 'student', speak: true, keepHistory: true };
  const state = { session: null, card: null, busy: false, handled: new Set(), rec: null, snipTimer: null, listening: null, micError: null };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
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
    $('#level').value = S.level; $('#speak').checked = S.speak; $('#keephist').checked = S.keepHistory; $('#omodel').value = S.ollamaModel; $('#ourl').value = S.ollamaUrl;
    showProvider(); fillModels(); apiStatus();
    // Only the buddy shows at launch. If nothing is set up yet, the panel opens on settings when he is clicked.
    if (!ready()) openSettings(true);
    refreshModels();
  }
  // Settings saved before the model picker existed have a key but no list: fetch it quietly so the picker shows.
  async function refreshModels() {
    if ((S.models || []).length) return;
    try {
      if (S.apiVendor === 'claude' && S.claudeKey) { const r = await G.claudeModels(S.claudeKey); if (!r.error) S.models = r.ids.filter(m => /^claude-/.test(m.id)); }
      else if (S.apiVendor === 'gemini' && S.geminiKey) { const r = await G.geminiModels(S.geminiKey); if (!r.error) S.models = r.models; }
      else return;
      save(); fillModels(); apiStatus();
    } catch (e) {}
  }
  const ready = () => S.provider === 'ollama' ? !!S.ollamaModel : S.apiVendor === 'claude' ? !!(S.claudeKey && S.claudeModel) : S.apiVendor === 'gemini' ? !!(S.geminiKey && S.geminiModel) : false;
  const currentModel = () => S.apiVendor === 'claude' ? S.claudeModel : S.apiVendor === 'gemini' ? S.geminiModel : '';
  function showProvider() { $('#apiBox').hidden = S.provider !== 'api'; $('#ollamaBox').hidden = S.provider !== 'ollama'; doneState(); }
  function apiStatus(msg) {
    const name = (S.models || []).find(m => m.id === currentModel());
    $('#astatus').textContent = msg || (S.apiVendor === 'claude' && S.claudeKey ? 'Connected to Claude · ' + (name ? name.name : S.claudeModel) : S.apiVendor === 'gemini' && S.geminiKey ? 'Connected to Gemini · ' + (name ? name.name : S.geminiModel) : 'Not connected. The key is stored only on this Mac.');
    doneState();
  }
  const HINT = [[/haiku/i, 'Fastest and cheapest. Good for most snips.'], [/sonnet/i, 'Better on hard diagrams, code and math.'], [/opus/i, 'Most capable, slower and pricier.'],
    [/flash-lite|lite/i, 'Lightest and cheapest.'], [/flash/i, 'Fast and cheap. Good for most snips.'], [/pro/i, 'More careful on hard material, slower.']];
  const hintFor = id => (HINT.find(([re]) => re.test(id)) || [0, ''])[1];
  // The model list comes from the key itself, so it only offers models this key can actually use.
  function fillModels() {
    const list = S.models || [], sel = $('#model');
    $('#modelRow').hidden = !list.length || S.provider !== 'api';
    sel.innerHTML = list.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    if (list.some(m => m.id === currentModel())) sel.value = currentModel();
    $('#modelhint').textContent = hintFor(sel.value);
  }
  function doneState() { $('#done').disabled = !ready(); }
  function openSettings(open) { if (open) openHistory(false); $('#settings').hidden = !open; $('#gear').setAttribute('aria-expanded', String(open)); if (!open) stopMicTest(); }
  $('#gear').onclick = () => openSettings($('#settings').hidden);
  $('#close').onclick = () => G.panel('hide');
  G.onHidden(() => speechSynthesis.cancel());
  $('#done').onclick = () => { save(); openSettings(false); pill('ready', 'Saved. Press ⌥⇧S or Snip and ask to start.', 2500); };
  G.onSettings(() => openSettings(true));
  document.querySelectorAll('input[name=provider]').forEach(r => r.onchange = () => { S.provider = r.value; showProvider(); fillModels(); save(); });
  $('#level').onchange = () => { S.level = $('#level').value; save(); };
  $('#speak').onchange = () => { S.speak = $('#speak').checked; save(); if (!S.speak) speechSynthesis.cancel(); };
  $('#keephist').onchange = () => { S.keepHistory = $('#keephist').checked; save(); };
  $('#omodel').onchange = () => { S.ollamaModel = $('#omodel').value.trim(); save(); doneState(); };
  $('#ourl').onchange = () => { S.ollamaUrl = $('#ourl').value.trim(); save(); };
  const fail = r => { if (r && r.error) { const e = new Error(r.error); e.status = r.status; throw e; } return r; };
  async function connectApi() {
    const key = $('#akey').value.trim(); if (!key) return;
    apiStatus('Checking the key…'); $('#aconnect').disabled = true;
    const asClaude = async () => {
      const models = fail(await G.claudeModels(key)).ids.filter(m => /^claude-/.test(m.id));
      if (!models.length) throw new Error('This key has no Claude models available.');
      const keep = models.find(m => m.id === S.claudeModel) || models.find(m => /haiku/.test(m.id)) || models[0];
      Object.assign(S, { apiVendor: 'claude', claudeKey: key, claudeModel: keep.id, models });
    };
    const asGemini = async () => {
      const r = fail(await G.geminiModels(key)), models = r.models;
      if (!models.length) throw new Error('This key has no Gemini models available.');
      const keep = models.find(m => m.id === S.geminiModel) || models.find(m => m.id === r.recommended) || models[0];
      Object.assign(S, { apiVendor: 'gemini', geminiKey: key, geminiModel: keep.id, models });
    };
    try {
      if (/^sk-ant-/.test(key)) await asClaude();
      else if (/^AIza/.test(key)) await asGemini();
      else { try { await asClaude(); } catch (e) { await asGemini(); } }
      save(); $('#akey').value = ''; fillModels();
      apiStatus('Key works. Choose a model below, then press Save.');
      $('#model').focus();
    } catch (e) {
      apiStatus((e.status === 400 || e.status === 401 || e.status === 403) ? 'That key was rejected. Copy it again from console.anthropic.com or aistudio.google.com.' : e.message);
    }
    $('#aconnect').disabled = false;
  }
  $('#aconnect').onclick = connectApi;
  $('#akey').addEventListener('keydown', e => { if (e.key === 'Enter') connectApi(); });
  $('#model').onchange = () => {
    const v = $('#model').value;
    if (S.apiVendor === 'claude') S.claudeModel = v; else S.geminiModel = v;
    $('#modelhint').textContent = hintFor(v); save(); apiStatus();
  };
  $('#otest').onclick = async () => {
    S.ollamaModel = $('#omodel').value.trim(); S.ollamaUrl = $('#ourl').value.trim(); save(); doneState();
    $('#ostatus').textContent = 'Testing… the first reply can take up to a minute while the model loads.';
    const r = await G.chat({ ...S, provider: 'ollama' }, 'Reply with the single word: ready', [{ role: 'user', text: 'Are you there?' }]);
    $('#ostatus').textContent = r.error ? r.error : 'Working. ' + S.ollamaModel + ' replied: ' + r.text.slice(0, 40);
  };

  // ---------- microphone permission and test ----------
  const MIC_BLOCKED = 'Blocked by macOS. Turn on Glance in System Settings > Privacy & Security > Microphone, then reopen Glance.';
  async function micState() {
    const st = await G.micStatus();
    $('#micperm').hidden = st === 'granted';
    $('#micstatus').textContent = st === 'granted' ? 'Microphone allowed' : st === 'denied' || st === 'restricted' ? MIC_BLOCKED : 'Not allowed yet';
    return st;
  }
  $('#micperm').onclick = async () => { const ok = await G.micAccess(); if (!ok) $('#micstatus').textContent = MIC_BLOCKED; micState(); };
  let micTest = null;
  function stopMicTest() { if (micTest) { clearTimeout(micTest.timer); const r = micTest.rec; micTest = null; $('#meter').hidden = true; $('#mictest').textContent = 'Test microphone'; return r.stop(); } return null; }
  $('#mictest').onclick = async () => {
    if (micTest) { finishMicTest(); return; }
    if (!(await G.micAccess())) { micState(); $('#mictext').textContent = MIC_BLOCKED; return; }
    micState();
    const rec = new window.Recorder();
    try { await rec.start(); } catch (e) { $('#mictext').textContent = 'Could not open the microphone: ' + e.message; return; }
    let peak = 0;
    rec.onLevel = v => { peak = Math.max(peak, v); $('#meterbar').style.width = Math.min(100, v * 900) + '%'; };
    micTest = { rec, peak: () => peak, timer: setTimeout(finishMicTest, 5000) };
    $('#meter').hidden = false; $('#mictest').textContent = 'Stop';
    $('#mictext').textContent = 'Listening for 5 seconds. Say something like "what does this graph show?"';
  };
  async function finishMicTest() {
    if (!micTest) return;
    const spoke = micTest.rec.spoke, peak = micTest.peak(), audio = stopMicTest();
    if (peak < 0.003) { $('#mictext').textContent = 'The microphone is on but heard silence. Check the input device in System Settings > Sound > Input.'; return; }
    if (!spoke || audio.length < 4000) { $('#mictext').textContent = 'The microphone works (sound level ' + peak.toFixed(3) + '), but no speech was detected. Try again and speak up.'; return; }
    $('#mictext').textContent = 'The microphone works. Turning what you said into text…';
    try {
      const text = await (await voiceModel()).transcribe(audio);
      $('#mictext').textContent = text ? 'The microphone works. Heard: "' + text + '"' : 'The microphone works, but the words were not clear. Try again closer to the Mac.';
    } catch (e) { $('#mictext').textContent = 'The microphone works, but the voice model failed: ' + e.message; }
  }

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
  // The mic opens when the snip starts (so it is warm), but Penn only asks for a question once the crop is done:
  // 5 quiet seconds means "just explain it"; once you talk, he keeps listening until you pause for 2 seconds.
  const ASK_WINDOW = 5000, END_PAUSE = 2000, MAX_LISTEN = 60000;
  async function startListening() {
    stopListening(); state.micError = null;
    const ok = await G.micAccess();
    if (!ok) { state.micError = 'Microphone not allowed. Open settings and press Allow microphone. You can still type.'; return; }
    const r = new window.Recorder();
    try { await r.start(); } catch (e) { state.micError = 'Could not open the microphone: ' + e.message; return; }
    state.rec = r; state.micError = null;
    clearTimeout(state.snipTimer); state.snipTimer = setTimeout(stopListening, 120000); // never leave it on if the snip is abandoned
  }
  function stopListening() { clearTimeout(state.snipTimer); const r = state.rec; state.rec = null; return r ? { audio: r.stop(), spoke: r.spoke } : null; }
  function waitForQuestion(cropAt) {
    return new Promise(res => {
      let shown = '';
      const show = (text, kind) => { if (text !== shown) { shown = text; G.say({ text, kind }); } };
      let t;
      const finish = () => { clearInterval(t); state.waiting = null; res(stopListening()); };
      state.waiting = finish; // clicking the buddy means "that's my question, go"
      t = setInterval(() => {
        const r = state.rec, now = Date.now();
        if (!r) { clearInterval(t); state.waiting = null; return res(null); }
        // talking counts if it is happening now, or was still going right as the crop finished
        const talking = r.spoke && r.lastSpeech > cropAt - END_PAUSE;
        let done;
        if (talking) { show('Hearing you…', 'hearing'); done = now - r.lastSpeech > END_PAUSE; }
        else { const left = Math.ceil((ASK_WINDOW - (now - cropAt)) / 1000); show('Listening… ask me (' + Math.max(1, left) + ')', 'listening'); done = now - cropAt >= ASK_WINDOW; }
        if (done || now - cropAt > MAX_LISTEN) finish();
      }, 150);
    });
  }

  // ---------- snipping ----------
  G.onBuddy(() => { if (state.waiting) state.waiting(); else G.snip(); });
  $('#snip').onclick = () => { if (!ready()) { openSettings(true); return pill('error', 'Connect a model first.', 3000); } G.snip(); };
  G.onSnipStart(() => {
    if (!ready()) { G.cancel(); G.panel('show'); openSettings(true); pill('error', 'Connect a model first.', 3000); return; }
    speechSynthesis.cancel(); pill('', ''); state.listening = startListening();
  });
  G.onCancel(() => { stopListening(); pill('', ''); G.say(null); G.mood('idle'); });
  G.onError(msg => { stopListening(); G.say(null); G.panel('show'); pill('error', msg, 9000); G.mood('idle'); });
  G.onCrop(async msg => {
    if (!msg || state.handled.has(msg.id)) return; state.handled.add(msg.id);
    const cropAt = Date.now();
    openHistory(false);
    state.session = { id: msg.id, created: Date.now(), image: msg.image, msgs: [], turns: [] };
    const card = newCard(msg.image);
    await state.listening; // a very quick crop can land before the mic has finished opening
    let q = '', note = state.micError;
    if (state.rec) {
      G.mood('listening');
      const got = await waitForQuestion(cropAt);
      if (got && got.spoke && got.audio.length > 4000) {
        G.mood('thinking'); G.say({ text: 'Got it, one sec…', kind: 'thinking' });
        try { q = await (await voiceModel()).transcribe(got.audio); if (!q) note = 'Could not make out the words, so here is an explanation of the snip.'; }
        catch (e) { note = 'Could not understand the audio (' + e.message + '). Explaining the snip instead.'; }
      }
    }
    G.say(null); G.panel('show');
    await ask(q || 'Explain this.', q ? 'voice' : 'default', card);
    if (note) pill('error', note, 6000);
  });

  // ---------- thread ----------
  function md(t) {
    const blocks = esc(t.trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').split(/\n\s*\n/);
    return blocks.map(b => {
      const lines = b.split('\n');
      if (lines.every(l => /^\s*[-•*]\s+/.test(l))) return '<ul>' + lines.map(l => '<li>' + l.replace(/^\s*[-•*]\s+/, '') + '</li>').join('') + '</ul>';
      return '<p>' + lines.map(l => l.replace(/^\s*[-•*]\s+/, '• ')).join('<br>') + '</p>';
    }).join('');
  }
  const EMPTY = $('#empty').outerHTML;
  function newChat() {
    speechSynthesis.cancel();
    state.session = null; state.card = null; state.busy = false; // an answer still on its way is dropped (see ask)
    openHistory(false); $('#thread').innerHTML = EMPTY; $('#q').value = '';
    pill('ready', 'New chat. Snip something to start.', 2200); G.mood('idle');
  }
  $('#newchat').onclick = newChat;
  function newCard(image, at) {
    $('#empty') && $('#empty').remove();
    const c = document.createElement('article'); c.className = 'snipcard';
    c.innerHTML = `<img alt="Your snip"><div class="src">Snip · ${when(at || Date.now())}</div><div class="turns"></div>`;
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
  const HOW = { voice: 'said', default: 'no question asked', typed: 'typed', action: '' };
  function qNode(text, how) { const el = document.createElement('div'); el.className = 'q'; el.innerHTML = esc(text) + (HOW[how] ? `<span class="how">${HOW[how]}</span>` : ''); return el; }
  const answerHTML = (text, used) => md(text) + `<span class="note">Answered by ${esc(used)}</span>`;
  function addActs(turns, text) {
    const acts = document.createElement('div'); acts.className = 'acts';
    for (const [name, prompt] of ACTIONS) {
      const b = document.createElement('button'); b.textContent = name;
      b.onclick = () => prompt ? ask(prompt, 'action') : navigator.clipboard.writeText(text).then(() => pill('ready', 'Copied.', 1500));
      acts.appendChild(b);
    }
    turns.appendChild(acts);
  }

  // ---------- history (saved on this Mac by the main process) ----------
  function when(t) {
    const d = new Date(t), now = new Date(), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
    return days === 0 ? time : days === 1 ? 'Yesterday ' + time : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  // the first answer opens by naming what the snip is, which makes a good title when no question was asked
  const titleFor = t => (t.how === 'default' ? (t.a.replace(/\*\*|`/g, '').match(/^[^.!?\n]{4,120}/) || ['Explained a snip'])[0] : t.q).trim();
  let saveWarned = false;
  async function persist(sess) {
    if (!S.keepHistory || sess.noSave || !sess.id) return;
    sess.title = sess.title || titleFor(sess.turns[0]);
    const r = await G.history.save({ id: sess.id, created: sess.created, title: sess.title, image: sess.image, msgs: sess.msgs, turns: sess.turns });
    if (r.error && !saveWarned) { saveWarned = true; pill('error', 'Could not save this chat to history: ' + r.error, 5000); }
  }
  function openHistory(open) {
    $('#history').hidden = !open; document.body.classList.toggle('hist', open); $('#histbtn').setAttribute('aria-expanded', String(open));
    if (open) { openSettings(false); renderHistory(); disarmClear(); }
  }
  async function renderHistory() {
    const r = await G.history.list(), list = r.ok || [], ul = $('#histlist');
    $('#histempty').hidden = list.length > 0; $('#histclear').hidden = !list.length;
    if (r.error) { $('#histempty').hidden = false; $('#histempty').textContent = 'Could not read history: ' + r.error; }
    ul.innerHTML = list.map(c => `<li class="hitem"><button class="hopen" data-id="${esc(c.id)}">${c.thumb ? `<img src="${c.thumb}" alt="">` : ''}<span class="htext"><span class="htitle">${esc(c.title)}</span><span class="hmeta">${esc(when(c.updated))} · ${c.count} ${c.count === 1 ? 'answer' : 'answers'}</span></span></button><button class="hdel" data-id="${esc(c.id)}" aria-label="Delete this chat" title="Delete"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`).join('');
    ul.querySelectorAll('.hopen').forEach(b => b.onclick = () => openChat(b.dataset.id));
    ul.querySelectorAll('.hdel').forEach(b => b.onclick = async () => {
      await G.history.remove(b.dataset.id);
      if (state.session && state.session.id === b.dataset.id) state.session.noSave = true; // deleted means gone: stop re-saving it
      renderHistory();
    });
  }
  async function openChat(id) {
    const r = await G.history.load(id);
    if (r.error) return pill('error', 'Could not open that chat: ' + r.error, 4000);
    const c = r.ok;
    speechSynthesis.cancel(); state.busy = false; G.mood('idle');
    state.session = { id: c.id, created: c.created, title: c.title, image: c.image, msgs: c.msgs || [], turns: c.turns || [] };
    $('#thread').innerHTML = '';
    const card = newCard(c.image, c.created), turns = card.querySelector('.turns');
    for (const t of state.session.turns) { const a = document.createElement('div'); a.className = 'a'; a.innerHTML = answerHTML(t.a, t.used); turns.append(qNode(t.q, t.how), a); }
    const last = state.session.turns[state.session.turns.length - 1];
    if (last) addActs(turns, last.a);
    openHistory(false); scrollEnd();
  }
  let clearTimer;
  function disarmClear() { clearTimeout(clearTimer); const b = $('#histclear'); b.classList.remove('armed'); b.textContent = 'Delete all'; }
  $('#histclear').onclick = async () => {
    const b = $('#histclear');
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Click again to delete all'; clearTimer = setTimeout(disarmClear, 3000); return; }
    disarmClear(); await G.history.clear();
    if (state.session) state.session.noSave = true;
    renderHistory(); pill('ready', 'History deleted.', 2000);
  };
  $('#histbtn').onclick = () => openHistory($('#history').hidden);
  $('#histclose').onclick = () => openHistory(false);

  async function ask(text, how, card) {
    text = (text || '').trim(); if (!text || (state.busy && state.busy === state.session)) return;
    if (!state.session) { pill('error', 'Snip something first, then ask about it.', 3500); return; }
    if (!ready()) { openSettings(true); return pill('error', 'Connect a model first.', 3000); }
    card = card || state.card;
    const turns = card.querySelector('.turns');
    turns.querySelectorAll('.acts').forEach(a => a.remove());
    const qEl = qNode(text, how);
    const aEl = document.createElement('div'); aEl.className = 'a'; aEl.innerHTML = '<span class="typing">Thinking…</span>';
    turns.append(qEl, aEl); scrollEnd();
    state.busy = state.session; G.mood('thinking');
    pill('thinking', (S.provider === 'ollama' ? S.ollamaModel + ' on this Mac' : S.apiVendor === 'claude' ? 'Claude' : 'Gemini') + ' is looking at your snip…' + (S.provider === 'ollama' ? ' The first answer can take up to a minute.' : ''));
    const sess = state.session;
    const userMsg = { role: 'user', text };
    if (!sess.msgs.length) userMsg.image = sess.image;
    const res = await G.chat(llmSettings(), systemPrompt(), [...sess.msgs, userMsg]);
    if (state.session !== sess) { if (!state.busy || state.busy === sess) { state.busy = false; G.mood('idle'); } return; } // the chat was cleared or replaced meanwhile
    if (res.error) {
      aEl.className = 'a err'; aEl.textContent = 'No answer: ' + res.error;
      pill('error', 'The model did not answer.', 4000);
    } else {
      sess.msgs.push(userMsg, { role: 'model', text: res.text });
      sess.turns.push({ q: text, how, a: res.text, used: res.used });
      aEl.innerHTML = answerHTML(res.text, res.used);
      addActs(turns, res.text);
      persist(sess);
      pill('', ''); speak(res.text);
    }
    state.busy = false; G.mood('idle'); scrollEnd();
  }
  const sendTyped = () => { const t = $('#q').value; $('#q').value = ''; ask(t, 'typed'); };
  $('#send').onclick = sendTyped;
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendTyped(); } });

  loadSettings(); micState();
})();
