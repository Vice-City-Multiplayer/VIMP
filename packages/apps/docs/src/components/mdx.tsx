import defaultMdxComponents from 'fumadocs-ui/mdx';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { File, Files, Folder } from 'fumadocs-ui/components/files';
import { Step, Steps } from 'fumadocs-ui/components/steps';
import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import { TypeTable } from 'fumadocs-ui/components/type-table';
import { Mermaid as MermaidBase } from 'fumadocs-mermaid/ui';
import type { ComponentProps } from 'react';
import type { MDXComponents } from 'mdx/types';

const transparentBgConfig = JSON.stringify({
    config: JSON.stringify({
        themeVariables: {
            background: 'transparent',
            clusterBkg: 'transparent',
            clusterBorder: 'transparent'
        }
    })
});

function Mermaid(props: ComponentProps<typeof MermaidBase>){
    return <MermaidBase {...props} config={props.config ?? transparentBgConfig} />;
}

export function getMDXComponents(components?: MDXComponents){
    return {
        ...defaultMdxComponents,
        Accordion,
        Accordions,
        File,
        Files,
        Folder,
        Step,
        Steps,
        Tab,
        Tabs,
        TypeTable,
        Mermaid,
        ...components
    } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global{
    type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
