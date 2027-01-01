// The computer player: minimax search with alpha-beta pruning.
//
// Minimax in one sentence: try every move, then every reply, then every reply to that, and
// assume that on each turn everyone picks what is best for them. The computer's turns take the
// highest score ("max") and its opponents' turns take the lowest ("min").
//
// With three or more players there is no single "other side", so it uses "max-n" instead: every
// position gets one score per player, and each player picks the move that is best for them.
// See "Three or more players" below.
//
// What makes it fast enough for big boards:
//   - Alpha-beta: stop looking at a move once it is clearly worse than one already found.
//   - Iterative deepening: search 1 move ahead, then 2, then 3, until time runs out. Each pass
//     tells the next one which moves to try first, which makes alpha-beta skip far more.
//   - Transposition table: the same position can come up through different move orders, so
//     remember its score.
//   - Running totals: each line keeps a count of its marks, and a move only touches the lines
//     through its own square.
//   - Forced moves: if somebody is about to win, only look at the squares that stop them.
(function (root) {
  const WIN = 1000000;              // a win right now. A win in n moves is worth WIN - n.
  const DECIDED = WIN - 1000;       // anything beyond this is a certain win or loss, not a guess
  const TABLE_BITS = 19, TABLE_SIZE = 1 << TABLE_BITS, TABLE_MASK = TABLE_SIZE - 1;
  const ATTACK = 1.75;              // with three or more players, how much more your own lines count than theirs
  const EXACT = 1, AT_LEAST = 2, AT_MOST = 3;

  // What a line is worth when it holds 0, 1, 2... marks of one player and nobody else's
  const lineWorth = win => win === 3 ? [1, 6, 30, 0] : win === 4 ? [1, 4, 18, 70, 0] : [1, 3, 12, 50, 160, 0].concat(new Array(Math.max(0, win - 5)).fill(0));

  const tableKey = new Int32Array(TABLE_SIZE), tableScore = new Int32Array(TABLE_SIZE), tableInfo = new Int32Array(TABLE_SIZE), tableAge = new Int32Array(TABLE_SIZE);
  let age = 0;

  const randomInt = () => (Math.random() * 4294967296) | 0;
  const now = () => (typeof performance !== "undefined" ? performance : Date).now();

  class Search {
    constructor(game, options = {}) {
      const { board } = game;
      const size = board.squares.length, players = game.players, lineCount = board.lines.length, win = board.win;
      Object.assign(this, { size, players, lineCount, win, gravity: game.gravity, board });
      this.pruning = options.pruning !== false;
      this.useTable = options.table !== false;
      this.shortcuts = options.shortcuts !== false;   // spot wins and forced blocks without searching for them
      // Which players can be trusted to block somebody else's win (used with three or more players)
      this.blocks = Array.from({ length: players }, (_, p) => options.blocks?.[p] !== false);
      this.widest = options.widest || Infinity;       // most moves to consider per turn on big boards
      this.worth = Int32Array.from(lineWorth(win));

      this.lines = Int16Array.from(board.lines.flat());
      this.throughStart = new Int32Array(size + 1);
      board.linesThrough.forEach((list, s) => this.throughStart[s + 1] = this.throughStart[s] + list.length);
      this.through = Int16Array.from(board.linesThrough.flat());
      this.below = Int16Array.from(board.below);

      this.cells = new Int8Array(size).fill(-1);
      this.count = new Uint8Array(lineCount * players);     // marks each player has on each line
      this.owners = new Uint8Array(lineCount);              // how many different players are on each line
      this.score = new Int32Array(players);                 // total worth of the lines each player still owns
      this.value = new Int32Array(size);                    // how useful each square is: the lines through it that are still alive
      this.threat = new Uint8Array(size * players);         // lines this player would complete by playing this square
      this.threats = new Int32Array(players);               // how many squares win at once for each player
      this.alive = lineCount;                               // lines somebody could still complete
      this.empty = size;
      for (let n = 0; n < lineCount; n++) this.revalue(n, this.worth[0]);

      this.code1 = Int32Array.from({ length: size * players }, randomInt);   // random numbers that identify a position
      this.code2 = Int32Array.from({ length: size * players }, randomInt);
      this.key1 = 0; this.key2 = 0;
      this.turnCode = Int32Array.from({ length: players }, randomInt);

      // Marks of players who have already finished still block lines. Setting up is done by
      // replaying the marks on the board, in any order.
      this.order = game.playersLeft();
      game.cells.forEach((player, square) => { if (player !== -1) this.place(square, player); });
      for (const p of game.winners) this.retire(p);
      this.turn = this.order.indexOf(game.current);
      this.me = game.current;
      this.killers = new Int16Array(2 * (size + 2)).fill(-1);
      this.history = new Int32Array(size);
      this.stack = new Int16Array((size + 2) * (size + 1));
      this.nodes = 0; this.cutoffs = 0; this.deadline = Infinity; this.stopped = false;
    }

    revalue(line, change) {
      if (!change) return;
      for (let i = line * this.win, end = i + this.win; i < end; i++) this.value[this.lines[i]] += change;
    }

    openSquare(line) {
      let i = line * this.win;
      while (this.cells[this.lines[i]] !== -1) i++;
      return this.lines[i];
    }

    addThreat(player, square) { if (this.threat[player * this.size + square]++ === 0) this.threats[player]++; }
    dropThreat(player, square) { if (--this.threat[player * this.size + square] === 0) this.threats[player]--; }

    // Lines owned by a player who has finished can't be completed by anyone
    retire(player) {
      for (let n = 0; n < this.lineCount; n++) {
        const marks = this.count[n * this.players + player];
        if (this.owners[n] !== 1 || !marks) continue;
        this.owners[n] = 2;
        this.revalue(n, -this.worth[marks]);
        this.score[player] -= this.worth[marks];
        if (marks === this.win - 1) this.dropThreat(player, this.openSquare(n));
        this.alive--;
      }
    }

    place(square, player) {
      const { players, count, owners, worth, win } = this;
      this.cells[square] = player;
      this.empty--;
      this.key1 ^= this.code1[player * this.size + square];
      this.key2 ^= this.code2[player * this.size + square];
      for (let i = this.throughStart[square], end = this.throughStart[square + 1]; i < end; i++) {
        const n = this.through[i], marks = count[n * players + player]++;
        if (owners[n] === 0) {
          owners[n] = 1;
          this.score[player] += worth[1];
          this.revalue(n, worth[1] - worth[0]);
        } else if (owners[n] === 1) {
          if (marks) {
            this.score[player] += worth[marks + 1] - worth[marks];
            this.revalue(n, worth[marks + 1] - worth[marks]);
            if (marks + 1 === win - 1) this.addThreat(player, this.openSquare(n));
            else if (marks + 1 === win) this.dropThreat(player, square);
          } else {
            // Somebody else owned this line and has just been blocked
            owners[n] = 2;
            let other = 0;
            while (other === player || !count[n * players + other]) other++;
            const theirs = count[n * players + other];
            this.score[other] -= worth[theirs];
            this.revalue(n, -worth[theirs]);
            if (theirs === win - 1) this.dropThreat(other, square);
            this.alive--;
          }
        } else if (!marks) owners[n]++;
      }
    }

    // Exactly undoes the last place()
    lift(square, player) {
      const { players, count, owners, worth, win } = this;
      for (let i = this.throughStart[square], end = this.throughStart[square + 1]; i < end; i++) {
        const n = this.through[i], marks = --count[n * players + player];
        if (marks) {
          if (owners[n] !== 1) continue;
          this.score[player] += worth[marks] - worth[marks + 1];
          this.revalue(n, worth[marks] - worth[marks + 1]);
          if (marks === win - 1) this.addThreat(player, square);
          else if (marks + 1 === win - 1) {
            // The square that would have won, which is empty, or is the one being lifted
            let j = n * win;
            while (this.cells[this.lines[j]] !== -1) j++;
            this.dropThreat(player, this.lines[j]);
          }
        } else if (owners[n] === 1) {
          owners[n] = 0;
          this.score[player] -= worth[1];
          this.revalue(n, worth[0] - worth[1]);
        } else if (--owners[n] === 1) {
          let other = 0;
          while (other === player || !count[n * players + other]) other++;
          const theirs = count[n * players + other];
          this.score[other] += worth[theirs];
          this.revalue(n, worth[theirs]);
          if (theirs === win - 1) this.addThreat(other, square);
          this.alive++;
        }
      }
      this.cells[square] = -1;
      this.empty++;
      this.key1 ^= this.code1[player * this.size + square];
      this.key2 ^= this.code2[player * this.size + square];
    }

    playable(square) {
      return this.cells[square] === -1 && (!this.gravity || this.below[square] === -1 || this.cells[this.below[square]] !== -1);
    }

    // A square where this player wins at once, or -1. `skip` finds a second, different one.
    winningSquare(player, skip = -1) {
      if (!this.threats[player]) return -1;
      const base = player * this.size;
      for (let s = 0; s < this.size; s++) if (this.threat[base + s] && s !== skip && this.playable(s)) return s;
      return -1;
    }

    // On a nearly full board a player can be forced to fill a square they would rather leave,
    // even one where a partner was about to win. With this many free squares, nobody is.
    roomToWait() {
      if (!this.gravity) return this.empty > this.order.length;
      let free = 0;
      for (let s = 0; s < this.size; s++) if (this.playable(s) && ++free > this.order.length) return true;
      return false;
    }

    // An estimate for positions where the search has to stop. Positive is good for the computer.
    // Against several opponents, the strongest one counts for most.
    estimate() {
      let most = 0, total = 0;
      for (const p of this.order) if (p !== this.me) { total += this.score[p]; if (this.score[p] > most) most = this.score[p]; }
      const others = this.order.length === 2 ? most : (3 * most + total) >> 2;
      return this.score[this.me] - others;
    }

    // Fills this.stack with the moves worth trying, best guesses first. Returns how many.
    movesFor(ply, first, only) {
      const base = ply * (this.size + 1), { stack, value, history, killers } = this;
      this.skippedMoves = false;
      if (only !== -1) { stack[base] = only; return 1; }
      let n = 0, spare = -1;
      const k1 = killers[2 * ply], k2 = killers[2 * ply + 1];
      for (let s = 0; s < this.size; s++) {
        if (!this.playable(s)) continue;
        // A square with no live line through it can't matter, except as a way to pass
        if (!value[s]) { spare = s; if (!this.gravity) continue; }
        const rank = s === first ? 1e9 : value[s] * 64 + Math.min(history[s], 4000) + (s === k1 ? 3000 : s === k2 ? 2000 : 0);
        let i = base + n++;
        for (; i > base && this.rank[stack[i - 1]] < rank; i--) stack[i] = stack[i - 1];
        stack[i] = s;
        this.rank[s] = rank;
      }
      if (n > this.widest) { n = this.widest; this.skippedMoves = true; }
      if (!this.gravity && spare !== -1 && (this.order.length > 2 || !n)) stack[base + n++] = spare;
      return n;
    }

    // The score of this position for the side to move, looking `depth` more moves ahead.
    // `alpha` is the score that side can already get elsewhere, and `beta` is the most the other
    // side will allow. Once a move reaches beta the rest can be skipped.
    look(depth, alpha, beta, ply, turn) {
      this.nodes++;
      if ((this.nodes & 511) === 0 && now() > this.deadline) this.stopped = true;
      if (this.stopped) return 0;
      if (!this.alive || !this.empty) return 0;      // nobody can complete a line: a draw

      const player = this.order[turn], mine = player === this.me, sign = mine ? 1 : -1;
      if (depth <= 0 && !this.shortcuts) { this.complete = false; return sign * this.estimate(); }
      if (this.winningSquare(player) !== -1) return WIN - ply - 1;

      const next = turn + 1 === this.order.length ? 0 : turn + 1;
      let block = -1;
      if (this.shortcuts) {
        // If the other side is about to win, only blocking is worth a look, and nobody can block two squares
        if (mine) {
          for (let away = 1, t = next; away < this.order.length; away++, t = t + 1 === this.order.length ? 0 : t + 1) {
            if (away > 1 && !this.roomToWait()) break;
            const square = this.winningSquare(this.order[t], block);
            if (square === -1) continue;
            if (block !== -1 || this.winningSquare(this.order[t], square) !== -1) return -(WIN - ply - 1 - away);
            block = square;
          }
        } else if (this.order[next] === this.me) {
          block = this.winningSquare(this.me);
          if (block !== -1 && this.winningSquare(this.me, block) !== -1) return -(WIN - ply - 2);
        }
        if (block !== -1) depth = Math.max(depth, 1);   // forced moves are cheap, so follow them
        if (depth <= 0) { this.complete = false; return sign * this.estimate(); }
      }

      // Has this position been scored before?
      const key = this.key1 ^ this.turnCode[turn], slot = key & TABLE_MASK, check = this.key2;
      let first = -1;
      if (this.useTable && tableAge[slot] === age && tableKey[slot] === check) {
        const info = tableInfo[slot], kind = info & 3, depthThen = (info >> 2) & 255;
        first = (info >> 11) - 1;
        let score = tableScore[slot];
        const settled = Math.abs(score) > DECIDED;
        if (score > DECIDED) score -= ply; else if (score < -DECIDED) score += ply;
        if (depthThen >= depth || settled) {
          if (kind === EXACT || (kind === AT_LEAST && score >= beta) || (kind === AT_MOST && score <= alpha)) {
            if (!(info & 1024)) this.complete = false;
            return score;
          }
        }
      }

      const moves = this.movesFor(ply, first, block), base = ply * (this.size + 1);
      const sameSide = this.order[next] !== this.me && !mine;    // two opponents in a row are one side
      const alphaBefore = alpha, completeBefore = this.complete;
      const skipped = this.skippedMoves;
      this.complete = !skipped;
      let best = -Infinity, bestMove = -1;
      for (let i = 0; i < moves; i++) {
        const square = this.stack[base + i];
        this.place(square, player);
        let score;
        if (sameSide) score = this.look(depth - 1, alpha, beta, ply + 1, next);
        else if (i === 0 || !this.pruning) score = -this.look(depth - 1, -beta, -alpha, ply + 1, next);
        else {
          // Later moves are probably worse, so ask the cheaper question "is it better than the best?" first
          score = -this.look(depth - 1, -alpha - 1, -alpha, ply + 1, next);
          if (score > alpha && score < beta) score = -this.look(depth - 1, -beta, -alpha, ply + 1, next);
        }
        this.lift(square, player);
        if (this.stopped) return 0;
        if (score > best) { best = score; bestMove = square; }
        if (!this.pruning) continue;
        if (score > alpha) alpha = score;
        if (alpha >= beta) {
          this.cutoffs++;
          if (this.killers[2 * ply] !== square) { this.killers[2 * ply + 1] = this.killers[2 * ply]; this.killers[2 * ply] = square; }
          this.history[square] += depth * depth;
          break;
        }
      }

      if (this.useTable) {
        tableAge[slot] = age; tableKey[slot] = check;
        tableScore[slot] = best > DECIDED ? best + ply : best < -DECIDED ? best - ply : best;
        tableInfo[slot] = (bestMove + 1) << 11 | Math.min(255, Math.max(0, depth)) << 2 | (best <= alphaBefore ? AT_MOST : best >= beta ? AT_LEAST : EXACT) | (this.complete || (Math.abs(best) > DECIDED && !skipped) ? 1024 : 0);
      }
      this.complete = completeBefore && (this.complete || (Math.abs(best) > DECIDED && !skipped));
      return best;
    }

    // Scores the moves available right now. With `every`, each one gets its true score;
    // otherwise moves that are provably not the best are left with a "no better than" score.
    lookFromHere(depth, moves, every) {
      const player = this.me, next = this.turn + 1 === this.order.length ? 0 : this.turn + 1;
      let alpha = -Infinity;
      for (const move of moves) {
        let score;
        if (this.threat[player * this.size + move.square]) score = WIN - 1;
        else {
          this.place(move.square, player);
          if (every || alpha === -Infinity) score = -this.look(depth - 1, -Infinity, Infinity, 1, next);
          else {
            score = -this.look(depth - 1, -alpha - 1, -alpha, 1, next);
            if (score > alpha) score = -this.look(depth - 1, -Infinity, -alpha, 1, next);
          }
          this.lift(move.square, player);
        }
        if (this.stopped) return false;
        move.next = score;
        if (score > alpha) alpha = score;
        if (!every && this.pruning && alpha === WIN - 1) { moves.forEach(m => { if (m.next === undefined) m.next = -Infinity; }); break; }
      }
      moves.forEach(move => { move.score = move.next; move.next = undefined; });
      moves.sort((a, b) => b.score - a.score);
      return true;
    }

    // ---------- Three or more players ----------
    // Alpha-beta needs two sides, so it can't skip moves here. What keeps this fast instead is
    // that most good moves are forced: nobody who is paying attention lets somebody else win.
    // That also means three in a row with two open ends isn't a certain win any more, because
    // two different players can each block one end.
    //
    // A player who always does the blocking loses, because they spend their turns protecting
    // everyone while the others build. So this leaves a block to the next player when it can,
    // unless that player is one that doesn't block (see `blocks`).
    //
    // The other way to do it is to assume everyone is against you ("paranoid"), which makes two
    // sides again. run({ paranoid: true }) does that. measure.js shows it is much weaker here.

    // Looks round the table from `turn`, counting the squares that have to be blocked before each
    // player's turn against the number of players who can do it. Sets this.winner if somebody can't be stopped, and fills this.must with the
    // squares to choose from if this player has to block.
    threatsAround(turn, howFar) {
      const { order, must } = this;
      this.winner = -1; this.mustBlock = false;
      let found = 0, blockers = 0;     // blockers: how many turns so far could go on blocking
      for (let away = 0; away < howFar; away++) {
        const player = order[(turn + away) % order.length], base = player * this.size;
        if (this.threats[player]) {
          for (let s = 0; s < this.size && found <= blockers; s++) {
            if (!this.threat[base + s] || !this.playable(s)) continue;
            let known = false;
            for (let i = 0; i < found; i++) if (must[i] === s) known = true;
            if (!known) must[found++] = s;
          }
          if (found > blockers) { this.winner = player; this.winnerAway = away; return found; }
          if (found && found === blockers && this.canBlock(order[turn])) this.mustBlock = true;
        }
        if (this.canBlock(player)) blockers++;
      }
      return found;
    }

    canBlock(player) { return player === this.me || this.blocks[player]; }

    estimateEach(row) {
      this.complete = false;
      for (const p of this.order) {
        let most = 0, total = 0;
        for (const q of this.order) if (q !== p) { total += this.score[q]; if (this.score[q] > most) most = this.score[q]; }
        this.scores[row + p] = ATTACK * this.score[p] - (3 * most + total) / 4;
      }
    }

    // Leaves one score per player in this.scores, in the row for this ply
    lookEach(depth, ply, turn) {
      this.nodes++;
      const { players, scores, order } = this, row = ply * players;
      if ((this.nodes & 255) === 0 && now() > this.deadline) this.stopped = true;
      if (this.stopped || !this.alive || !this.empty) { scores.fill(0, row, row + players); return; }
      if (depth <= 0 && !this.shortcuts) { this.estimateEach(row); return; }
      const count = this.threatsAround(turn, this.shortcuts ? order.length : 1);
      if (this.winner !== -1) {
        const worth = WIN - ply - 1 - this.winnerAway;
        for (let p = 0; p < players; p++) scores[row + p] = p === this.winner ? worth : -worth;
        return;
      }
      const base = ply * (this.size + 1);
      let moves;
      if (this.mustBlock) {
        depth = Math.max(depth, 1);
        for (moves = 0; moves < count; moves++) this.stack[base + moves] = this.must[moves];
      } else if (depth <= 0) {
        this.estimateEach(row);
        return;
      } else {
        moves = this.movesFor(ply, -1, -1);
        if (this.skippedMoves) this.complete = false;
      }
      const player = order[turn], next = (turn + 1) % order.length, below = row + players;
      let best = -Infinity;
      for (let i = 0; i < moves; i++) {
        const square = this.stack[base + i];
        this.place(square, player);
        this.lookEach(depth - 1, ply + 1, next);
        this.lift(square, player);
        if (this.stopped) return;
        if (scores[below + player] <= best) continue;
        best = scores[below + player];
        for (let p = 0; p < players; p++) scores[row + p] = scores[below + p];
        if (best > DECIDED) break;
      }
    }

    lookFromHereEach(depth, moves) {
      const player = this.me, next = (this.turn + 1) % this.order.length;
      for (const move of moves) {
        if (this.threat[player * this.size + move.square]) { move.next = WIN - 1; continue; }
        this.place(move.square, player);
        this.lookEach(depth - 1, 1, next);
        this.lift(move.square, player);
        if (this.stopped) return false;
        move.next = this.scores[this.players + player];
      }
      moves.forEach(move => { move.score = move.next; move.next = undefined; });
      moves.sort((a, b) => b.score - a.score);
      return true;
    }

    // Looks further and further ahead until the time or depth limit
    run({ time = Infinity, depth: limit = Infinity, every = false, exactly = false, paranoid = this.order.length === 2 } = {}) {
      age++;
      const started = now();
      this.deadline = Infinity;     // always finish the first pass
      this.rank = new Float64Array(this.size);
      this.scores = new Float64Array((this.size + 2) * this.players);
      this.must = new Int16Array(this.order.length + 1);
      const moves = [];
      for (let s = 0; s < this.size; s++) if (this.playable(s)) moves.push({ square: s, score: 0, next: undefined });
      // Equal-looking moves start in a random order so games don't all go the same way
      moves.sort(() => Math.random() - .5).sort((a, b) => this.value[b.square] - this.value[a.square]);

      const result = { move: moves[0]?.square ?? -1, score: 0, depth: 0, settled: false, moves };
      for (let depth = exactly ? limit : 1; depth <= Math.min(limit, this.empty); depth++) {
        this.complete = true;       // turns false if anything had to be estimated or left out
        if (!(paranoid ? this.lookFromHere(depth, moves, every) : this.lookFromHereEach(depth, moves))) break;
        this.deadline = started + time;
        const top = moves[0];
        Object.assign(result, { move: top.square, score: top.score, depth });
        result.moves = moves.map(({ square, score }) => ({ square, score }));
        result.settled = this.complete || Math.abs(top.score) > DECIDED;
        if (result.settled && !(every && !this.complete)) break;
        if (now() > this.deadline) break;
      }
      result.nodes = this.nodes; result.cutoffs = this.cutoffs; result.time = now() - started;
      return result;
    }
  }

  // How many moves away a certain win or loss is, or 0 if the score is only an estimate
  const movesUntilEnd = score => Math.abs(score) > DECIDED ? WIN - Math.abs(score) : 0;

  const LEVELS = {
    easy: { name: "Easy", depth: 1, slip: 14 },
    medium: { name: "Medium", depth: 3, slip: 3 },
    hard: { name: "Hard", time: 1000 },
  };

  // How many moves to consider per turn on big boards
  const widthFor = game => game.playersLeft().length > 2 ? 12 : 24;

  // Picks a move for whoever's turn it is. options.blocks lists, for each player, whether they can
  // be expected to block (the easy level often doesn't).
  function chooseMove(game, level = "hard", options = {}) {
    const { depth, slip, time } = LEVELS[level];
    if (depth) {
      // Looks exactly this many moves ahead, then wobbles a little so that it can be beaten
      const search = new Search(game, { shortcuts: false, widest: game.playersLeft().length > 2 ? 16 : Infinity });
      const result = search.run({ depth, exactly: true, every: true });
      const wobble = result.moves.map(m => ({ ...m, felt: m.score + (Math.abs(m.score) > DECIDED ? 0 : (Math.random() * 2 - 1) * slip) }));
      const pick = wobble.reduce((a, b) => b.felt > a.felt ? b : a);
      return Object.assign(result, { move: pick.square, score: pick.score });
    }
    return new Search(game, { widest: widthFor(game), blocks: options.blocks }).run({ time: options.time || time });
  }

  // A true score for every move, for hints and for showing the computer's working
  function rateMoves(game, { time = 500, blocks } = {}) {
    return new Search(game, { widest: widthFor(game), blocks }).run({ time, every: true });
  }

  const api = { Search, chooseMove, rateMoves, movesUntilEnd, LEVELS, WIN, DECIDED };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== "undefined" ? self : globalThis);
