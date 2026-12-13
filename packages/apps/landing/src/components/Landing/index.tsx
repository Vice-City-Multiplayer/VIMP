import Architecture from '@/components/Architecture';
import Footer from '@/components/Footer';
import Hero from '@/components/Hero';
import Nav from '@/components/Nav';
import Showcase from '@/components/Showcase';

const Landing = () => (
    <div className='wrap'>
        <Nav />
        <Hero />
        <Showcase />
        <Architecture />
        <Footer />
    </div>
);

export default Landing;
