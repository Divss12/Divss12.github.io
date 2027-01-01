// The slowest, most obvious minimax there is, used to check the fast one: no pruning, no estimates
// and no shortcuts. It plays every game out until someone wins or the board is full.
const test = require("node:test"), assert = require("node:assert/strict");
const { TicTacToe } = require("../tictactoe.js");
const { Search, movesUntilEnd } = require("../ai.js");

// Scores every move for the player whose turn it is: 100 for winning now, 99 for winning one move
// later and so on, negative if an opponent wins first, 0 for a draw.
function plainScores(game) {
  const { board, gravity } = game, cells = [...game.cells], order = game.playersLeft(), me = game.current;
  const scores = new Map(), memo = new Map();
  const legal = s => cells[s] === -1 && (!gravity || board.below[s] === -1 || cells[board.below[s]] !== -1);
  const wins = (s, p) => board.linesThrough[s].some(n => board.lines[n].every(t => cells[t] === p));
  function score(square, turn) {
    const player = order[turn];
    cells[square] = player;
    let result;
    if (wins(square, player)) result = player === me ? 100 : -100;
    else { const later = best((turn + 1) % order.length); result = later - Math.sign(later); }
    cells[square] = -1;
    return result;
  }
  function best(turn) {
    const key = String.fromCharCode(turn + 1, ...cells.map(c => c + 2));
    if (memo.has(key)) return memo.get(key);
    const mine = order[turn] === me;
    let found = null;
    for (let s = 0; s < cells.length; s++) {
      if (!legal(s)) continue;
      const result = score(s, turn);
      if (found === null || (mine ? result > found : result < found)) found = result;
    }
    memo.set(key, found ?? 0);
    return found ?? 0;
  }
  for (const s of game.legalMoves()) scores.set(s, score(s, order.indexOf(me)));
  return scores;
}

const comparable = score => movesUntilEnd(score) ? Math.sign(score) * (101 - movesUntilEnd(score)) : 0;

function randomPosition(options, marks) {
  const game = new TicTacToe(options);
  while (game.history.length < marks && !game.over) {
    const moves = game.legalMoves();
    game.move(moves[Math.random() * moves.length | 0]);
  }
  return game;
}

// Starts from random positions and compares every move's score, and the move chosen
function agrees(name, options, marks, positions = 60) {
  test(`agrees with plain minimax: ${name}`, () => {
    for (let i = 0; i < positions; i++) {
      const game = randomPosition(options, marks + i % 4);
      if (game.over) continue;
      const truth = plainScores(game), best = Math.max(...truth.values());
      // With two players the number of moves until the end must match as well. With more, only who wins.
      const same = game.playersLeft().length === 2 ? (a, b) => a === b : (a, b) => Math.sign(a) === Math.sign(b);
      const rated = new Search(game).run({ every: true, paranoid: true });
      const picked = new Search(game).run({ paranoid: true });
      const where = JSON.stringify(game.cells);
      for (const { square, score } of rated.moves) assert.ok(same(comparable(score), truth.get(square)), `${where} square ${square}: ${comparable(score)}, should be ${truth.get(square)}`);
      assert.ok(same(truth.get(picked.move), best), `${where} picked ${picked.move} (${truth.get(picked.move)}), best is ${best}`);
      assert.ok(picked.settled && rated.settled, where);
    }
  });
}

module.exports = { agrees, plainScores, grid: (w, h) => Array.from({ length: h }, () => "#".repeat(w)) };
