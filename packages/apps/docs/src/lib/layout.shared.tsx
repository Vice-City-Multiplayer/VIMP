import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';

export const gitConfig = {
    user: 'Vice-City-Multiplayer',
    repo: 'VIMP',
    branch: 'main',
    dir: 'packages/apps/docs/content/docs'
};

export function baseOptions(): BaseLayoutProps{
    return {
        nav: {
            title: 'VIMP'
        },
        links: [
            {
                text: 'Download',
                url: 'https://github.com/Vice-City-Multiplayer/VIMP/releases/latest',
                external: true
            }
        ],
        githubUrl: 'https://github.com/Vice-City-Multiplayer/VIMP'
    };
}
