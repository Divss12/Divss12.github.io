// Works out who wins on a board with two perfect players, for boards where marks don't fall.
//
//   node tictactoe/tests/prove.js              every board except Ring, about half a minute
//   node tictactoe/tests/prove.js ring 600     one board, for up to 600 seconds
//
// It asks one yes or no question: can the first player force a line? If not, the game is a draw.
// The second player can never do better than that: if they had a winning plan, the first player
// could make any move, then follow the same plan a turn ahead, and an extra mark never hurts.
//
// Most positions are settled without searching them, using the Erdos-Selfridge rule. Give each
// line the first player could still complete 2 points to the power of the marks they have on it.
// With lines of 4, if the total is under 8 the second player can always stop them just by blocking.
//
// That is quick at proving draws but slow at finding wins on open boards, so when it runs out of
// time the game's own AI has a go. The first player only gets to try their most promising moves,
// while the second player gets to try everything. If the first player wins even so, it's a proof.
const { execFile } = require("node:child_process"), { availableParallelism } = require("node:os");
const { TicTacToe, buildBoard } = require("../tictactoe.js"), { Search, movesUntilEnd } = require("../ai.js"), { BOARDS, grid } = require("../boards.js");

function prove(board, seconds) {
  const { lines, linesThrough, squares } = buildBoard(board.shape, board.win), win = board.win;
  const size = squares.length, SAFE = 1 << (win - 1), stopAt = Date.now() + seconds * 1000;
  const taken = new Uint8Array(size), mine = new Uint8Array(lines.length), theirs = new Uint8Array(lines.length);
  const BITS = 22, known = new Uint8Array(1 << BITS), check = new Int32Array(1 << BITS);
  const codes = Array.from({ length: 4 }, () => Int32Array.from({ length: size }, () => Math.random() * 4294967296 | 0));
  let key = 0, key2 = 0, danger = lines.length, positions = 0;

  const play = (s, first, step) => {
    taken[s] = step > 0 ? 1 : 0;
    key ^= codes[first ? 0 : 1][s]; key2 ^= codes[first ? 2 : 3][s];
    for (const n of linesThrough[s]) {
      if (!theirs[n]) danger -= 1 << mine[n];
      if (first) mine[n] += step; else theirs[n] += step;
      if (!theirs[n]) danger += 1 << mine[n];
    }
  };
  // Squares that complete a line for one side right now
  const finishing = (own, other) => {
    const found = new Set();
    for (let n = 0; n < lines.length; n++) if (own[n] === win - 1 && !other[n]) found.add(lines[n].find(s => !taken[s]));
    return [...found];
  };
  const byInterest = () => {
    const moves = [];
    for (let s = 0; s < size; s++) {
      if (taken[s]) continue;
      let interest = 0;
      for (const n of linesThrough[s]) interest += (theirs[n] ? 0 : 2 << mine[n]) + (mine[n] ? 0 : 1 << theirs[n]);
      if (interest) moves.push({ s, interest });
    }
    return moves.sort((a, b) => b.interest - a.interest).map(m => m.s);
  };

  function firstWins() {          // first player to move
    if ((++positions & 4095) === 0 && Date.now() > stopAt) throw new RangeError("out of time");
    if (danger < SAFE) return false;
    if (finishing(mine, theirs).length) return true;
    const stop = finishing(theirs, mine);
    if (stop.length > 1) return false;
    const slot = key & known.length - 1;
    if (known[slot] && check[slot] === key2) return known[slot] === 1;
    const won = (stop.length ? stop : byInterest()).some(s => { play(s, true, 1); const held = secondHolds(); play(s, true, -1); return !held; });
    known[slot] = won ? 1 : 2; check[slot] = key2;
    return won;
  }
  function secondHolds() {        // second player to move
    if (danger < SAFE || finishing(theirs, mine).length) return true;
    const stop = finishing(mine, theirs);
    if (stop.length > 1) return false;
    return (stop.length ? stop : byInterest()).some(s => { play(s, false, 1); const won = firstWins(); play(s, false, -1); return !won; });
  }
  try { return { result: firstWins() ? "the first player can always win" : "a draw with best play", positions }; }
  catch (error) { if (error.message !== "out of time") throw error; return { result: `not settled in ${seconds} seconds`, positions }; }
}

// Published results to check against: a draw on 5 by 5, a win for the first player on 6 by 5
const KNOWN = [{ id: "5 by 5", win: 4, shape: grid(5, 5) }, { id: "6 by 5", win: 4, shape: grid(6, 5) }];

// The AI playing second. Odd turns of the search belong to the first player.
class Defender extends Search {
  movesFor(ply, first, only) { const count = super.movesFor(ply, first, only); return ply % 2 ? Math.min(count, 8) : count; }
}

function settle(board, seconds) {
  const { result, positions } = prove(board, seconds / 3);
  if (!result.startsWith("not")) return `${result} (${positions.toLocaleString("en")} positions)`;
  const openings = new Search(new TicTacToe({ ...board, players: 2 })).run({ depth: 2 }).moves.slice(0, 4);
  for (const { square } of openings) {
    const game = new TicTacToe({ ...board, players: 2 });
    game.move(square);
    const { score, nodes } = new Defender(game).run({ time: seconds * 167 });
    if (score < 0 && movesUntilEnd(score)) return `the first player can always win, by their move ${movesUntilEnd(score) / 2 + 1} (${nodes.toLocaleString("en")} positions)`;
  }
  return `not settled in ${seconds} seconds`;
}

if (require.main === module) {
  const [, , id, seconds = 30] = process.argv;
  const all = [...KNOWN, ...BOARDS.filter(b => !b.gravity)];
  if (id) console.log(`${id.padEnd(10)} ${settle(all.find(b => b.id === id), +seconds)}`);
  else {
    const waiting = all.filter(b => b.id !== "ring");     // ring hasn't been settled, so leave it out
    const next = () => { const b = waiting.shift(); if (b) execFile(process.execPath, [__filename, b.id, seconds], (error, out) => { process.stdout.write(out); next(); }); };
    for (let i = 0; i < Math.max(1, availableParallelism() - 1); i++) next();
  }
}
module.exports = { prove };
