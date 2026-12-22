// node match.mjs engine netA netB games nodes concurrency [msA msB]: score of A against B.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [, , bin, netA, netB, gamesArg, nodes, conc = '1', goA = '', goB = ''] = process.argv;
const dir = path.dirname(new URL(import.meta.url).pathname);
class Engine {
  constructor(net) {
    this.p = spawn(bin);
    this.buf = '';
    this.w = null;
    this.p.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const l = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + 1);
        if (l.startsWith('info') && / score /.test(l)) this.info = l;
        if (/^bestmove|^readyok/.test(l)) this.w?.(l);
      }
    });
    this.send(`setoption name EvalFile value ${net}`);
    this.send('setoption name Hash value 16');
  }
  send(s) {
    this.p.stdin.write(s + '\n');
  }
  ask(s) {
    return new Promise((r) => {
      this.w = r;
      this.send(s);
    });
  }
}
const opens = fs.readFileSync(`${dir}/openings.txt`, 'utf8').trim().split('\n');
const total = +gamesArg;
let next = 0;
const res = [0, 0, 0];
const pair = new Map();
function board(fen) {
  const b = {};
  fen
    .split(' ')[0]
    .split('/')
    .forEach((row, i) => {
      let f = 0;
      for (const c of row) {
        if (/\d/.test(c)) f += +c;
        else b['abcdefghi'[f++] + (9 - i)] = c;
      }
    });
  return b;
}
async function game(g, A, B) {
  const fen = opens[(g >> 1) % opens.length],
    aFirst = g % 2 === 0;
  const b = board(fen);
  let side = fen.split(' ')[1];
  const moves = [];
  const seen = new Map();
  let win = 0,
    even = 0,
    quiet = 0;
  for (const e of [A, B]) {
    e.send('ucinewgame');
    await e.ask('isready');
  }
  for (let ply = 0; ply < 300; ply++) {
    const a = (ply % 2 === 0) === aFirst,
      e = a ? A : B,
      sign = a ? 1 : -1;
    e.info = '';
    e.send(`position fen ${fen}${moves.length ? ' moves ' + moves.join(' ') : ''}`);
    const m = (await e.ask((a ? goA : goB) || `go nodes ${nodes}`)).split(' ')[1];
    if (!m || m === '(none)' || m === '0000') return -sign;
    const s = e.info.match(/score (cp|mate) (-?\d+)/);
    const v = !s ? 0 : s[1] === 'mate' ? Math.sign(+s[2] || -1) * 30000 : +s[2];
    const forA = v * sign;
    win = Math.abs(forA) >= 900 ? (Math.sign(win) === Math.sign(forA) ? win + Math.sign(forA) : Math.sign(forA)) : 0;
    if (Math.abs(win) >= 6) return Math.sign(win);
    even = Math.abs(v) <= 12 ? even + 1 : 0;
    if (ply >= 80 && even >= 16) return 0;
    quiet = b[m.slice(2, 4)] ? 0 : quiet + 1;
    if (quiet >= 120) return 0;
    b[m.slice(2, 4)] = b[m.slice(0, 2)];
    delete b[m.slice(0, 2)];
    moves.push(m);
    side = side === 'w' ? 'b' : 'w';
    const k = side + Object.entries(b).sort().join();
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    if (n >= 4) return Math.abs(v) > 20000 ? Math.sign(forA) : 0;
  }
  return 0;
}
const report = () => {
  const n = res[0] + res[1] + res[2],
    p = (res[2] + res[1] / 2) / n,
    elo = (x) => -400 * Math.log10(1 / x - 1);
  let v = 0,
    k = 0;
  for (const x of pair.values())
    if (x.length === 2) {
      k++;
      v += ((x[0] + x[1]) / 4 + 0.5 - p) ** 2;
    }
  const se = Math.sqrt(v / k / k);
  const c = (x) => Math.min(0.999, Math.max(0.001, x));
  console.log(
    `${n} games +${res[2]} =${res[1]} -${res[0]}  ${(100 * p).toFixed(1)}%  Elo ${elo(c(p)).toFixed(0)} [${elo(c(p - 1.96 * se)).toFixed(0)}, ${elo(c(p + 1.96 * se)).toFixed(0)}]`,
  );
};
await Promise.all(
  Array.from({ length: +conc }, async () => {
    const A = new Engine(netA),
      B = new Engine(netB);
    while (next < total) {
      const g = next++;
      const r = await game(g, A, B);
      res[r + 1]++;
      pair.set(g >> 1, [...(pair.get(g >> 1) || []), r]);
      if ((res[0] + res[1] + res[2]) % 50 === 0) report();
    }
    A.p.kill();
    B.p.kill();
  }),
);
report();
process.exit(0);
