const LABEL = 'Architecture. On the player\'s PC, the VIMP launcher writes connect.json with the server to join, and the VIMP.asi plugin inside GTA VI on VODKA writes status.json with the game state. The plugin and the game server exchange positions and chat over UDP. The game server announces itself to the master list over HTTPS, and the master list checks it is reachable over UDP. The launcher gets the server list from the master list over HTTPS and asks each game server for its name and players over UDP.';

const Architecture = () => (
    <section className='how' aria-labelledby='how-title'>
        <h2 id='how-title'>How it works</h2>
        <div className='arch-wrap'>
            <svg className='arch-svg' viewBox='0 0 960 440' role='img' aria-label={LABEL}>
                <defs>
                    <marker id='arrow' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='8' markerHeight='8' orient='auto-start-reverse'><path className='tip' d='M0 0 10 5 0 10z' /></marker>
                    <marker id='arrow-live' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path className='tip-live' d='M0 0 10 5 0 10z' /></marker>
                </defs>

                <rect className='zone' x='0' y='0' width='430' height='440' rx='22' />
                <text className='zl' x='22' y='30'>{'Player’s PC'}</text>
                <rect className='zone-in' x='22' y='232' width='386' height='186' rx='18' />
                <text className='zl' x='42' y='260'>GTA VI on VODKA</text>

                <rect className='node' x='40' y='50' width='350' height='64' rx='14' />
                <text className='nt' x='215' y='87' textAnchor='middle'>VIMP launcher</text>
                <rect className='node' x='56' y='316' width='318' height='64' rx='14' />
                <text className='nt' x='215' y='353' textAnchor='middle'>VIMP.asi plugin</text>

                <rect className='node' x='640' y='50' width='300' height='64' rx='14' />
                <text className='nt' x='790' y='87' textAnchor='middle'>Master list</text>
                <rect className='node' x='640' y='316' width='300' height='64' rx='14' />
                <text className='nt' x='790' y='344' textAnchor='middle'>Game server</text>
                <text className='ns' x='790' y='363' textAnchor='middle'>UDP 7788</text>

                <path className='e' d='M180 114V314' markerEnd='url(#arrow)' />
                <text className='el' x='170' y='206' textAnchor='end'>connect.json:</text>
                <text className='el' x='170' y='222' textAnchor='end'>server to join</text>
                <path className='e' d='M250 316V116' markerEnd='url(#arrow)' />
                <text className='el' x='260' y='206'>status.json:</text>
                <text className='el' x='260' y='222'>game state</text>

                <path className='e live' d='M376 348H638' markerStart='url(#arrow-live)' markerEnd='url(#arrow-live)' />
                <rect className='el-bg' x='440' y='318' width='164' height='20' rx='6' />
                <text className='el' x='522' y='332' textAnchor='middle'>positions and chat (UDP)</text>

                <path className='e' d='M392 72H638' markerEnd='url(#arrow)' />
                <rect className='el-bg' x='436' y='42' width='172' height='20' rx='6' />
                <text className='el' x='522' y='56' textAnchor='middle'>gets the server list (HTTPS)</text>

                <path className='e dot' d='M392 100L640 326' markerEnd='url(#arrow)' />
                <rect className='el-bg' x='438' y='196' width='176' height='20' rx='6' />
                <text className='el' x='526' y='210' textAnchor='middle'>asks name and players (UDP)</text>

                <path className='e' d='M740 316V116' markerEnd='url(#arrow)' />
                <text className='el' x='730' y='206' textAnchor='end'>announces itself</text>
                <text className='el' x='730' y='222' textAnchor='end'>(HTTPS)</text>
                <path className='e dot' d='M840 114V314' markerEnd='url(#arrow)' />
                <text className='el' x='850' y='206'>checks it is</text>
                <text className='el' x='850' y='222'>reachable (UDP)</text>
            </svg>
        </div>
    </section>
);

export default Architecture;
