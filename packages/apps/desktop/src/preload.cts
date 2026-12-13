import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('sixm', {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    quit: () => ipcRenderer.send('app:quit')
});
