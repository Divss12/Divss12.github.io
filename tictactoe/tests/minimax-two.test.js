const { agrees, grid } = require("./plain.js");
agrees("3 by 3", { shape: grid(3, 3), win: 3 }, 0);
agrees("4 by 4, four in a row", { shape: grid(4, 4), win: 4 }, 6);
agrees("4 by 4, three in a row", { shape: grid(4, 4), win: 3 }, 7);
agrees("plus shape", { shape: [".##.", "####", "####", ".##."], win: 4 }, 3);
agrees("falling marks", { shape: grid(4, 4), win: 3, gravity: true }, 4);
agrees("falling marks with a hole", { shape: ["####", "#.##", "####", "####"], win: 3, gravity: true }, 4);
