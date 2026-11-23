// Glance panel: listens only during a snip, asks the model about the picture, keeps the conversation going.
(() => {
  const $ = s => document.querySelector(s);
  const G = window.glance;
  const S = { provider: 'api', apiVendor: '', geminiKey: '', geminiModel: '', claudeKey: '', claudeModel: '', models: [], ollamaModel: 'gemma3:4b', ollamaUrl: 'http://localhost:11434', level: 'student', speak: true, keepHistory: true };
  const state = { req: null, lastNoteId: '', noting: false, attach: [], dict: null, sending: false, session: null, card: null, busy: false, handled: new Set(), rec: null, snipTimer: null, listening: null, micError: null };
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
  function openSettings(open) { if (open) { openHistory(false); openQuiz(false); } $('#settings').hidden = !open; $('#gear').setAttribute('aria-expanded', String(open)); if (!open) stopMicTest(); }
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
  // The mic opens when the snip starts (so it is warm). After the crop the panel opens and Clippy takes dictation:
  // each stretch of speech is turned into text and added to the box after a short pause. Nothing is sent until
  // Enter or the send button; an empty box then means "explain this".
  const PAUSE = 1200, MAX_DICTATE = 90000;
  async function startListening() {
    stopListening(); state.micError = null;
    const ok = await G.micAccess();
    if (!ok) { state.micError = 'Microphone not allowed, so type your question. (Settings > Allow microphone.)'; return; }
    const r = new window.Recorder();
    try { await r.start(); } catch (e) { state.micError = 'Could not open the microphone (' + e.message + '), so type your question.'; return; }
    state.rec = r; state.micError = null;
    clearTimeout(state.snipTimer); state.snipTimer = setTimeout(stopListening, 120000); // never leave it on if the snip is abandoned
  }
  function stopListening() { clearTimeout(state.snipTimer); const r = state.rec; state.rec = null; if (r) r.stop(); }

  // dictation: state.dict = { rec, takenAt, timer, queue, said } while the mic is taking a question
  function addToDraft(text) {
    const q = $('#q'), sep = q.value && !/\s$/.test(q.value) ? ' ' : '';
    q.value += sep + text; q.dispatchEvent(new Event('input'));
    if (state.dict) state.dict.said += sep + text;
  }
  function transcribeLater(d, audio) {
    if (audio.length < 8000) return; // under half a second: a click or a cough
    d.queue = d.queue.then(async () => {
      try { const t = await (await voiceModel()).transcribe(audio); if (t) addToDraft(t); }
      catch (e) { pill('error', 'Could not turn that into text (' + e.message + '). You can type instead.', 5000); }
    });
  }
  function startDictation(r, cropAt) {
    const d = state.dict = { rec: r, takenAt: cropAt - 60000, queue: Promise.resolve(), said: '', startedAt: cropAt };
    let shown = '';
    const show = (text, kind) => { if (text !== shown) { shown = text; G.say({ text, kind }); } };
    G.mood('listening');
    pill('listening', 'Listening. Speak or type, then press Enter. Enter on its own explains the snip.');
    d.timer = setInterval(() => {
      const now = Date.now();
      if (now - d.startedAt > MAX_DICTATE) { stopDictation(true); pill('ready', 'Mic off. Press Enter to send, or type more.', 4000); return; }
      const talking = r.spoke && r.lastSpeech > d.takenAt;
      if (talking && now - r.lastSpeech > PAUSE) { d.takenAt = now; transcribeLater(d, r.take()); }
      show(talking ? 'Hearing you…' : 'Listening… press Enter when done', talking ? 'hearing' : 'listening');
    }, 150);
  }
  // keep = transcribe whatever was said since the last pause; returns once the text is in the box
  async function stopDictation(keep) {
    const d = state.dict; if (!d) return;
    state.dict = null; clearInterval(d.timer);
    const r = d.rec;
    if (keep && r.spoke && r.lastSpeech > d.takenAt) transcribeLater(d, r.take());
    stopListening(); G.say(null); G.mood('idle');
    await d.queue;
    return d.said;
  }

  // ---------- snipping ----------
  G.onBuddy(() => G.snip()); // only reaches here while the panel is hidden; when it is open, a click hides it
  G.onHidden(() => { if (state.dict) stopDictation(true); });
  $('#snip').onclick = () => { if (!ready()) { openSettings(true); return pill('error', 'Connect a model first.', 3000); } G.snip(); };
  G.onSnipStart(() => {
    if (!ready()) { G.cancel(); G.panel('show'); openSettings(true); pill('error', 'Connect a model first.', 3000); return; }
    speechSynthesis.cancel(); pill('', ''); stopDictation(false); state.listening = startListening();
  });
  G.onCancel(() => { stopListening(); pill('', ''); G.say(null); G.mood('idle'); });
  G.onError(msg => { stopListening(); G.say(null); G.panel('show'); pill('error', msg, 9000); G.mood('idle'); });
  G.onCrop(async msg => {
    if (!msg || state.handled.has(msg.id)) return; state.handled.add(msg.id);
    const cropAt = Date.now();
    openHistory(false); openQuiz(false);
    const open = state.session;
    if (open && !open.noSave && (open.image || open.turns.length)) {
      // a chat is open: the snip joins it (until New chat), and rides along with the next question
      open.pendingSnip = await shrinkImage(msg.image).catch(() => msg.image);
      newCard(msg.image);
    } else {
      state.session = { id: msg.id, created: Date.now(), image: msg.image, msgs: [], turns: [] };
      newCard(msg.image);
    }
    $('#q').value = ''; $('#q').placeholder = 'Ask about this snip, or press Enter to explain it';
    G.panel('show'); $('#q').focus();
    await state.listening; // a very quick crop can land before the mic has finished opening
    if (state.rec) startDictation(state.rec, cropAt);
    else pill('ready', state.micError || 'Type a question, or press Enter to explain the snip.', 6000);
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
    stopAnswer(); state.session = null; state.card = null; state.busy = false; sendMode(); // an answer still on its way is stopped
    stopDictation(false); state.attach = []; renderTray();
    openHistory(false); openQuiz(false); $('#thread').innerHTML = EMPTY; $('#q').value = ''; $('#q').placeholder = 'Type a question, or snip something';
    pill('ready', 'New chat. Snip something to start.', 2200); G.mood('idle');
  }
  $('#newchat').onclick = newChat;
  function newCard(image, at) {
    $('#empty') && $('#empty').remove();
    const c = document.createElement('article'); c.className = 'snipcard';
    c.innerHTML = (image ? '<img alt="Your snip">' : '') + `<div class="src">${image ? 'Snip' : 'Chat'} · ${when(at || Date.now())}</div><div class="turns"></div>`;
    if (image) { const im = c.querySelector('img'); im.onload = scrollEnd; im.src = image; }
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
  function qNode(text, how, files) {
    const el = document.createElement('div'); el.className = 'q';
    const chips = (files || []).map(f => `<span class="qfile">${f.kind === 'image' ? 'Image' : f.kind === 'pdf' ? 'PDF' : 'File'} · ${esc(f.name)}</span>`).join('');
    el.innerHTML = (chips ? `<span class="qfiles">${chips}</span>` : '') + esc(text) + (HOW[how] ? `<span class="how">${HOW[how]}</span>` : '');
    return el;
  }
  const answerHTML = (text, used) => md(text) + `<span class="note">Answered by ${esc(used)}</span>`;
  function addActs(turns, text) {
    const acts = document.createElement('div'); acts.className = 'acts';
    for (const [name, prompt] of ACTIONS) {
      const b = document.createElement('button'); b.textContent = name;
      b.onclick = () => prompt ? ask(prompt, 'action') : navigator.clipboard.writeText(text).then(() => pill('ready', 'Copied.', 1500));
      acts.appendChild(b);
    }
    const sb = document.createElement('button'); sb.textContent = 'Summarize chat'; sb.title = 'Summarize the whole chat here and add it to this chat\'s note in Notes';
    sb.onclick = () => summarizeChat(); acts.appendChild(sb);
    const nb = document.createElement('button'); nb.textContent = 'Save to Notes'; nb.onclick = () => saveToNotes('button', 'button');
    acts.appendChild(nb);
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
    const r = await G.history.save({ id: sess.id, created: sess.created, title: sess.title, image: sess.image, msgs: sess.msgs, turns: sess.turns, noteId: sess.noteId || '', notedTurns: sess.notedTurns || 0 });
    if (r.error && !saveWarned) { saveWarned = true; pill('error', 'Could not save this chat to history: ' + r.error, 5000); }
  }
  function openHistory(open) {
    $('#history').hidden = !open; document.body.classList.toggle('hist', open); $('#histbtn').setAttribute('aria-expanded', String(open));
    if (open) { openSettings(false); openQuiz(false); renderHistory(); disarmClear(); }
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
  // the snip that came with turn i (each turn is one user + one model message), if it was added to the chat later
  const turnSnip = (sess, i) => ((sess.msgs[2 * i] || {}).files || []).filter(f => f && f.snip).map(f => f.data)[0] || null;
  async function openChat(id) {
    const r = await G.history.load(id);
    if (r.error) return pill('error', 'Could not open that chat: ' + r.error, 4000);
    const c = r.ok;
    speechSynthesis.cancel(); stopAnswer(); state.busy = false; G.mood('idle'); stopDictation(false);
    state.attach = []; renderTray(); $('#q').placeholder = 'Type a follow-up';
    state.session = { id: c.id, created: c.created, title: c.title, image: c.image, msgs: c.msgs || [], turns: c.turns || [], noteId: c.noteId || '', notedTurns: c.notedTurns || 0 };
    sendMode();
    $('#thread').innerHTML = '';
    let card = newCard(c.image, c.created), turns = card.querySelector('.turns');
    state.session.turns.forEach((t, i) => {
      const later = t.snip && turnSnip(state.session, i); // a snip added to this chat later gets its own card
      if (later) { card = newCard(later); turns = card.querySelector('.turns'); }
      const a = document.createElement('div'); a.className = 'a'; a.innerHTML = answerHTML(t.a, t.used); turns.append(qNode(t.q, t.how, t.files), a);
    });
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

  async function ask(text, how, card, files = []) {
    text = (text || '').trim(); if (!text || (state.busy && state.busy === state.session)) return false;
    if (!ready()) { openSettings(true); pill('error', 'Connect a model first.', 3000); return false; }
    if (!state.session) { // no snip yet: a chat can also start from typing or an attachment
      state.session = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), created: Date.now(), image: null, msgs: [], turns: [] };
      card = newCard(null);
    }
    card = card || state.card;
    const turns = card.querySelector('.turns');
    turns.querySelectorAll('.acts').forEach(a => a.remove());
    const shown = files.map(f => ({ name: f.name, kind: f.kind }));
    const qEl = qNode(text, how, shown);
    const aEl = document.createElement('div'); aEl.className = 'a'; aEl.innerHTML = '<span class="typing">Thinking…</span>';
    turns.append(qEl, aEl); scrollEnd();
    state.busy = state.session; G.mood('thinking');
    pill('thinking', (S.provider === 'ollama' ? S.ollamaModel + ' on this Mac' : S.apiVendor === 'claude' ? 'Claude' : 'Gemini') + ' is thinking…' + (S.provider === 'ollama' ? ' The first answer can take up to a minute.' : ''));
    const sess = state.session;
    const snip = sess.pendingSnip; sess.pendingSnip = null;
    const sent = snip ? [{ name: 'Snip', kind: 'image', data: snip, snip: true }, ...files] : files;
    const userMsg = { role: 'user', text, ...(sent.length ? { files: sent } : {}) };
    // the snip rides along with the first question every time, so follow-ups (and reopened chats) still see it
    const convo = [...sess.msgs, userMsg].map((m, i) => i === 0 && sess.image ? { ...m, image: sess.image } : m);
    const req = state.req = { id: 'q' + Date.now() + Math.random().toString(36).slice(2, 6), sess }; sendMode();
    const res = await G.chat(llmSettings(), systemPrompt(), convo, req.id);
    if (state.req === req) state.req = null;
    sendMode();
    if (state.session !== sess) { if (!state.busy || state.busy === sess) { state.busy = false; G.mood('idle'); } return true; } // the chat was cleared or replaced meanwhile
    if (res.stopped) {
      aEl.className = 'a stopped'; aEl.textContent = 'Stopped. Edit your question and press Enter to ask again.';
      const q = $('#q'); if (!q.value.trim()) q.value = text; // your question comes back so you can resend or change it
      if (files.length && !state.attach.length) { state.attach = files; renderTray(); }
      if (snip && !sess.pendingSnip) sess.pendingSnip = snip;
      pill('ready', 'Stopped.', 2000); q.focus();
    } else if (res.error) {
      aEl.className = 'a err'; aEl.textContent = 'No answer: ' + res.error;
      pill('error', 'The model did not answer.', 4000);
      if (files.length && !state.attach.length) { state.attach = files; renderTray(); } // keep the attachments for a retry
      if (snip && !sess.pendingSnip) sess.pendingSnip = snip; // and the snip
    } else {
      sess.msgs.push(userMsg, { role: 'model', text: res.text });
      sess.turns.push({ q: text, how, a: res.text, used: res.used, ...(shown.length ? { files: shown } : {}), ...(snip ? { snip: true } : {}) });
      aEl.innerHTML = answerHTML(res.text, res.used);
      addActs(turns, res.text);
      persist(sess);
      pill('', ''); speak(res.text);
    }
    state.busy = false; G.mood('idle'); scrollEnd();
    return true;
  }

  // ---------- quiz: multiple-choice questions on topics from past chats ----------
  const PRAISE = ['Yay, nailed it!', 'Good job!', 'Exactly right!', 'You really know this one!', 'Brilliant, keep it up!'];
  const CHEER_UP = ["Not quite, but you'll get the next one!", 'Close! Give this one another look.', 'Mistakes are how it sticks. Keep going!', 'You can do better, I believe in you!', 'Study this one a little more, then crush it.'];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const QUIZ_N = 3, recentQs = () => { try { return JSON.parse(localStorage.getItem('glance.quizSeen') || '[]'); } catch (e) { return []; } };
  const quiz = { qs: [], i: 0, score: 0, run: 0 };
  function openQuiz(open) {
    $('#quiz').hidden = !open; document.body.classList.toggle('quizzing', open); $('#quizbtn').setAttribute('aria-expanded', String(open));
    if (open) { openHistory(false); openSettings(false); startQuiz(); } else { quiz.run++; }
  }
  $('#quizbtn').onclick = () => openQuiz($('#quiz').hidden);
  $('#quizclose').onclick = () => openQuiz(false);
  const qbody = html => { $('#quizbody').innerHTML = html; };

  async function startQuiz() {
    const run = ++quiz.run;
    $('#quizhead').textContent = 'Quiz';
    if (!ready()) { qbody('<p>Connect a model in settings first, then come back for a quiz.</p>'); return; }
    qbody('<div class="quizload"><span class="spin"></span>Picking topics from your past chats…</div>');
    const r = await G.history.list(), list = (r.ok || []).filter(c => c.count > 0);
    if (run !== quiz.run) return;
    if (!list.length) { qbody('<p>No past chats to quiz you on yet.</p><p class="note">Snip a few things and ask about them (with chat history on in settings), then come back.</p>'); return; }
    // a few random chats from the recent 60, so each round mixes different topics
    const chosen = shuffle(list.slice(0, 60)).slice(0, 4);
    const chats = (await Promise.all(chosen.map(c => G.history.load(c.id)))).map(x => x.ok).filter(Boolean);
    const material = chats.map((c, n) => `Topic ${n + 1}: ${c.title}\n` + (c.turns || []).map(t => `Q: ${t.q}\nA: ${t.a}`).join('\n').slice(0, 1800)).join('\n\n---\n\n');
    const seen = recentQs();
    const prompt = `Here is what I studied recently (my questions and the explanations I got):\n\n${material}\n\n` +
      `Write ${QUIZ_N} multiple-choice questions that check I understood these topics. Spread them across the topics.\n` +
      `Rules: test understanding of the ideas, not trivia about the chat. Each question under 30 words. Exactly 4 options, under 14 words each, one clearly correct, the others plausible. ` +
      `"explanation": why the correct answer is right, under 40 words. "why": for each option, under 20 words on why it is right or wrong.\n` +
      (seen.length ? `Do not repeat these recent questions:\n- ${seen.slice(-15).join('\n- ')}\n` : '') +
      `Reply with JSON only, no other text:\n{"questions":[{"topic":"short topic name","question":"...","options":[{"text":"...","why":"..."}],"answer":0,"explanation":"..."}]}`;
    qbody(`<div class="quizload"><span class="spin"></span>Writing ${QUIZ_N} questions about ${chats.length === 1 ? 'one topic' : chats.length + ' topics'}…</div>`);
    const res = await G.chat(llmSettings(), 'You write short, fair multiple-choice review questions. You reply with valid JSON only.', [{ role: 'user', text: prompt }]);
    if (run !== quiz.run) return;
    let qs = [];
    try {
      if (res.error) throw new Error(res.error);
      const raw = res.text.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1');
      qs = (JSON.parse(raw).questions || []).filter(q => q.question && Array.isArray(q.options) && q.options.length >= 2 && q.options[q.answer]);
      if (!qs.length) throw new Error('the model did not return any usable questions');
    } catch (e) { qbody(`<p>Could not make a quiz: ${esc(e.message)}</p><div class="qnav"><button id="qretry" class="primary">Try again</button></div>`); $('#qretry').onclick = startQuiz; return; }
    // shuffle the options so the right answer is not always in the same spot
    quiz.qs = qs.slice(0, QUIZ_N).map(q => {
      const opts = shuffle(q.options.map((o, k) => ({ text: typeof o === 'string' ? o : o.text, why: (o && o.why) || '', right: k === q.answer })));
      return { topic: q.topic || '', question: q.question, opts, explanation: q.explanation || '' };
    });
    try { localStorage.setItem('glance.quizSeen', JSON.stringify([...seen, ...quiz.qs.map(q => q.question)].slice(-40))); } catch (e) {}
    quiz.i = 0; quiz.score = 0;
    showQuestion();
  }

  function showQuestion() {
    const q = quiz.qs[quiz.i];
    $('#quizhead').textContent = `Question ${quiz.i + 1} of ${quiz.qs.length}`;
    qbody(`<div class="qmeta"><span class="qtopic">${esc(q.topic)}</span><span>Score ${quiz.score}/${quiz.i}</span></div>
      <p class="qtext">${esc(q.question)}</p>
      <div class="opts">${q.opts.map((o, k) => `<button class="opt" data-k="${k}"><span class="key">${'ABCD'[k] || k + 1}</span><span>${esc(o.text)}</span></button>`).join('')}</div>
      <p class="note">Click an answer, or press ${q.opts.map((o, k) => 'ABCD'[k]).join(' / ')}.</p>`);
    document.querySelectorAll('.opt').forEach(b => b.onclick = () => answer(+b.dataset.k));
  }

  function answer(k) {
    const q = quiz.qs[quiz.i]; if (!q || q.done) return;
    q.done = true;
    const chosen = q.opts[k], right = q.opts.find(o => o.right), ok = chosen.right;
    if (ok) quiz.score++;
    document.querySelectorAll('.opt').forEach((b, n) => { b.disabled = true; const o = q.opts[n]; b.classList.add(o.right ? 'right' : n === k ? 'wrong' : 'dim'); });
    const cheer = ok ? pick(PRAISE) : pick(CHEER_UP);
    const last = quiz.i === quiz.qs.length - 1;
    const v = document.createElement('div'); v.className = 'verdict ' + (ok ? 'good' : 'bad');
    v.innerHTML = ok
      ? `<h3>✓ Correct</h3><p>${esc(q.explanation || right.why)}</p><p class="cheer">${esc(cheer)}</p>`
      : `<h3>✗ Not quite</h3>${chosen.why ? `<p><b>Your pick:</b> ${esc(chosen.why)}</p>` : ''}<p><b>The answer is ${'ABCD'[q.opts.indexOf(right)]}:</b> ${esc(right.text)}. ${esc(q.explanation || right.why)}</p><p class="cheer">${esc(cheer)}</p>`;
    const nav = document.createElement('div'); nav.className = 'qnav';
    nav.innerHTML = `<button id="qnext" class="primary">${last ? 'See my score' : 'Next question'}</button>`;
    $('#quizbody').append(v, nav);
    $('#qnext').onclick = () => { if (last) showScore(); else { quiz.i++; showQuestion(); } };
    $('#qnext').focus();
    // Clippy reacts: a jump and confetti, or a sad droop, with the cheer in his speech bubble
    G.mood(ok ? 'happy' : 'sad'); if (ok) G.confetti();
    G.say({ text: cheer, kind: ok ? 'happy' : 'sad' });
    clearTimeout(quiz.moodTimer); quiz.moodTimer = setTimeout(() => { G.mood('idle'); G.say(null); }, 3200);
    speak(cheer + ' ' + (ok ? '' : 'The answer is ' + right.text + '. ') + (q.explanation || right.why));
  }

  function showScore() {
    const n = quiz.qs.length, sc = quiz.score;
    const msg = sc === n ? 'Perfect score! Look at you go.' : sc / n >= 0.5 ? "Nice work. A little review and you'll ace it." : 'Good start. Revisit these topics, then try another round.';
    $('#quizhead').textContent = 'Your score';
    qbody(`<p class="score">${sc} / ${n}</p><p>${esc(msg)}</p><div class="qnav"><button id="qback">Back to chat</button><button id="qagain" class="primary">Another round</button></div>`);
    $('#qagain').onclick = startQuiz; $('#qback').onclick = () => openQuiz(false);
    if (sc === n) { G.mood('happy'); G.confetti(); G.say({ text: 'Perfect score!', kind: 'happy' }); clearTimeout(quiz.moodTimer); quiz.moodTimer = setTimeout(() => { G.mood('idle'); G.say(null); }, 3200); }
  }
  document.addEventListener('keydown', e => {
    if ($('#quiz').hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = 'abcd'.indexOf(e.key.toLowerCase());
    const q = quiz.qs[quiz.i];
    if (k >= 0 && q && !q.done && document.querySelector('.opt') && k < q.opts.length) { e.preventDefault(); answer(k); }
  });

  // ---------- Save to Notes (Apple Notes, via the main process) ----------
  // "node" too: the speech model often hears "note" as "node"
  const APPEND_RE = /\badd (?:this|it|that) to (?:my|the) no(?:te|de)s?\b/i, NEW_RE = /\b(?:make a no(?:te|de)|save (?:this|that))\b/i;
  const noteIntent = said => !said ? null : APPEND_RE.test(said) ? 'append' : NEW_RE.test(said) ? 'new' : null;
  function stripNoteWords(t) {
    t = t.replace(APPEND_RE, ' ').replace(NEW_RE, ' ').replace(/\b(?:of (?:this|it|that)|please|for me)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    // drop the leftover glue at either end ("…idea, and" -> "…idea"), repeatedly
    for (let prev; prev !== t;) { prev = t; t = t.replace(/^(?:[\s,.;:!?-]+|(?:and|then|also)\b)/i, '').replace(/(?:[\s,.;:!-]+|\b(?:and|then|also))$/i, '').trim(); } // keeps a final "?"
    return t;
  }
  const boldTerms = text => [...new Set([...String(text).matchAll(/\*\*(.+?)\*\*/g)].map(m => m[1].trim()).filter(t => t.length <= 60))];
  // One call to the current model for a note as JSON: a short title, a few key points, key terms.
  const NOTE_JSON = 'Reply with JSON only: {"title":"2 to 5 words, like a notebook heading","bullets":["3 to 5 key points, each under 25 words"],"keyTerms":["2 to 6 key terms"]}';
  async function noteJSON(prompt, image) {
    const msgs = [{ role: 'user', text: prompt + '\n' + NOTE_JSON, ...(image ? { image } : {}) }];
    const res = await G.chat(llmSettings(), 'You write concise, accurate study notes. You keep only what matters. You reply with valid JSON only.', msgs);
    if (res.error) throw new Error(res.error);
    let j;
    try { j = JSON.parse(res.text.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); } catch (e) { throw new Error('the model did not return a usable note'); }
    const bullets = (Array.isArray(j.bullets) ? j.bullets : []).map(String).filter(Boolean).slice(0, 5);
    if (!bullets.length) throw new Error('the model did not return any note points');
    return { title: shortTitle(j.title), bullets, keyTerms: (Array.isArray(j.keyTerms) ? j.keyTerms : []).map(String).filter(Boolean).slice(0, 6), used: res.used };
  }
  // a notebook-style heading: at most 6 words, no trailing punctuation
  const shortTitle = t => String(t || '').replace(/[*#`"]/g, '').trim().split(/\s+/).slice(0, 6).join(' ').replace(/[.,;:!?-]+$/, '') || 'Glance note';
  // no model to summarise with: first sentence of each answer, bold words as key terms
  function plainSummary(sess, turns) {
    const first = t => String(t).replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/gm, '').split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).find(x => x.length > 15) || '';
    return { title: shortTitle(sess.title || titleFor(turns[0])), bullets: turns.map(t => first(t.a)).filter(Boolean).slice(0, 5), keyTerms: boldTerms(turns.map(t => t.a).join(' ')).slice(0, 6) };
  }
  // the chat so far -> a short note with only the important points (not the whole conversation)
  async function summarizeTurns(sess, turns) {
    if (!ready()) return plainSummary(sess, turns);
    const chat = turns.map(t => (t.how === 'default' ? '' : `Q: ${t.q}\n`) + `A: ${String(t.a).slice(0, 6000)}`).join('\n\n');
    return noteJSON(`Summarise this study conversation into a short note with only the important points. The reader is ${LEVEL[S.level]}\n\n${chat}`);
  }
  async function draftNote(sess, how) {
    // no answer yet: one call to the current model for a short note about the snip
    const snip = sess.pendingSnip, image = snip || sess.image; sess.pendingSnip = null;
    let note;
    try { note = await noteJSON(`Make a short study note about this${image ? ' snip' : ''}. The reader is ${LEVEL[S.level]}`, image); }
    catch (e) { if (snip) sess.pendingSnip = snip; throw e; }
    const { bullets } = note;
    // show it in the chat too, and keep it with the conversation (and history)
    const text = `**${note.title}**\n\n` + bullets.map(b => '- ' + b).join('\n') + (note.keyTerms.length ? `\n\nKey terms: ${note.keyTerms.join(', ')}` : '');
    const turns = state.card.querySelector('.turns'); turns.querySelectorAll('.acts').forEach(a => a.remove());
    const a = document.createElement('div'); a.className = 'a'; a.innerHTML = answerHTML(text, note.used);
    turns.append(qNode('Make a note', how === 'voice' ? 'voice' : 'action'), a); addActs(turns, text); scrollEnd();
    sess.msgs.push({ role: 'user', text: 'Make a short study note about this.', ...(snip ? { files: [{ name: 'Snip', kind: 'image', data: snip, snip: true }] } : {}) }, { role: 'model', text });
    sess.turns.push({ q: 'Make a note', how: how === 'voice' ? 'voice' : 'action', a: text, used: note.used, note: true, ...(snip ? { snip: true } : {}) });
    sess.title = sess.title || note.title; // so history shows the note's title, not "Make a note"
    persist(sess);
    return note;
  }
  // mode: 'new' | 'append' (to the last note made in this session) | 'button' (adds to this chat's note if it has one)
  async function saveToNotes(mode, how) {
    const sess = state.session;
    if (!sess) return pill('error', 'Snip something or ask a question first, then save it to Notes.', 3500);
    if (state.noting) return;
    if (!ready() && !sess.turns.length) { openSettings(true); return pill('error', 'Connect a model first.', 3000); }
    state.noting = true; G.mood('thinking'); pill('thinking', 'Saving to Notes…');
    try {
      // one note per chat: anything saved from this chat goes into its note (also after reopening it from History).
      // "add this to my note" in a chat without a note yet adds to the last note made this session.
      let note;
      const target = sess.noteId || (mode === 'append' ? state.lastNoteId || '' : '');
      const sameNote = !!target && target === sess.noteId;
      const from = sameNote ? (sess.notedTurns || 0) : 0;
      let fresh = sess.turns.slice(from);
      if (!sess.turns.length || sess.pendingSnip) { // a snip nobody asked about yet: a quick note about it
        pill('thinking', 'Writing a note about the snip…');
        const before = sess.turns.length, n = await draftNote(sess, how);
        note = { title: n.title, sections: [{ bullets: n.bullets }], keyTerms: n.keyTerms };
        fresh = sess.turns.slice(from, before); // earlier answers not in the note yet go in too
        if (fresh.some(t => !t.summary)) { const m = await summarizeTurns(sess, fresh.filter(t => !t.summary)); note.sections.unshift({ bullets: m.bullets }); note.keyTerms = [...new Set([...m.keyTerms, ...note.keyTerms])]; }
        fresh = sess.turns.slice(from);
      } else {
        if (!fresh.some(t => !t.summary)) { pill('ready', 'Already saved to Notes. New answers in this chat will be added next time.', 3500); return; }
        pill('thinking', 'Summarising the key points…');
        const n = await summarizeTurns(sess, fresh.filter(t => !t.summary));
        note = { title: n.title, sections: [{ bullets: n.bullets }], keyTerms: n.keyTerms };
      }
      // each snip goes into the note once: the chat's first snip with a new note, later snips with their part
      note.images = [...(!sameNote && sess.image ? [sess.image] : []), ...fresh.map(t => t.snip && turnSnip(sess, sess.turns.indexOf(t))).filter(Boolean)].slice(0, 6);
      const r = await G.saveNote(note, target ? 'append' : 'new', target);
      if (r.error) throw new Error(r.error);
      const { id, appended } = r.ok;
      sess.noteId = id; sess.notedTurns = sess.turns.length; state.lastNoteId = id;
      persist(sess); // remember which note belongs to this chat
      const msg = appended ? 'Added to your note in Notes (Glance folder).' : mode === 'append' && !target ? 'No note yet this session, so I made a new one in Notes (Glance folder).' : 'Saved to Notes (Glance folder).';
      pill('ready', msg, 4000); G.say({ text: appended ? 'Added to your note!' : 'Saved to Notes!', kind: 'happy' });
      setTimeout(() => G.say(null), 2200);
    } catch (e) {
      pill('error', e.message, 12000);
    } finally { state.noting = false; G.mood('idle'); }
  }

  // ---------- Summarize chat: the whole session in one summary, shown here and added to the chat's note ----------
  // Unlike Save to Notes (which adds only what is new), this always covers every answer in the chat.
  // It goes into this chat's note under "Summary of entire session" (a new note only if the chat has none), without images.
  const lastA = sess => (sess.turns[sess.turns.length - 1] || {}).a || '';
  async function summarizeChat() {
    const sess = state.session;
    if (!sess || !sess.turns.some(t => !t.summary)) return pill('error', 'Ask something first, then summarize the chat.', 3000);
    if (state.noting || (state.busy && state.busy === sess)) return pill('thinking', 'Busy. Try again in a moment.', 2500);
    if (!ready()) { openSettings(true); return pill('error', 'Connect a model first.', 3000); }
    state.noting = true; state.busy = sess; G.mood('thinking'); pill('thinking', 'Summarizing the whole chat…');
    const turns = state.card.querySelector('.turns'); turns.querySelectorAll('.acts').forEach(a => a.remove());
    const aEl = document.createElement('div'); aEl.className = 'a'; aEl.innerHTML = '<span class="typing">Summarizing…</span>';
    turns.append(qNode('Summarize the whole chat', 'action'), aEl); scrollEnd();
    let text = '';
    try {
      const all = sess.turns.filter(t => !t.summary);
      const chat = all.map(t => (t.how === 'default' ? '' : `Q: ${t.q}\n`) + `A: ${String(t.a).slice(0, 3000)}`).join('\n\n');
      const prompt = `Summarize this entire study session: every topic and snip in it, not just the last answer. The reader is ${LEVEL[S.level]}\n` +
        'Reply with JSON only: {"title":"2 to 5 words","overview":"1 or 2 sentences on what the session covered","bullets":["4 to 8 key points across the whole session, each under 25 words"],"keyTerms":["3 to 8 key terms"]}\n\n' + chat;
      const req = state.req = { id: 's' + Date.now() + Math.random().toString(36).slice(2, 6), sess }; sendMode();
      const res = await G.chat(llmSettings(), 'You write concise, accurate study summaries. You reply with valid JSON only.', [{ role: 'user', text: prompt }], req.id);
      if (state.req === req) state.req = null;
      sendMode();
      if (state.session !== sess) return;
      if (res.stopped) { aEl.className = 'a stopped'; aEl.textContent = 'Stopped.'; addActs(turns, lastA(sess)); pill('ready', 'Stopped.', 2000); return; }
      if (res.error) throw new Error(res.error);
      let j; try { j = JSON.parse(res.text.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); } catch (e) { throw new Error('the model did not return a usable summary'); }
      const title = shortTitle(j.title), overview = String(j.overview || '').trim();
      const bullets = (Array.isArray(j.bullets) ? j.bullets : []).map(String).filter(Boolean).slice(0, 8);
      const keyTerms = (Array.isArray(j.keyTerms) ? j.keyTerms : []).map(String).filter(Boolean).slice(0, 8);
      if (!bullets.length) throw new Error('the model did not return any summary points');
      text = `**Summary of entire session: ${title}**\n\n` + (overview ? overview + '\n\n' : '') + bullets.map(b => '- ' + b).join('\n') + (keyTerms.length ? `\n\nKey terms: ${keyTerms.join(', ')}` : '');
      aEl.innerHTML = answerHTML(text, res.used); addActs(turns, text); scrollEnd();
      sess.msgs.push({ role: 'user', text: 'Summarize this entire study session.' }, { role: 'model', text });
      sess.turns.push({ q: 'Summarize the whole chat', how: 'action', a: text, used: res.used, summary: true });
      persist(sess);
      // into Notes: appended to this chat's note, or a new note if the chat has none yet; no images
      pill('thinking', 'Adding the summary to Notes…');
      const target = sess.noteId || '';
      const sections = [{ heading: target ? title : 'Summary of entire session', ...(overview ? { text: overview } : {}) }, { bullets }];
      const r = await G.saveNote({ title: target ? 'Summary of entire session' : title, sections, keyTerms, images: [] }, target ? 'append' : 'new', target);
      if (r.error) throw new Error('The summary is here, but it could not go into Notes: ' + r.error);
      const { id, appended } = r.ok;
      sess.noteId = id; sess.notedTurns = sess.turns.length; state.lastNoteId = id; // the summary covers everything so far
      persist(sess);
      pill('ready', appended ? 'Summary added to your note in Notes (Glance folder).' : 'Summary saved to a new note in Notes (Glance folder).', 4000);
      G.say({ text: 'Summary saved!', kind: 'happy' }); setTimeout(() => G.say(null), 2200);
    } catch (e) {
      if (!text) { aEl.className = 'a err'; aEl.textContent = 'No summary: ' + e.message; addActs(turns, lastA(sess)); }
      pill('error', e.message, 12000);
    } finally { state.noting = false; if (state.busy === sess) state.busy = false; G.mood('idle'); }
  }

  // ---------- composer: Enter or the send button sends; nothing goes out before that ----------
  async function send() {
    // still answering in this chat: keep what you typed, and point at Stop
    if (state.busy && state.busy === state.session) { pill('thinking', 'Still answering. Press Stop (or Esc) to ask something else.', 3000); return; }
    if (state.sending) return;
    state.sending = true;
    try {
      let said = '';
      if (state.dict) { pill('thinking', 'Finishing what you said…'); said = await stopDictation(true); }
      const q = $('#q'), raw = q.value.trim(), files = state.attach;
      if (!raw && !files.length && !state.session) { pill('error', 'Snip something, attach a file, or type a question.', 3000); return; }
      const text = raw || (files.length ? 'Explain the attached ' + (files.length > 1 ? 'files' : 'file') + '.' : 'Explain this.');
      const how = !raw ? 'default' : said && raw === said.trim() ? 'voice' : 'typed';
      state.attach = []; renderTray(); q.value = ''; q.placeholder = 'Type a follow-up';
      // spoken note commands: "add this to my note" appends, "make a note" / "save this" makes a new one.
      // Plain text match on what was said (not on typed text), no extra model call.
      const intent = noteIntent(said);
      if (intent && state.session) {
        const rest = stripNoteWords(raw);
        if (rest.split(/\s+/).filter(Boolean).length >= 3 || files.length) { // a real question came with it: answer first, then save
          if (!(await ask(rest || text, 'voice', null, files))) return;
        }
        await saveToNotes(intent, 'voice');
        return;
      }
      await ask(text, how, null, files);
    } finally { state.sending = false; }
  }
  // ---------- Stop: while the model is answering, the send arrow becomes a stop button (Esc works too) ----------
  const SEND_ICON = $('#send').innerHTML, STOP_ICON = '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>';
  function sendMode() {
    const stop = !!state.req && state.req.sess === state.session, b = $('#send');
    if (b.classList.contains('stop') === stop) return;
    b.classList.toggle('stop', stop); b.innerHTML = stop ? STOP_ICON : SEND_ICON;
    b.setAttribute('aria-label', stop ? 'Stop' : 'Send'); b.title = stop ? 'Stop (Esc)' : '';
  }
  function stopAnswer() { if (!state.req) return false; G.stopChat(state.req.id); return true; }
  $('#send').onclick = () => $('#send').classList.contains('stop') ? stopAnswer() : send();
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#send').classList.contains('stop')) { e.preventDefault(); stopAnswer(); } });
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });

  // ---------- attachments: paste, drop, or the paperclip ----------
  const TEXT_EXT = /\.(csv|tsv|txt|md|json|xml|log|ya?ml|html?|sql|js|ts|py|ini|cfg)$/i;
  const MAX_FILES = 10, MAX_BYTES = 20 * 1024 * 1024, MAX_TEXT = 200000;
  const readAs = (file, how) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r[how](file); });
  async function shrinkImage(dataUrl, max = 2000) {
    const img = new Image(); img.src = dataUrl; await img.decode();
    if (img.naturalWidth <= max && img.naturalHeight <= max && dataUrl.length < 4e6) return dataUrl;
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  }
  async function addFiles(list) {
    for (const f of Array.from(list || [])) {
      const name = f.name || 'pasted image.png';
      if (state.attach.length >= MAX_FILES) { pill('error', 'Up to ' + MAX_FILES + ' attachments per message.', 3000); break; }
      if (f.size > MAX_BYTES) { pill('error', '"' + name + '" is over 20 MB.', 4000); continue; }
      try {
        if (/^image\/(png|jpe?g|gif|webp)$/.test(f.type)) state.attach.push({ name, kind: 'image', data: await shrinkImage(await readAs(f, 'readAsDataURL')) });
        else if (f.type === 'application/pdf' || /\.pdf$/i.test(name)) state.attach.push({ name, kind: 'pdf', data: (await readAs(f, 'readAsDataURL')).replace(/^data:[^;,]*/, 'data:application/pdf') });
        else if (/^text\//.test(f.type) || TEXT_EXT.test(name)) {
          let text = await readAs(f, 'readAsText');
          if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + '\n[… cut off: the file is longer than ' + MAX_TEXT.toLocaleString() + ' characters]';
          state.attach.push({ name, kind: 'text', text });
        } else {
          const ext = (name.match(/\.(\w+)$/) || [0, 'this type of'])[1];
          pill('error', 'Glance cannot read .' + ext + ' files yet. Save it as PDF or CSV, or snip it.', 5000);
        }
      } catch (e) { pill('error', 'Could not read "' + name + '": ' + e.message, 4000); }
    }
    renderTray();
  }
  const fileIcon = f => f.kind === 'image' && f.data ? `<img src="${f.data}" alt="">` : `<span class="ficon">${f.kind === 'pdf' ? 'PDF' : 'TXT'}</span>`;
  function renderTray() {
    const t = $('#tray');
    t.hidden = !state.attach.length;
    t.innerHTML = state.attach.map((f, i) => `<span class="chip">${fileIcon(f)}<span class="fname">${esc(f.name)}</span><button class="fx" data-i="${i}" aria-label="Remove ${esc(f.name)}">×</button></span>`).join('');
    t.querySelectorAll('.fx').forEach(b => b.onclick = () => { state.attach.splice(+b.dataset.i, 1); renderTray(); });
  }
  $('#attach').onclick = () => $('#file').click();
  $('#file').onchange = async () => { await addFiles($('#file').files); $('#file').value = ''; $('#q').focus(); };
  document.addEventListener('paste', e => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  // dropping a file anywhere on the panel attaches it (without this, Electron would open the file instead)
  let dragDepth = 0;
  document.addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; document.body.classList.add('dropping'); } });
  document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dropping'); } });
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; document.body.classList.remove('dropping'); addFiles(e.dataTransfer?.files); });

  loadSettings(); micState();
})();
