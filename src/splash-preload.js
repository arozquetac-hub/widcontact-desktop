'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('widcontactSplash', Object.freeze({
  onStatus: listener => { ipcRenderer.on('update:status', (_event, status) => listener(status)); },
}));
