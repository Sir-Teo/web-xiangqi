// node pack.mjs quick.raw pikafish-quick.nnue: compresses a network as the engine reads it (zstd).
import z from 'zlib';
import fs from 'fs';
const c = z.constants;
const [, , a, b] = process.argv;
const p = z.zstdCompressSync(fs.readFileSync(a), {
  params: { [c.ZSTD_c_compressionLevel]: 19, [c.ZSTD_c_windowLog]: 23 },
});
fs.writeFileSync(b, p);
console.log(b, p.length);
