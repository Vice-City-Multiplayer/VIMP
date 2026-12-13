const UNITS = ['B', 'KB', 'MB', 'GB'];
const STEP = 1024;

export const formatSize = (bytes: number) => {
    let value = bytes;
    let unit = 0;
    while(value >= STEP && unit < UNITS.length - 1){
        value /= STEP;
        unit += 1;
    }
    return `${unit === 0 ? value : value.toFixed(1)} ${UNITS[unit]}`;
};
