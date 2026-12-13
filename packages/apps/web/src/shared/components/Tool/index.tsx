import { LucideIcon } from 'lucide-react';

const TONES = {
    ghost: 'text-muted hover:bg-hover hover:text-foreground',
    outline: 'bg-fill text-foreground hover:bg-pressed',
    solid: 'bg-foreground font-medium text-canvas hover:opacity-90'
} as const;

const SHAPES = {
    square: 'h-7 rounded-md',
    round: 'h-8 rounded-full'
} as const;

interface ToolProps{
    icon?: LucideIcon;
    label?: string;
    hint?: string;
    tone?: keyof typeof TONES;
    shape?: keyof typeof SHAPES;
    type?: 'button' | 'submit';
    isDisabled?: boolean;
    isPressed?: boolean;
    iconClass?: string;
    onPress?: () => void;
}

const Tool = ({ icon: Icon, label = '', hint = '', tone = 'ghost', shape = 'square', type = 'button', isDisabled = false, isPressed, iconClass = '', onPress }: ToolProps) => (
    <button
        type={type}
        onClick={onPress}
        disabled={isDisabled}
        aria-label={label === '' ? hint : undefined}
        aria-pressed={isPressed}
        title={hint === '' ? undefined : hint}
        className={`app-no-drag flex shrink-0 items-center gap-1.5 text-[12.5px] transition-colors disabled:pointer-events-none disabled:opacity-50 ${SHAPES[shape]} ${label === '' ? (shape === 'round' ? 'w-8 justify-center' : 'w-7 justify-center') : 'px-3'} ${TONES[tone]}`}
    >
        {Icon === undefined ? null : <Icon className={`size-[15px] ${iconClass}`} aria-hidden='true' />}
        {label === '' ? null : <span>{label}</span>}
    </button>
);

export default Tool;
