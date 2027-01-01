// The boards to choose from, and the short codes that put a hand-drawn one in a link.
// To add a board, draw it here: "#" is a square, "." is a hole. At most 12 by 12.
(function (root) {
  const grid = (width, height) => Array.from({ length: height }, () => "#".repeat(width));

  const BOARDS = [
    { id: "classic", name: "Classic", win: 3, shape: grid(3, 3) },
    { id: "six", name: "6 by 6", win: 4, shape: grid(6, 6) },
    { id: "ten", name: "10 by 10", win: 4, shape: grid(10, 10) },
    { id: "drop", name: "Drop", win: 4, gravity: true, shape: grid(7, 6) },
    { id: "plus", name: "Plus", win: 4, shape: [
      "..###..",
      "..###..",
      "#######",
      "#######",
      "#######",
      "..###..",
      "..###.."] },
    { id: "diamond", name: "Diamond", win: 4, shape: [
      "...#...",
      "..###..",
      ".#####.",
      "#######",
      ".#####.",
      "..###..",
      "...#..."] },
    { id: "ring", name: "Ring", win: 4, shape: [
      ".#####.",
      "#######",
      "##...##",
      "##...##",
      "##...##",
      "#######",
      ".#####."] },
    { id: "hourglass", name: "Hourglass", win: 4, shape: [
      "#######",
      ".#####.",
      "..###..",
      "..###..",
      ".#####.",
      "#######"] },
    { id: "pyramid", name: "Pyramid", win: 4, shape: [
      "....#....",
      "...###...",
      "..#####..",
      ".#######.",
      "#########"] },
    { id: "heart", name: "Heart", win: 4, shape: [
      ".###.###.",
      "#########",
      "#########",
      ".#######.",
      "..#####..",
      "...###...",
      "....#...."] },
    { id: "window", name: "Window", win: 4, shape: [
      "#######",
      "#..#..#",
      "#..#..#",
      "#######",
      "#..#..#",
      "#..#..#",
      "#######"] },
  ];

  const api = { BOARDS, grid };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== "undefined" ? self : globalThis);
