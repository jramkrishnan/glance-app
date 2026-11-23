// Glance: a floating study buddy. Main process: windows, screen capture, shortcut, model calls.
const { app, BrowserWindow, ipcMain, screen, desktopCapturer, globalShortcut, Menu, systemPreferences, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const llm = require('./llm');
const history = require('./history');
const notes = require('./notes');

const BUBBLE_W = 96, BUBBLE_H = 132;
let bubble = null, panel = null, overlay = null, sayWin = null, snipping = false, snipAborted = false;
const statePath = () => path.join(app.getPath('userData'), 'window-state.json');
const readState = () => { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (e) { return {}; } };
const writeState = s => { try { fs.writeFileSync(statePath(), JSON.stringify({ ...readState(), ...s })); } catch (e) {} };

function createBubble() {
  const wa = screen.getPrimaryDisplay().workArea;
  const saved = readState().bubble;
  const onScreen = saved && screen.getAllDisplays().some(d => saved.x >= d.bounds.x && saved.x < d.bounds.x + d.bounds.width && saved.y >= d.bounds.y && saved.y < d.bounds.y + d.bounds.height);
  bubble = new BrowserWindow({
    width: BUBBLE_W, height: BUBBLE_H, x: onScreen ? saved.x : wa.x + wa.width - BUBBLE_W - 24, y: onScreen ? saved.y : wa.y + Math.round(wa.height * 0.55),
    frame: false, transparent: true, resizable: false, movable: true, hasShadow: false, skipTaskbar: true, focusable: true,
    alwaysOnTop: true, fullscreenable: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  bubble.setAlwaysOnTop(true, 'floating');
  bubble.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  bubble.loadFile(path.join(__dirname, 'renderer', 'bubble.html'));
  // the buddy's eyes follow the pointer
  let last = '';
  const track = setInterval(() => {
    if (!bubble || bubble.isDestroyed()) return clearInterval(track);
    const p = screen.getCursorScreenPoint(), b = bubble.getBounds();
    const k = p.x + ',' + p.y + ',' + b.x + ',' + b.y; if (k === last) return; last = k;
    bubble.webContents.send('glance:look', { dx: p.x - (b.x + b.width / 2), dy: p.y - (b.y + 50) });
  }, 60);
}

// ---------- Clippy's speech bubble: a click-through card that floats above the buddy ----------
const SAY_W = 230, SAY_H = 64;
// Above the buddy when there is room; otherwise beside his head (left if there is room, else right),
// with the tail pointing at him, so it always reads as Clippy talking. Never below him.
function sayPlace() {
  const b = bubble.getBounds(), wa = screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y }).workArea;
  let x = Math.round(b.x + b.width / 2 - SAY_W / 2), y = b.y - SAY_H + 6, side = 'above';
  if (y < wa.y) {
    y = Math.max(wa.y, b.y + 46); // tail (19 px down the card) lines up with his mouth (y 65 in the buddy)
    if (b.x - SAY_W + 14 >= wa.x) { side = 'left'; x = b.x - SAY_W + 14; } else { side = 'right'; x = b.x + b.width - 14; }
  }
  x = Math.max(wa.x + 4, Math.min(x, wa.x + wa.width - SAY_W - 4));
  return { bounds: { x, y, width: SAY_W, height: SAY_H }, side };
}
const sayBounds = () => sayPlace().bounds;
function createSay() {
  sayWin = new BrowserWindow({
    ...sayBounds(), show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false,
    hasShadow: false, skipTaskbar: true, alwaysOnTop: true, fullscreenable: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  sayWin.setIgnoreMouseEvents(true);
  sayWin.setAlwaysOnTop(true, 'pop-up-menu'); // above the panel, so it is never hidden behind it
  sayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  sayWin.loadFile(path.join(__dirname, 'renderer', 'say.html'));
}
function say(msg) {
  if (!sayWin || sayWin.isDestroyed()) return;
  if (!msg || !msg.text) { sayWin.webContents.send('glance:say', null); setTimeout(() => { if (sayWin && !sayWin.isDestroyed()) sayWin.hide(); }, 160); return; }
  const p = sayPlace();
  sayWin.setBounds(p.bounds);
  sayWin.webContents.send('glance:say', { ...msg, side: p.side });
  if (!sayWin.isVisible()) sayWin.showInactive();
}
ipcMain.on('glance:say', (e, msg) => say(msg));

// ---------- confetti: a click-through layer around the buddy, made on first use ----------
let fxWin = null, fxHide = null;
const FX = 380;
function confetti() {
  if (!bubble) return;
  const b = bubble.getBounds(), wa = screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y }).workArea;
  const x = Math.round(Math.max(wa.x, Math.min(b.x + b.width / 2 - FX / 2, wa.x + wa.width - FX)));
  const y = Math.round(Math.max(wa.y, Math.min(b.y + 40 - FX / 2, wa.y + wa.height - FX)));
  const fire = () => {
    fxWin.setBounds({ x, y, width: FX, height: FX }); fxWin.showInactive();
    fxWin.webContents.send('glance:confetti', { x: b.x + b.width / 2 - x, y: b.y + 30 - y });
    clearTimeout(fxHide); fxHide = setTimeout(() => { if (fxWin && !fxWin.isDestroyed()) fxWin.hide(); }, 2600);
  };
  if (fxWin && !fxWin.isDestroyed()) return fire();
  fxWin = new BrowserWindow({
    x, y, width: FX, height: FX, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false,
    hasShadow: false, skipTaskbar: true, alwaysOnTop: true, fullscreenable: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  fxWin.setIgnoreMouseEvents(true);
  fxWin.setAlwaysOnTop(true, 'floating');
  fxWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  fxWin.loadFile(path.join(__dirname, 'renderer', 'fx.html'));
  fxWin.webContents.once('did-finish-load', fire);
}
ipcMain.on('glance:confetti', () => confetti());

const PANEL_W = 800, PANEL_H = 1240;
function panelBounds() {
  const b = bubble ? bubble.getBounds() : null;
  const d = b ? screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y + b.height / 2 }) : screen.getPrimaryDisplay();
  // float beside the buddy, on whichever side has room, kept inside the screen
  // size: whatever the person last dragged it to, else the default (800 x 1240), always kept inside the screen
  const wa = d.workArea, saved = readState().panel || {};
  const w = Math.min(saved.width || PANEL_W, wa.width - 24), h = Math.min(saved.height || PANEL_H, wa.height - 24);
  let x = b ? (b.x - w - 10 >= wa.x ? b.x - w - 10 : b.x + b.width + 10) : wa.x + wa.width - w - 24;
  x = Math.max(wa.x + 12, Math.min(x, wa.x + wa.width - w - 12));
  let y = b ? b.y + b.height / 2 - h / 2 : wa.y + 12;
  y = Math.max(wa.y + 12, Math.min(y, wa.y + wa.height - h - 12));
  return { x: Math.round(x), y: Math.round(y), width: w, height: h };
}
function createPanel() {
  panel = new BrowserWindow({
    ...panelBounds(), show: false, frame: false, resizable: true, minWidth: 340, minHeight: 420,
    alwaysOnTop: true, skipTaskbar: false, title: 'Glance', roundedCorners: true, hasShadow: true,
    // frosted glass: the page paints only a faint blue tint over the blurred desktop
    vibrancy: 'hud', visualEffectState: 'active', backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  panel.setAlwaysOnTop(true, 'floating');
  panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panel.loadFile(path.join(__dirname, 'renderer', 'panel.html'));
  panel.on('close', e => { if (!app.isQuitting) { e.preventDefault(); panel.hide(); } });
  panel.on('hide', () => panel.webContents.send('glance:hidden')); // stop reading aloud
  // the panel being used keeps Clippy awake: on focus, and every 15 s while it stays focused
  const busy = () => { if (bubble && !bubble.isDestroyed()) bubble.webContents.send('glance:activity'); };
  panel.on('focus', busy);
  setInterval(() => { if (panel && !panel.isDestroyed() && panel.isVisible() && panel.isFocused()) busy(); }, 15000);
  // remember the size the person picks ('resized' fires only when they finish dragging an edge, not when Glance moves it)
  panel.on('resized', () => { const [width, height] = panel.getSize(); writeState({ panel: { width, height } }); });
}
function showPanel(opts = {}) {
  if (!panel) return;
  if (!panel.isVisible()) panel.setBounds(panelBounds());
  if (opts.inactive) panel.showInactive(); else { panel.show(); panel.focus(); }
}

// ---------- snipping ----------
async function startSnip() {
  if (snipping) return;
  snipping = true; snipAborted = false;
  if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') === 'denied') {
    snipping = false;
    showPanel(); panel.webContents.send('glance:error', 'Glance needs Screen Recording permission. Open System Settings > Privacy & Security > Screen Recording, turn on Glance (or Electron), then quit and reopen Glance.');
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
    return;
  }
  const point = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  // the panel stays hidden: it only listens now, and opens once there is a snip to explain
  panel.webContents.send('glance:snip-start');
  bubble.webContents.send('glance:mood', 'listening');
  // keep Glance's own windows out of the picture
  const panelWasVisible = panel.isVisible();
  bubble.hide(); if (panelWasVisible) panel.setOpacity(0);
  await new Promise(r => setTimeout(r, 140));
  let shot;
  try {
    const size = { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const src = sources.find(s => String(s.display_id) === String(display.id)) || sources[0];
    if (!src || src.thumbnail.isEmpty()) throw new Error('the screen capture came back empty');
    shot = src.thumbnail.toDataURL();
  } catch (e) {
    bubble.showInactive(); panel.setOpacity(1); snipping = false;
    showPanel(); panel.webContents.send('glance:error', 'Could not capture the screen (' + e.message + '). On a Mac, allow Glance in System Settings > Privacy & Security > Screen Recording, then reopen it.');
    bubble.webContents.send('glance:mood', 'idle');
    return;
  }
  panel.setOpacity(1);
  if (snipAborted) { snipping = false; bubble.showInactive(); return; } // e.g. no model connected yet
  overlay = new BrowserWindow({
    x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height: display.bounds.height,
    frame: false, transparent: false, resizable: false, movable: false, enableLargerThanScreen: true, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, backgroundColor: '#111111', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  overlay.webContents.once('did-finish-load', () => { overlay.webContents.send('glance:shot', shot); overlay.show(); overlay.focus(); });
  overlay.on('closed', () => { overlay = null; snipping = false; if (bubble) bubble.showInactive(); });
}

ipcMain.on('glance:crop', (e, image) => {
  if (overlay) overlay.close();
  // the panel opens itself once Clippy has finished listening for a question
  panel.webContents.send('glance:crop', { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), image, meta: { title: 'Snip from your screen', url: '' } });
});
ipcMain.on('glance:cancel', () => { say(null); if (snipping && !overlay) { snipAborted = true; bubble.webContents.send('glance:mood', 'idle'); return; } if (overlay) overlay.close(); if (panel) panel.webContents.send('glance:cancel'); bubble.webContents.send('glance:mood', 'idle'); });
ipcMain.on('glance:snip', () => startSnip());
// buddy click: hide the panel if it is open; otherwise the panel decides (finish listening early, or start a snip)
ipcMain.on('glance:buddy', () => { if (!panel) return; if (panel.isVisible() && panel.getOpacity() > 0) panel.hide(); else panel.webContents.send('glance:buddy'); });
ipcMain.on('glance:mood', (e, mood) => { if (bubble) bubble.webContents.send('glance:mood', mood); });
ipcMain.on('glance:panel', (e, what) => { if (!panel) return; if (what === 'hide') panel.hide(); else if (what === 'toggle') { panel.isVisible() ? panel.hide() : showPanel(); } else showPanel(); });

// bubble dragging: the bubble reports pointer moves in screen coordinates
let dragOrigin = null;
ipcMain.on('glance:drag', (e, d) => {
  if (!bubble) return;
  if (d.phase === 'start') { const [x, y] = bubble.getPosition(); dragOrigin = { x, y, sx: d.sx, sy: d.sy }; }
  else if (d.phase === 'move' && dragOrigin) { bubble.setPosition(Math.round(dragOrigin.x + d.sx - dragOrigin.sx), Math.round(dragOrigin.y + d.sy - dragOrigin.sy)); if (sayWin && sayWin.isVisible()) { const p = sayPlace(); sayWin.setBounds(p.bounds); sayWin.webContents.send('glance:say-side', p.side); } }
  else if (d.phase === 'end') { dragOrigin = null; const [x, y] = bubble.getPosition(); writeState({ bubble: { x, y } }); }
});
ipcMain.on('glance:menu', () => {
  Menu.buildFromTemplate([
    { label: 'Snip and ask', accelerator: 'Alt+Shift+S', click: startSnip },
    { label: panel && panel.isVisible() ? 'Hide panel' : 'Show panel', click: () => panel.isVisible() ? panel.hide() : showPanel() },
    { label: 'Settings…', click: () => { showPanel(); panel.webContents.send('glance:settings'); } },
    { type: 'separator' },
    { label: 'Quit Glance', click: () => { app.isQuitting = true; app.quit(); } }
  ]).popup({ window: bubble });
});

// ---------- model calls run here, so no browser CORS rules apply (Ollama works without OLLAMA_ORIGINS) ----------
const clean = err => ({ error: err.message, status: err.status || 0 });
const wrap = fn => async (e, ...a) => { try { return { ok: await fn(...a) }; } catch (err) { return clean(err); } };
ipcMain.handle('glance:history-save', wrap(chat => history.save(chat)));
ipcMain.handle('glance:history-list', wrap(() => history.list()));
ipcMain.handle('glance:history-load', wrap(id => history.load(id)));
ipcMain.handle('glance:history-delete', wrap(id => history.remove(id)));
ipcMain.handle('glance:history-clear', wrap(() => history.clear()));
ipcMain.handle('glance:note-save', wrap((note, mode, id) => notes.save(note || {}, mode, id)));
// A chat request can carry an id; glance:chat-stop with that id cancels it (the Stop button). Stopping
// closes the connection, so the provider stops working on it too (Ollama stops generating).
const running = new Map();
ipcMain.handle('glance:chat', async (e, s, system, msgs, id) => {
  const ac = new AbortController(); if (id) running.set(id, ac);
  try { return await llm.chat(s, system, msgs, ac.signal); }
  catch (err) { return ac.signal.aborted ? { stopped: true } : clean(err); }
  finally { if (id) running.delete(id); }
});
ipcMain.on('glance:chat-stop', (e, id) => { const ac = running.get(id); if (ac) ac.abort(); });
ipcMain.handle('glance:claude-models', async (e, key) => { try { return { ids: await llm.claudeModels(key) }; } catch (err) { return clean(err); } });
ipcMain.handle('glance:gemini-model', async (e, key) => { try { return { model: await llm.pickGeminiModel(key) }; } catch (err) { return clean(err); } });
ipcMain.handle('glance:gemini-models', async (e, key) => { try { return await llm.geminiModels(key); } catch (err) { return clean(err); } });
// the real macOS answer (Chromium's own permission check always says yes here, because of the handlers below)
ipcMain.handle('glance:mic-status', () => process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('microphone') : 'granted');
ipcMain.handle('glance:mic-access', async () => {
  if (process.platform !== 'darwin') return true;
  if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
  try { return await systemPreferences.askForMediaAccess('microphone'); } catch (e) { return false; }
});

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media'));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media');
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  createBubble(); createPanel(); createSay();
  if (!globalShortcut.register('Alt+Shift+S', startSnip)) console.warn('Option+Shift+S is taken by another app');
});
app.on('before-quit', () => { app.isQuitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {});
