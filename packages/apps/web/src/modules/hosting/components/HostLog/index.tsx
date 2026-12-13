import Face from '@/shared/components/Face';
import Section from '@/shared/components/Section';
import { Hosting } from '@sixm/contracts/hosting/domain';

interface HostLogProps{
    hosting: Hosting;
}

const HostLog = ({ hosting }: HostLogProps) => (
    <>
        {hosting.running && (
            <Section title='Playing now' note={hosting.players.length === 0 ? 'Nobody has joined yet.' : `${hosting.players.length} connected`}>
                {hosting.players.length === 0 ? <p className='px-4 py-6 text-center text-[13px] text-faint'>Share your address and wait for friends.</p> : hosting.players.map((player) => (
                    <div key={player} className='flex h-10 items-center gap-2.5 border-b border-line px-4 text-[13px] last:border-b-0'>
                        <Face name={player} />
                        {player}
                    </div>
                ))}
            </Section>
        )}
        {hosting.log.length === 0 ? null : (
            <Section title='Log'>
                <pre aria-label='Server log' className='max-h-64 overflow-auto bg-side px-4 py-3 font-mono text-[11.5px] leading-5 text-muted'>{hosting.log.join('\n')}</pre>
            </Section>
        )}
    </>
);

export default HostLog;
