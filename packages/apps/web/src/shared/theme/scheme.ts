const DARK = '(prefers-color-scheme: dark)';

const apply = (isDark: boolean) => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    root.dataset.theme = isDark ? 'dark' : 'light';
};

export const followSystemScheme = () => {
    const query = window.matchMedia(DARK);
    apply(query.matches);
    query.addEventListener('change', (event) => apply(event.matches));
};
