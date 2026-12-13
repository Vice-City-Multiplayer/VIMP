import { Hosting } from '@vodka-mp/contracts/hosting/domain';

interface HostLogProps{
    hosting: Hosting;
}

const HostLog = ({ hosting }: HostLogProps) => {
    if(hosting.log.length === 0) return null;

    return (
        <section aria-label='Server log' className='flex flex-col gap-2'>
            {hosting.running && (
                <p className='text-sm text-muted'>
                    {hosting.players.length === 0 ? 'Nobody has joined yet.' : `Playing now: ${hosting.players.join(', ')}`}
                </p>
            )}
            <pre className='max-h-64 overflow-auto rounded-lg border border-border bg-black/40 p-3 font-mono text-xs text-muted'>
                {hosting.log.join('\n')}
            </pre>
        </section>
    );
};

export default HostLog;
