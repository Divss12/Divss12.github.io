// Runs the computer player in the background so the page never freezes while it thinks
importScripts("tictactoe.js?v=1", "ai.js?v=1");

onmessage = ({ data: { id, job, game: { shape, win, gravity, players, history }, level, options } }) => {
  const game = new TicTacToe({ shape, win, gravity, players });
  history.forEach(square => game.move(square));
  postMessage({ id, result: job === "rate" ? rateMoves(game, options) : chooseMove(game, level, options) });
};
