interface FaceProps{
    name: string;
    size?: number;
}

const shadeOf = (name: string) => 0.34 + ([...name].reduce((sum, char) => sum + char.charCodeAt(0) * 7, 0) % 5) * 0.05;

const initialOf = (name: string) => name.trim().charAt(0).toUpperCase() || '?';

const Face = ({ name, size = 20 }: FaceProps) => (
    <span
        aria-hidden='true'
        className='grid shrink-0 place-items-center rounded-full font-semibold text-white'
        style={{ width: size, height: size, background: `oklch(${shadeOf(name)} 0 0)`, fontSize: Math.max(9, size * 0.42) }}
    >
        {initialOf(name)}
    </span>
);

export default Face;
