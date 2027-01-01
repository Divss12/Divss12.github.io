// Where the numbers in the "How the computer plays" section come from.
//
//   node tictactoe/tests/measure.js            everything, about two and a half minutes
//
// Each match is played by its own process. The computer gets 30 ms a move here instead of the
// second it gets in the real game, so "hard" is stronger in the browser than in these results.
const { execFile } = require("node:child_process"), { availableParallelism } = require("node:os");
const { TicTacToe } = require("../tictactoe.js"), { Search, chooseMove } = require("../ai.js"), { BOARDS } = require("../boards.js");

// How many positions it takes to solve 3 by 3 from the empty board
function countPositions() {
  const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const cells = new Array(9).fill(0);
  let seen = 0;
  // Textbook version: 1 and -1 are the two players, squares are tried in reading order
  const look = (player, prune, alpha, beta) => {
    seen++;
    if (lines.some(line => line.every(s => cells[s] === -player))) return -1;
    if (!cells.includes(0)) return 0;
    let best = -2;
    for (let s = 0; s < 9; s++) {
      if (cells[s]) continue;
      cells[s] = player;
      best = Math.max(best, -look(-player, prune, -beta, -alpha));
      cells[s] = 0;
      if (prune) { alpha = Math.max(alpha, best); if (alpha >= beta) break; }
    }
    return best;
  };
  const count = prune => { seen = 0; const result = look(1, prune, -2, 2); return `${seen.toLocaleString("en")} (result ${result})`; };
  console.log(`3 by 3, plain minimax:       ${count(false)}`);
  console.log(`3 by 3, with alpha-beta:     ${count(true)}`);
  const ours = new Search(new TicTacToe({ ...BOARDS[0], players: 2 })).run();
  console.log(`3 by 3, this game's AI:      ${ours.nodes.toLocaleString("en")} (result ${ours.score})`);
}

const TIME = 30;
function play(boardId, games, names) {
  const board = BOARDS.find(b => b.id === boardId), players = names.length, wins = {};
  let draws = 0;
  names.forEach(name => wins[name] = 0);
  for (let n = 0; n < games; n++) {
    const game = new TicTacToe({ ...board, players }), who = p => names[(p + n) % players];   // everyone takes turns at going first
    const blocks = names.map((_, p) => who(p) !== "easy");
    while (!game.over && !game.winners.length) {
      const name = who(game.current);
      game.move(name === "paranoid" ? new Search(game, { widest: 24 }).run({ time: TIME, paranoid: true }).move : chooseMove(game, name, { time: TIME, blocks }).move);
    }
    if (game.winners.length) wins[who(game.winners[0])]++; else draws++;
  }
  return { wins, draws };
}
const show = (id, games, names, { wins, draws }) => `${BOARDS.find(b => b.id === id).name.padEnd(10)} ${names.replaceAll(",", " v ").padEnd(28)} ${Object.entries(wins).map(([name, w]) => `${name} ${w}`).join(", ")}, drawn ${draws}  (${games} games)`;

const MATCHES = [
  ["six", 100, "easy,medium"], ["heart", 100, "easy,medium"], ["heart", 60, "medium,hard"], ["drop", 60, "medium,hard"], ["diamond", 60, "easy,hard"],
  ["ten", 200, "hard,medium,medium"], ["ten", 200, "paranoid,medium,medium"], ["ten", 60, "hard,easy,easy"],
  ["six", 60, "hard,hard,hard"], ["ten", 30, "hard,hard,hard"],
];
const [, , boardId, games, names] = process.argv, AT_ONCE = 50;
if (names) console.log(JSON.stringify(play(boardId, +games, names.split(","))));
else {
  countPositions();
  // Long matches are split up so that they can share the processor's cores
  const parts = MATCHES.flatMap(([id, games, names]) => {
    const total = { wins: {}, draws: 0 }, count = Math.ceil(games / AT_ONCE);
    let left = count;
    return Array.from({ length: count }, (_, i) => ({ args: [id, Math.min(AT_ONCE, games - i * AT_ONCE), names], done(result) {
      for (const [name, w] of Object.entries(result.wins)) total.wins[name] = (total.wins[name] || 0) + w;
      total.draws += result.draws;
      if (!--left) console.log(show(id, games, names, total));
    } }));
  });
  const next = () => {
    const part = parts.shift();
    if (part) execFile(process.execPath, [__filename, ...part.args], (error, out) => { if (error) throw error; part.done(JSON.parse(out)); next(); });
  };
  for (let i = 0; i < Math.max(1, availableParallelism() - 1); i++) next();
}
