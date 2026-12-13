const config = vimp.getConfig();
const kills = new Map();

const countOf = (player) => kills.get(player.id) || 0;

const scoreboard = () => {
    const top = vimp.players()
        .map((player) => ({ name: player.name, count: countOf(player) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 3)
        .map((entry) => entry.name + ' ' + entry.count)
        .join('   ');
    return top === '' ? 'No players' : top;
};

const draw = () => {
    for(const player of vimp.players()){
        player.ui.set('dm.back', { k: 'rect', x: 0.3, y: 0.01, w: 0.4, h: 0.04, color: '000000a0' });
        player.ui.set('dm.board', { k: 'text', x: 0.5, y: 0.018, text: scoreboard(), size: 0.02, align: 'c' });
        player.ui.set('dm.you', { k: 'text', x: 0.02, y: 0.9, text: 'Kills: ' + countOf(player), size: 0.025, color: 'ffd24dff' });
    }
};

const arm = (player) => {
    player.removeWeapons();
    player.giveWeapon(config.weapon, config.ammo);
};

vimp.on('playerJoin', (player) => {
    kills.set(player.id, 0);
    arm(player);
    player.message('Free for all! Kill everyone. /heal restores your health.');
    draw();
});

vimp.on('playerLeave', (player) => {
    kills.delete(player.id);
    setTimeout(draw, 0);
});

vimp.on('playerDeath', (victim, killer) => {
    if(killer !== null && killer.id !== victim.id){
        kills.set(killer.id, countOf(killer) + 1);
        killer.ui.toast('You killed ' + victim.name);
        vimp.broadcast(killer.name + ' killed ' + victim.name);
    }else{
        vimp.broadcast(victim.name + ' died');
    }
    draw();
    setTimeout(() => {
        if(vimp.getPlayer(victim.id) === undefined) return;
        victim.revive(config.spawn);
        arm(victim);
    }, config.respawnMs);
});

vimp.registerCommand('heal', (player) => {
    if(player.dead){
        player.message('You are dead.');
        return;
    }
    player.setHealth(100);
    player.setArmour(50);
    player.notify('Healed');
}, { help: 'restore your health and armour' });

vimp.on('resourceStart', (name) => {
    if(name === vimp.resource.name) draw();
});
