'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// The desktop API exists only on WidContact's own pages. On any other page
// loaded in this window (for example the TikTok sign-in) nothing is exposed.
if (location.origin === 'https://widcontact.com') {
  contextBridge.exposeInMainWorld('widcontactDesktop', Object.freeze({
    isDesktop: true,
    version: () => ipcRenderer.invoke('app:version'),
    features: Object.freeze(['keys', 'rcon']),
    keysAvailable: () => ipcRenderer.invoke('keys:available'),
    pressKeys: input => ipcRenderer.invoke('keys:press', input),
    rconTest: input => ipcRenderer.invoke('rcon:test', input),
    rcon: input => ipcRenderer.invoke('rcon:run', input),
  }));
}
