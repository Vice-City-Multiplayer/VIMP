import LauncherRuntime, { LAUNCHER_URL } from './runtime.js';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const runtime = new LauncherRuntime();
const DARK_BACKGROUND = '#0b0b0d';
const LIGHT_BACKGROUND = '#fbfbfb';

const backgroundOf = () => nativeTheme.shouldUseDarkColors ? DARK_BACKGROUND : LIGHT_BACKGROUND;

let window: BrowserWindow | null = null;

const isLauncherPage = (url: string) => url.startsWith(LAUNCHER_URL);

const openOutside = (url: string) => {
    if(url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url);
};

const createWindow = async () => {
    window = new BrowserWindow({
        width: 1180,
        height: 760,
        minWidth: 900,
        minHeight: 560,
        frame: false,
        show: false,
        backgroundColor: backgroundOf(),
        autoHideMenuBar: true,
        webPreferences: {
            preload: join(here, 'preload.cjs'),
            contextIsolation: true,
            sandbox: true
        }
    });
    window.removeMenu();
    window.webContents.setWindowOpenHandler(({ url }) => {
        openOutside(url);
        return { action: 'deny' };
    });
    window.webContents.on('will-navigate', (event, url) => {
        if(isLauncherPage(url)) return;
        event.preventDefault();
        openOutside(url);
    });
    window.once('ready-to-show', () => window?.show());
    window.on('closed', () => {
        window = null;
    });
    await window.loadURL(LAUNCHER_URL);
};

const focusWindow = () => {
    if(window === null) return;
    if(window.isMinimized()) window.restore();
    window.focus();
};

ipcMain.on('window:minimize', () => window?.minimize());
ipcMain.on('window:toggle-maximize', () => {
    if(window?.isMaximized()) window.unmaximize();
    else window?.maximize();
});
ipcMain.on('window:close', () => window?.close());
ipcMain.on('app:quit', () => app.quit());
nativeTheme.on('updated', () => window?.setBackgroundColor(backgroundOf()));

if(!app.requestSingleInstanceLock()){
    app.quit();
}else{
    app.on('second-instance', focusWindow);
    app.on('window-all-closed', () => app.quit());
    app.on('before-quit', (event) => {
        if(!runtime.running) return;
        event.preventDefault();
        void runtime.stop().then(() => app.quit());
    });
    void app.whenReady().then(async () => {
        try{
            await runtime.start();
            await createWindow();
        }catch(cause: unknown){
            dialog.showErrorBox('SixM could not start', cause instanceof Error ? cause.message : String(cause));
            app.quit();
        }
    });
}
