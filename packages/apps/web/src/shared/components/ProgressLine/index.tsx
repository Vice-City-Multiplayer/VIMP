const FULL = 100;

interface ProgressLineProps{
    value: number;
    total: number;
    label: string;
}

const ProgressLine = ({ value, total, label }: ProgressLineProps) => {
    const percent = total > 0 ? Math.min(FULL, (value / total) * FULL) : 0;

    return (
        <div role='progressbar' aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} className='h-1 w-full overflow-hidden rounded-full bg-fill'>
            <div className='h-full rounded-full bg-foreground transition-[width] duration-200' style={{ width: `${percent}%` }} />
        </div>
    );
};

export default ProgressLine;
