import Download from '@/components/Download';

const Hero = () => (
    <header className='hero'>
        <h1 aria-label='The GTA VI Multiplayer.'>
            <span className='ln' aria-hidden='true'><span>The GTA <span className='vi'>VI</span></span></span>
            <span className='ln' aria-hidden='true'><span>Multiplayer.</span></span>
        </h1>
        <div className='hero-foot'>
            <p className='lede'>Browse servers, host your own, and play with friends and mods.</p>
            <Download />
        </div>
    </header>
);

export default Hero;
