// The rules of the game, with nothing about screens or computer players.
//
//   const game = new TicTacToe({ shape: ["###", "###", "###"], players: 2, win: 3 });
//   game.move(4);            // squares are numbered left to right, top to bottom
//   game.winners             // players in the order they finished
//
// A shape is a list of rows. "#" is a square you can play on, anything else is a hole.
// When somebody completes a line they have placed, and the rest keep playing for the next
// place. The game ends when one player is left or nobody left can complete a line.
(function (root) {
  const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];   // across, down, and both diagonals
  const MIN_PLAYERS = 2, MAX_PLAYERS = 5, MAX_SIDE = 12;

  // Everything about a board that does not change while you play on it
  function buildBoard(shape, win) {
    const width = Math.max(0, ...shape.map(row => row.length)), height = shape.length;
    const index = new Map(), squares = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (shape[y][x] !== "#") continue;
      index.set(y * width + x, squares.length);
      squares.push({ x, y });
    }
    const at = (x, y) => x < 0 || x >= width ? undefined : index.get(y * width + x);

    // Every run of `win` squares in a straight line, with no holes in it
    const lines = [];
    for (const { x, y } of squares) for (const [dy, dx] of DIRECTIONS) {
      const line = [];
      for (let i = 0; i < win; i++) {
        const square = at(x + dx * i, y + dy * i);
        if (square === undefined) break;
        line.push(square);
      }
      if (line.length === win) lines.push(line);
    }
    const linesThrough = squares.map(() => []);
    lines.forEach((line, n) => line.forEach(square => linesThrough[square].push(n)));

    // The square underneath, for games where marks fall. -1 means the edge of the board or a hole.
    const below = squares.map(({ x, y }) => at(x, y + 1) ?? -1);
    return { shape, width, height, win, squares, lines, linesThrough, below, at };
  }

  class TicTacToe {
    constructor({ shape, players = 2, win = 4, gravity = false }) {
      if (!Array.isArray(shape) || !shape.length || shape.length > MAX_SIDE || shape.some(row => typeof row !== "string" || row.length > MAX_SIDE)) throw new Error("Boards can be up to 12 by 12");
      if (!Number.isInteger(players) || players < MIN_PLAYERS || players > MAX_PLAYERS) throw new Error("Between 2 and 5 players");
      if (!Number.isInteger(win) || win < 3) throw new Error("At least 3 in a row");
      this.board = buildBoard(shape, win);
      this.players = players;
      this.win = win;
      this.gravity = gravity;
      this.reset();
    }

    reset() {
      this.cells = new Array(this.board.squares.length).fill(-1);   // -1 is empty, otherwise a player number
      this.history = [];       // squares in the order they were played
      this.winners = [];       // players in the order they finished
      this.winningLines = [];  // { player, squares } for each completed line
      this.current = 0;
      this.over = !this.someoneCanWin();
    }

    // Can this exact square be played right now?
    isLegal(square) {
      if (this.over || !Number.isInteger(square) || this.cells[square] !== -1) return false;
      if (!this.gravity) return true;
      const below = this.board.below[square];
      return below === -1 || this.cells[below] !== -1;
    }

    legalMoves() {
      return this.cells.map((_, square) => square).filter(square => this.isLegal(square));
    }

    // Where a mark ends up if you let go of it over this square. -1 if it has nowhere to go.
    landing(square) {
      if (this.over || this.cells[square] !== -1) return -1;
      if (this.gravity) while (this.board.below[square] !== -1 && this.cells[this.board.below[square]] === -1) square = this.board.below[square];
      return square;
    }

    // Plays for whoever's turn it is. Returns false, and changes nothing, if the move is not allowed.
    move(square) {
      if (!this.isLegal(square)) return false;
      const player = this.current;
      this.cells[square] = player;
      this.history.push(square);

      const made = this.board.linesThrough[square].map(n => this.board.lines[n]).filter(line => line.every(s => this.cells[s] === player));
      if (made.length) {
        this.winners.push(player);
        made.forEach(squares => this.winningLines.push({ player, squares }));
      }
      this.over = this.playersLeft().length < 2 || !this.someoneCanWin();
      if (!this.over) do this.current = (this.current + 1) % this.players; while (this.winners.includes(this.current));
      return true;
    }

    // Takes back the last `count` moves by replaying the ones before them
    undo(count = 1) {
      const keep = this.history.slice(0, Math.max(0, this.history.length - count));
      this.reset();
      keep.forEach(square => this.move(square));
    }

    playersLeft() {
      return Array.from({ length: this.players }, (_, p) => p).filter(p => !this.winners.includes(p));
    }

    // Is there still a line that holds no marks, or only the marks of one player who is still in?
    someoneCanWin() {
      return this.board.lines.some(line => {
        let owner = -1;
        for (const square of line) {
          const mark = this.cells[square];
          if (mark === -1 || mark === owner) continue;
          if (owner !== -1 || this.winners.includes(mark)) return false;
          owner = mark;
        }
        return line.some(square => this.cells[square] === -1);
      });
    }
  }

  const api = { TicTacToe, buildBoard, MIN_PLAYERS, MAX_PLAYERS, MAX_SIDE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== "undefined" ? self : globalThis);
