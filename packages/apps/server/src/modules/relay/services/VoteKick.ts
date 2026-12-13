import { Player } from '../contracts/player';

export const VOTE_KICK_COMMAND = '/vote-kick';
export const KICKED_REASON = 'kicked by vote';

const VOTE_MS = 60_000;
const STARTER_COOLDOWN_MS = 120_000;
const BAN_MS = 15 * 60_000;
const MINIMUM_VOTES = 2;
const MINUTE_MS = 60_000;
const ID = /^\d+$/;

export interface VoteKickHooks{
    announce: (text: string) => void;
    tell: (player: Player, text: string) => void;
    kick: (player: Player) => void;
}

interface Vote{
    target: Player;
    voters: Set<string>;
    endsAt: number;
}

export const votesNeeded = (players: number) => Math.max(MINIMUM_VOTES, Math.floor((players - 1) / 2) + 1);

export default class VoteKick{
    #hooks: VoteKickHooks;
    #vote: Vote | null = null;
    #cooldowns = new Map<string, number>();
    #bans = new Map<string, number>();

    constructor(hooks: VoteKickHooks){
        this.#hooks = hooks;
    }

    vote(caller: Player, wanted: string, players: Player[], now: number){
        const name = wanted.trim();
        if(name === '') return this.#hooks.tell(caller, `Usage: ${VOTE_KICK_COMMAND} <name or id>`);
        const target = this.#find(name, players);
        if(!target) return this.#hooks.tell(caller, `Nobody here is called ${name}.`);
        if(target === caller) return this.#hooks.tell(caller, 'You cannot vote to kick yourself.');

        const vote = this.#vote;
        if(vote === null) return this.#start(caller, target, players, now);
        if(vote.target !== target) return this.#hooks.tell(caller, `A vote to kick ${vote.target.name} is already running.`);
        if(vote.voters.has(caller.key)) return this.#hooks.tell(caller, `You already voted to kick ${target.name}.`);

        vote.voters.add(caller.key);
        if(this.#settle(vote, players, now)) return;
        this.#hooks.announce(`${caller.name} votes to kick ${target.name} (${this.#tally(vote, players)}).`);
    }

    left(player: Player, players: Player[], now: number){
        const vote = this.#vote;
        if(vote === null) return;
        if(vote.target === player){
            this.#vote = null;
            return this.#hooks.announce(`The vote to kick ${player.name} ended: they left.`);
        }
        vote.voters.delete(player.key);
        this.#settle(vote, players, now);
    }

    expire(now: number, players: Player[]){
        const vote = this.#vote;
        if(vote === null || now < vote.endsAt) return;
        this.#vote = null;
        this.#hooks.announce(`The vote to kick ${vote.target.name} failed (${this.#tally(vote, players)}).`);
    }

    refusalFor(host: string, now: number): string | null{
        const until = this.#bans.get(host);
        if(until === undefined) return null;
        if(now >= until){
            this.#bans.delete(host);
            return null;
        }
        return `${KICKED_REASON}: you can come back in ${Math.ceil((until - now) / MINUTE_MS)} min`;
    }

    #start(starter: Player, target: Player, players: Player[], now: number){
        const others = players.filter((player) => player !== target).length;
        if(others < MINIMUM_VOTES) return this.#hooks.tell(starter, `A vote needs at least ${MINIMUM_VOTES + 1} players in the game.`);
        const cooldown = this.#cooldowns.get(starter.key) ?? 0;
        if(now < cooldown) return this.#hooks.tell(starter, `You can start another vote in ${Math.ceil((cooldown - now) / 1000)} s.`);

        this.#cooldowns.set(starter.key, now + STARTER_COOLDOWN_MS);
        const vote: Vote = { target, voters: new Set([starter.key]), endsAt: now + VOTE_MS };
        this.#vote = vote;
        this.#hooks.announce(`${starter.name} wants to kick ${target.name} (${this.#tally(vote, players)}). Type ${VOTE_KICK_COMMAND} ${target.name} to agree.`);
    }

    #settle(vote: Vote, players: Player[], now: number){
        if(this.#votesOf(vote, players) < votesNeeded(players.length)) return false;
        this.#vote = null;
        this.#bans.set(vote.target.host, now + BAN_MS);
        this.#hooks.announce(`${vote.target.name} was kicked by vote (${this.#tally(vote, players)}).`);
        this.#hooks.kick(vote.target);
        return true;
    }

    #votesOf(vote: Vote, players: Player[]){
        return players.filter((player) => vote.voters.has(player.key)).length;
    }

    #tally(vote: Vote, players: Player[]){
        return `${this.#votesOf(vote, players)}/${votesNeeded(players.length)}`;
    }

    #find(wanted: string, players: Player[]){
        const lower = wanted.toLowerCase();
        const byId = ID.test(wanted) ? players.find((player) => player.id === Number(wanted)) : undefined;
        return byId ?? players.find((player) => player.name.toLowerCase() === lower);
    }
}
