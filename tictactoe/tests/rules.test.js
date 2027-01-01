// Run everything with: node --test tictactoe/tests/*.test.js
const test = require("node:test"), assert = require("node:assert/strict");
const { TicTacToe } = require("../tictactoe.js");

const grid = (w, h) => Array.from({ length: h }, () => "#".repeat(w));
const play = (game, moves) => { moves.forEach(m => assert.ok(game.move(m), `move ${m} was refused`)); return game; };

test("three in a row wins, in all four directions", () => {
  for (const moves of [[0, 3, 1, 4, 2], [0, 1, 3, 2, 6], [0, 1, 4, 2, 8], [2, 0, 4, 1, 6]]) {
    const game = play(new TicTacToe({ shape: grid(3, 3), win: 3 }), moves);
    assert.deepEqual(game.winners, [0]);
    assert.equal(game.over, true);
    assert.equal(game.winningLines.length, 1);
  }
});

test("one move can complete two lines, and only wins once", () => {
  const game = play(new TicTacToe({ shape: grid(3, 3), win: 3 }), [0, 3, 1, 4, 8, 7, 5, 6, 2]);
  assert.deepEqual(game.winners, [0]);
  assert.equal(game.winningLines.length, 2);
});

test("taken squares, holes and nonsense are refused without using up the turn", () => {
  const game = new TicTacToe({ shape: ["#.#", "###", "###"], win: 3 });
  assert.equal(game.board.squares.length, 8);
  game.move(0);
  for (const bad of [0, 8, -1, 1.5, NaN, "1", null, undefined]) assert.equal(game.move(bad), false);
  assert.equal(game.current, 1);
});

test("lines never cross a hole", () => {
  const { lines, squares } = new TicTacToe({ shape: ["##.##"], win: 4 }).board;
  assert.equal(squares.length, 4);
  assert.equal(lines.length, 0);
});

test("a board where no line fits is over before it starts", () => {
  assert.equal(new TicTacToe({ shape: grid(3, 3), win: 4 }).over, true);
});

test("players take turns, and the rest play on after somebody wins", () => {
  const game = new TicTacToe({ shape: grid(6, 6), players: 3, win: 4 });
  // X fills the top row, O the second, the third player the bottom
  play(game, [0, 6, 30, 1, 7, 31, 2, 8, 33, 3]);
  assert.deepEqual(game.winners, [0]);
  assert.equal(game.over, false);
  assert.equal(game.current, 1);
  play(game, [9]);
  assert.deepEqual(game.winners, [0, 1]);
  assert.equal(game.over, true);
});

test("a player who has finished is skipped every time round", () => {
  const game = play(new TicTacToe({ shape: grid(6, 6), players: 3, win: 4 }), [0, 6, 30, 1, 7, 31, 2, 8, 33, 3]);
  const turns = [];
  for (const square of [12, 13, 14, 23]) { turns.push(game.current); game.move(square); }
  assert.deepEqual(turns, [1, 2, 1, 2]);
});

test("the game stops as soon as nobody can complete a line", () => {
  // The last square can't help anyone
  const game = play(new TicTacToe({ shape: grid(3, 3), win: 3 }), [0, 1, 2, 4, 3, 5, 7, 6]);
  assert.equal(game.over, true);
  assert.deepEqual(game.winners, []);
  assert.equal(game.cells.filter(c => c === -1).length, 1);
});

test("marks fall to the edge, a hole or another mark", () => {
  const game = new TicTacToe({ shape: ["####", "#.##", "####", "####"], win: 4, gravity: true });
  const { at } = game.board;
  assert.equal(game.landing(at(0, 0)), at(0, 3));
  assert.equal(game.landing(at(1, 0)), at(1, 0), "sits on the hole");
  assert.equal(game.isLegal(at(0, 0)), false, "can't float");
  game.move(at(0, 3));
  assert.equal(game.landing(at(0, 0)), at(0, 2));
});

test("undo goes back past a win", () => {
  const game = play(new TicTacToe({ shape: grid(3, 3), win: 3 }), [0, 3, 1, 4, 2]);
  game.undo();
  assert.equal(game.over, false);
  assert.equal(game.current, 0);
  assert.deepEqual(game.winners, []);
  assert.deepEqual(game.winningLines, []);
  game.undo(99);
  assert.equal(game.history.length, 0);
});

