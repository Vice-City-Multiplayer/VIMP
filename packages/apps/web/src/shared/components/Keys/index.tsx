const Keys = ({ keys }: { keys: string[] }) => (
    <span aria-hidden='true' className='flex shrink-0 items-center gap-1'>
        {keys.map((key) => (
            <kbd key={key} className='grid h-[18px] min-w-[18px] place-items-center rounded-[4px] border border-line px-1 font-sans text-[10.5px] font-medium text-muted'>{key}</kbd>
        ))}
    </span>
);

export default Keys;
