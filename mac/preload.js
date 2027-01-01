const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('samplerNative', { save: files => ipcRenderer.invoke('save', files) });
