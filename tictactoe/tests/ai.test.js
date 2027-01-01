// Run everything with: node --test tictactoe/tests/*.test.js
const test = require("node:test"), assert = require("node:assert/strict");
const { TicTacToe } = require("../tictactoe.js");
const { Search, chooseMove, rateMoves, movesUntilEnd, WIN, DECIDED } = require("../ai.js");

const grid = (w, h) => Array.from({ length: h }, () => "#".repeat(w));
const play = (game, moves) => { moves.forEach(m => assert.ok(game.move(m), `move ${m} was refused`)); return game; };

test("the running totals match a count from scratch after thousands of moves", () => {
  for (const options of [{ shape: grid(6, 6), players: 2 }, { shape: [".####.", "######", "##..##", "######", ".####."], players: 4 }, { shape: grid(5, 5), players: 3, win: 3 }]) {
    const game = new TicTacToe(options), search = new Search(game), placed = [];
    const snapshot = s => JSON.stringify([s.cells, s.count, s.owners, s.score, s.value, s.threat, s.threats, s.alive, s.empty].map(x => typeof x === "number" ? x : Array.from(x)));
    for (let i = 0; i < 3000; i++) {
      const empty = Array.from(search.cells.keys()).filter(s => search.cells[s] === -1);
      if (placed.length && (!empty.length || Math.random() < .45)) search.lift(...placed.pop());
      else { const move = [empty[Math.random() * empty.length | 0], Math.random() * options.players | 0]; search.place(...move); placed.push(move); }
      if (i % 50) continue;
      const fresh = new Search(game);
      placed.forEach(move => fresh.place(...move));
      assert.equal(snapshot(search), snapshot(fresh));
    }
    while (placed.length) search.lift(...placed.pop());
    assert.equal(snapshot(search), snapshot(new Search(game)));
    assert.equal(search.key1, 0);
  }
});

test("perfect play on 3 by 3 is a draw, and the hard level never loses", () => {
  assert.equal(new Search(new TicTacToe({ shape: grid(3, 3), win: 3 })).run().score, 0);
  for (let i = 0; i < 60; i++) {
    const game = new TicTacToe({ shape: grid(3, 3), win: 3 });
    while (!game.over) {
      const moves = game.legalMoves();
      game.move(game.current === i % 2 ? chooseMove(game, "hard", { time: 50 }).move : moves[Math.random() * moves.length | 0]);
    }
    assert.ok(!game.winners.length || game.winners[0] === i % 2);
  }
});

test("every level takes a win and medium and hard block one", () => {
  for (const level of ["easy", "medium", "hard"]) {
    const game = play(new TicTacToe({ shape: grid(6, 6) }), [14, 0, 15, 1, 16, 2]);
    for (let i = 0; i < 20; i++) assert.ok([13, 17].includes(chooseMove(game, level, { time: 50 }).move), level);
  }
  for (const level of ["medium", "hard"]) {
    const game = play(new TicTacToe({ shape: grid(6, 6) }), [6, 21, 7, 35, 8]);
    for (let i = 0; i < 20; i++) assert.equal(chooseMove(game, level, { time: 50 }).move, 9, level);
  }
});

test("with three players, it blocks when it is the last one who can", () => {
  // Player 0 has 0, 1, 2 and only 3 can complete it
  const game = play(new TicTacToe({ shape: grid(6, 6), players: 3 }), [0, 30, 35, 1, 20, 23, 2, 33]);
  assert.equal(game.current, 2);
  for (let i = 0; i < 5; i++) assert.equal(chooseMove(game, "hard", { time: 60 }).move, 3);
});

test("with three players, it blocks early if the next player can't be relied on", () => {
  const game = play(new TicTacToe({ shape: grid(6, 6), players: 3 }), [0, 30, 35, 1, 20, 23, 2]);
  for (let i = 0; i < 5; i++) assert.equal(chooseMove(game, "hard", { time: 60, blocks: [true, true, false] }).move, 3);
});

test("with three players, two open ends are only a win if nobody helps to block", () => {
  // Player 0 has 13, 14, 15 in the middle of a row, with 12 and 16 free. Player 1 to move.
  const moves = [14, 30, 35, 15, 0, 23, 13];
  const game = play(new TicTacToe({ shape: grid(6, 6), players: 3 }), moves);
  assert.ok(chooseMove(game, "hard", { time: 60 }).score > -DECIDED);
  assert.ok(chooseMove(game, "hard", { time: 60, blocks: [true, true, false] }).score < -DECIDED);
});

test("still plays after one player has finished", () => {
  const game = play(new TicTacToe({ shape: grid(6, 6), players: 3, win: 4 }), [0, 6, 30, 1, 7, 31, 2, 8, 33, 3]);
  assert.equal(chooseMove(game, "hard", { time: 100 }).move, 9);
  while (!game.over) assert.ok(game.move(chooseMove(game, "medium").move));
});

test("keeps to its time limit on the biggest board with five players", () => {
  const game = new TicTacToe({ shape: grid(12, 12), players: 5 });
  for (let i = 0; i < 12; i++) {
    const started = performance.now();
    assert.ok(game.move(chooseMove(game, "hard", { time: 150 }).move));
    assert.ok(performance.now() - started < 400, `${performance.now() - started} ms`);
  }
});

test("ratings cover every legal move", () => {
  const game = play(new TicTacToe({ shape: grid(7, 6), gravity: true }), [38, 31]);
  const { moves } = rateMoves(game, { time: 100 });
  assert.deepEqual(moves.map(m => m.square).sort((a, b) => a - b), game.legalMoves());
});
