export interface DesktopBridge{
    minimize: () => void;
    toggleMaximize: () => void;
    close: () => void;
}

export const desktopBridge = (window as Window & { sixm?: DesktopBridge }).sixm ?? null;
