export interface DesktopBridge{
    minimize: () => void;
    toggleMaximize: () => void;
    close: () => void;
    quit: () => void;
}

export const desktopBridge = (window as Window & { vimp?: DesktopBridge }).vimp ?? null;
