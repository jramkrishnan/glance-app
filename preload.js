// The small, explicit API each Glance window gets. No Node access in the pages themselves.
const { contextBridge, ipcRenderer } = require('electron');
const on = ch => cb => ipcRenderer.on(ch, (e, ...a) => cb(...a));
contextBridge.exposeInMainWorld('glance', {
  snip: () => ipcRenderer.send('glance:snip'),
  buddy: () => ipcRenderer.send('glance:buddy'),
  crop: image => ipcRenderer.send('glance:crop', image),
  cancel: () => ipcRenderer.send('glance:cancel'),
  drag: d => ipcRenderer.send('glance:drag', d),
  menu: () => ipcRenderer.send('glance:menu'),
  mood: m => ipcRenderer.send('glance:mood', m),
  say: msg => ipcRenderer.send('glance:say', msg),
  confetti: () => ipcRenderer.send('glance:confetti'),
  panel: what => ipcRenderer.send('glance:panel', what),
  chat: (s, system, msgs, id) => ipcRenderer.invoke('glance:chat', s, system, msgs, id),
  stopChat: id => ipcRenderer.send('glance:chat-stop', id),
  saveNote: (note, mode, id) => ipcRenderer.invoke('glance:note-save', note, mode, id),
  history: {
    save: chat => ipcRenderer.invoke('glance:history-save', chat),
    list: () => ipcRenderer.invoke('glance:history-list'),
    load: id => ipcRenderer.invoke('glance:history-load', id),
    remove: id => ipcRenderer.invoke('glance:history-delete', id),
    clear: () => ipcRenderer.invoke('glance:history-clear')
  },
  claudeModels: key => ipcRenderer.invoke('glance:claude-models', key),
  geminiModel: key => ipcRenderer.invoke('glance:gemini-model', key),
  geminiModels: key => ipcRenderer.invoke('glance:gemini-models', key),
  micStatus: () => ipcRenderer.invoke('glance:mic-status'),
  micAccess: () => ipcRenderer.invoke('glance:mic-access'),
  onShot: on('glance:shot'),
  onSnipStart: on('glance:snip-start'),
  onCrop: on('glance:crop'),
  onCancel: on('glance:cancel'),
  onError: on('glance:error'),
  onMood: on('glance:mood'),
  onLook: on('glance:look'),
  onSay: on('glance:say'),
  onActivity: on('glance:activity'),
  onSaySide: on('glance:say-side'),
  onConfetti: on('glance:confetti'),
  onBuddy: on('glance:buddy'),
  onHidden: on('glance:hidden'),
  onSettings: on('glance:settings')
});
