const { agrees, grid } = require("./plain.js");
agrees("three players", { shape: grid(4, 4), win: 3, players: 3 }, 7);
agrees("three players, four in a row", { shape: grid(4, 4), win: 4, players: 3 }, 7);
agrees("three players, falling marks", { shape: grid(4, 4), win: 3, players: 3, gravity: true }, 5);
agrees("four players", { shape: grid(4, 4), win: 3, players: 4 }, 7);
agrees("five players", { shape: grid(4, 4), win: 3, players: 5 }, 7);
