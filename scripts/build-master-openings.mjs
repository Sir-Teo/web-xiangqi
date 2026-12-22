// Builds src/data/masterOpenings.bin.gz: how master games went on from each opening position.
//
//   node scripts/build-master-openings.mjs moonrivermasters.ocgdb.db3
//
// The input is MoonRiver Masters (https://github.com/jacobleft/MoonRiver, "The data is free to
// use"), unpacked. The output holds counts only: no names, events or whole games. The format is
// read by src/utils/masterOpenings.ts, whose helpers this script shares, so run it with Node 22
// (`node:sqlite`, type stripping).
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { canonicalKey, mirrorBoard, mirrorSquare, openingBoard, playOnBoard } from '../src/utils/masterOpeningsFormat.ts';

/** Openings only: later positions rarely recur. */
const MAX_PLIES = 50;
/** A position must have been reached this often to be kept, and a move played this often to be listed. */
const MIN_POSITION_GAMES = 8;
const MIN_MOVE_GAMES = 2;

const db = new DatabaseSync(process.argv[2], { readOnly: true });
const positions = new Map(); // key -> { games, moves: Map(move -> [games, red, draw]) }
const seen = new Set();
let games = 0, broken = 0, first = '9999', last = '0';
for (const { Date: date, Result: result, FEN: fen, Moves2: moves } of db.prepare('SELECT Date, Result, FEN, Moves2 FROM Games WHERE Moves2 IS NOT NULL').iterate()) {
  if (fen || moves.length < 2) continue;
  const id = Buffer.from(moves).toString('latin1');
  if (seen.has(id)) continue; // The same game entered twice.
  seen.add(id);
  const red = result === '1-0' ? 1 : 0, draw = result === '1/2-1/2' ? 1 : 0, decided = red || draw || result === '0-1';
  if (!decided) continue;
  games++;
  const year = String(date || '').slice(0, 4);
  if (/^(19|20)\d\d$/.test(year)) { if (year < first) first = year; if (year > last) last = year; }
  let board = openingBoard();
  // The board is kept as its entry has it, so it may be the mirror image of the game's.
  let flipped = false;
  const visited = new Set();
  for (let ply = 0; ply * 2 + 1 < moves.length && ply < MAX_PLIES; ply++) {
    // Two bytes a move, little-endian: 7 bits from, 7 bits to, squares from the top left.
    const word = moves[ply * 2] | (moves[ply * 2 + 1] << 8);
    const square = value => (9 - Math.floor(value / 9)) * 9 + value % 9;
    let from = square(word & 127), to = square((word >> 7) & 127);
    if (flipped) { from = mirrorSquare(from); to = mirrorSquare(to); }
    const { key, mirrored, symmetric } = canonicalKey(board, ply & 1);
    if (mirrored || (symmetric && (from % 9 < 4 || (from % 9 === 4 && to % 9 < 4)))) { board = mirrorBoard(board); from = mirrorSquare(from); to = mirrorSquare(to); flipped = !flipped; }
    const piece = board[from];
    if (!piece || (piece > 7) !== Boolean(ply & 1)) { broken++; break; }
    // A repetition counts once for its game.
    const repeated = visited.has(key);
    visited.add(key);
    let entry = positions.get(key);
    if (!repeated) {
      if (!entry) positions.set(key, entry = { games: 0, moves: new Map() });
      entry.games++;
      const move = from * 90 + to;
      let row = entry.moves.get(move);
      if (!row) entry.moves.set(move, row = [0, 0, 0]);
      row[0]++; row[1] += red; row[2] += draw;
    }
    board = playOnBoard(board, from, to);
  }
}

const out = [];
const varint = value => { while (value > 127) { out.push((value & 127) | 128); value >>= 7; } out.push(value); };
out.push(...Buffer.from('XQMO1'));
varint(games); varint(Number(first)); varint(Number(last));
const written = new Set();
let count = 0;
// Depth first from the start; a position reached a second time is not written again, and the
// reader, which walks the same way, knows it has it.
(function write(board, side) {
  const { key, mirrored } = canonicalKey(board, side);
  if (written.has(key)) return;
  written.add(key);
  if (mirrored) board = mirrorBoard(board);
  count++;
  const entry = positions.get(key);
  const moves = [...entry.moves].filter(([, [played]]) => played >= MIN_MOVE_GAMES).sort((a, b) => b[1][0] - a[1][0] || a[0] - b[0]);
  varint(entry.games); varint(moves.length);
  const next = [];
  for (const [move, [played, red, draw]] of moves) {
    const from = Math.floor(move / 90), to = move % 90, after = playOnBoard(board, from, to);
    const goesOn = (positions.get(canonicalKey(after, side ^ 1).key)?.games ?? 0) >= MIN_POSITION_GAMES;
    out.push(from | (goesOn ? 128 : 0), to); varint(played); varint(red); varint(draw);
    if (goesOn) next.push(after);
  }
  for (const after of next) write(after, side ^ 1);
})(openingBoard(), 0);
const raw = Buffer.from(out), packed = gzipSync(raw, { level: 9 });
writeFileSync(fileURLToPath(new URL('../src/data/masterOpenings.bin.gz', import.meta.url)), packed);
console.log(`${games} games ${first}-${last}, ${broken} cut short, ${count} positions, ${raw.length} bytes, ${packed.length} packed`);
