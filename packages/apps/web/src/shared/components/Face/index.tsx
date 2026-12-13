interface FaceProps{
    name: string;
    size?: number;
}

const hueOf = (name: string) => [...name].reduce((sum, char) => sum + char.charCodeAt(0) * 7, 0) % 360;

const initialOf = (name: string) => name.trim().charAt(0).toUpperCase() || '?';

const Face = ({ name, size = 20 }: FaceProps) => (
    <span
        aria-hidden='true'
        className='grid shrink-0 place-items-center rounded-full font-medium text-white'
        style={{ width: size, height: size, background: `oklch(0.6 0.1 ${hueOf(name)})`, fontSize: Math.max(9, size * 0.45) }}
    >
        {initialOf(name)}
    </span>
);

export default Face;
