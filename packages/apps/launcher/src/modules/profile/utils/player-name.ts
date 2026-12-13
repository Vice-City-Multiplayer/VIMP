import { randomInt } from 'node:crypto';

const ADJECTIVES = ['Swift', 'Quiet', 'Lucky', 'Neon', 'Rapid', 'Silent', 'Brave', 'Sunny', 'Wild', 'Cosmic', 'Chrome', 'Velvet', 'Frosty', 'Golden', 'Rusty', 'Electric'];
const NOUNS = ['Falcon', 'Gator', 'Marlin', 'Pelican', 'Panther', 'Comet', 'Cruiser', 'Flamingo', 'Raven', 'Shark', 'Tiger', 'Viper', 'Wolf', 'Coyote', 'Heron', 'Mustang'];
const NUMBER_SPAN = 90;
const NUMBER_FLOOR = 10;

const pick = (words: string[]) => words[randomInt(words.length)];

export const playerName = () => `${pick(ADJECTIVES)}${pick(NOUNS)}${NUMBER_FLOOR + randomInt(NUMBER_SPAN)}`;
