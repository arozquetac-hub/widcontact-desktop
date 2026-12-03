'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// The desktop API exists only on WidContact's own pages. On any other page
// loaded in this window (for example the TikTok sign-in) nothing is exposed.
if (location.origin === 'https://widcontact.com') {
  contextBridge.exposeInMainWorld('widcontactDesktop', Object.freeze({
    isDesktop: true,
    version: () => ipcRenderer.invoke('app:version'),
    startBridge: token => ipcRenderer.invoke('bridge:start', String(token || '')),
    stopBridge: () => ipcRenderer.invoke('bridge:stop'),
    bridgeState: () => ipcRenderer.invoke('bridge:state'),
    onBridgeState: listener => {
      if (typeof listener !== 'function') return () => {};
      const handler = (_event, state) => listener(state);
      ipcRenderer.on('bridge:state', handler);
      return () => ipcRenderer.removeListener('bridge:state', handler);
    },
  }));
}
