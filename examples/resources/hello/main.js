const format = (value) => value.toFixed(1);

vimp.on('playerJoin', (player) => {
    player.message('Welcome to the server, ' + player.name + '! Type /pos to see where you are.');
    vimp.broadcast(player.name + ' joined (' + vimp.players().length + ' online)');
});

vimp.on('playerLeave', (player, why) => {
    vimp.broadcast(player.name + ' left (' + why + ')');
});

vimp.registerCommand('pos', (player) => {
    if(player.position === null){
        player.message('Your position is not known yet.');
        return;
    }
    const [x, y, z] = player.position;
    player.message('You are at ' + format(x) + ', ' + format(y) + ', ' + format(z) + ' facing ' + format(player.heading));
}, { help: 'show your position' });
