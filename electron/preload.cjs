// Seul pont entre la fenêtre et le poste : quelques opérations nommées, rien d'autre.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  list: () => ipcRenderer.invoke('cases:list'),
  save: (draft) => ipcRenderer.invoke('cases:save', draft),
  remove: (id) => ipcRenderer.invoke('cases:remove', id),
  settings: () => ipcRenderer.invoke('settings:get'),
  workspace: () => ipcRenderer.invoke('workspace:get'),
  setWorkspace: (w) => ipcRenderer.invoke('workspace:set', w),
  exportDoc: (doc, format) => ipcRenderer.invoke('doc:export', doc, format),
  history: (id) => ipcRenderer.invoke('cases:history', id),
  backup: {
    list: () => ipcRenderer.invoke('backup:list'),
    make: () => ipcRenderer.invoke('backup:make'),
    export: (phone) => ipcRenderer.invoke('backup:export', phone === true),
    pick: () => ipcRenderer.invoke('backup:pick'),
    restore: (name) => ipcRenderer.invoke('backup:restore', name),
  },
  data: {
    info: () => ipcRenderer.invoke('data:info'),
    show: () => ipcRenderer.invoke('data:show'),
    earlier: () => ipcRenderer.invoke('data:earlier'),
  },
  updates: {
    get: () => ipcRenderer.invoke('updates:get'),
    check: () => ipcRenderer.invoke('updates:check'),
    download: () => ipcRenderer.invoke('updates:download'),
    install: () => ipcRenderer.invoke('updates:install'),
    onState: (fn) => {
      const listener = (_event, state) => fn(state);
      ipcRenderer.on('updates:state', listener);
      return () => ipcRenderer.removeListener('updates:state', listener);
    },
  },
  feedback: {
    list: () => ipcRenderer.invoke('feedback:list'),
    add: (x) => ipcRenderer.invoke('feedback:add', x),
    update: (id, p) => ipcRenderer.invoke('feedback:update', id, p),
    remove: (id) => ipcRenderer.invoke('feedback:remove', id),
    sync: (signals) => ipcRenderer.invoke('feedback:sync', signals),
    crash: (c) => ipcRenderer.invoke('feedback:crash', c),
    path: () => ipcRenderer.invoke('feedback:path'),
    show: () => ipcRenderer.invoke('feedback:show'),
  },
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
});
