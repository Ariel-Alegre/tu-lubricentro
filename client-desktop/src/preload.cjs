const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('TU_LUBRICENTRO_API_URL', location.origin);
contextBridge.exposeInMainWorld('TU_LUBRICENTRO_DESKTOP', {
  bootstrap: () => ipcRenderer.invoke('desktop:bootstrap'),
  activate: (email, password) => ipcRenderer.invoke('desktop:activate', { email, password }),
  status: () => ipcRenderer.invoke('desktop:status'),
  sync: () => ipcRenderer.invoke('desktop:sync'),
  openWhatsApp: (url) => ipcRenderer.invoke('desktop:open-whatsapp', url),
  backup: () => ipcRenderer.invoke('desktop:backup'),
  restore: () => ipcRenderer.invoke('desktop:restore'),
});
