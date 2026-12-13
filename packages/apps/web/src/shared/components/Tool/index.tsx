import { LucideIcon } from 'lucide-react';

const TONES = {
    ghost: 'text-muted hover:bg-hover hover:text-foreground',
    outline: 'border border-line text-foreground hover:bg-hover',
    solid: 'bg-foreground font-medium text-panel hover:opacity-90'
} as const;

interface ToolProps{
    icon?: LucideIcon;
    label?: string;
    hint?: string;
    tone?: keyof typeof TONES;
    type?: 'button' | 'submit';
    isDisabled?: boolean;
    isPressed?: boolean;
    iconClass?: string;
    onPress?: () => void;
}

const Tool = ({ icon: Icon, label = '', hint = '', tone = 'ghost', type = 'button', isDisabled = false, isPressed, iconClass = '', onPress }: ToolProps) => (
    <button
        type={type}
        onClick={onPress}
        disabled={isDisabled}
        aria-label={label === '' ? hint : undefined}
        aria-pressed={isPressed}
        title={hint === '' ? undefined : hint}
        className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md text-[12.5px] transition-colors disabled:pointer-events-none disabled:opacity-50 ${label === '' ? 'w-7 justify-center' : 'px-2.5'} ${TONES[tone]}`}
    >
        {Icon === undefined ? null : <Icon className={`size-[15px] ${iconClass}`} aria-hidden='true' />}
        {label === '' ? null : <span>{label}</span>}
    </button>
);

export default Tool;
