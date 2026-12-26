const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('TU_LUBRICENTRO_API_URL', location.origin);
contextBridge.exposeInMainWorld('TU_LUBRICENTRO_DESKTOP', {
  bootstrap: () => ipcRenderer.invoke('desktop:bootstrap'),
  activate: (email, password) => ipcRenderer.invoke('desktop:activate', { email, password }),
  status: () => ipcRenderer.invoke('desktop:status'),
  onStatusChanged: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('desktop:status-changed', listener);
    return () => ipcRenderer.removeListener('desktop:status-changed', listener);
  },
  sync: () => ipcRenderer.invoke('desktop:sync'),
  openWhatsApp: (url) => ipcRenderer.invoke('desktop:open-whatsapp', url),
  backup: () => ipcRenderer.invoke('desktop:backup'),
  restore: () => ipcRenderer.invoke('desktop:restore'),
});
