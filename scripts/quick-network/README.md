# The quick network

`public/pikafish-quick.nnue` (3 MB) is what the engine starts on when a first visit's 50 MB
network is slow to download (`QUICK_NETWORK` in `templates/pikafish.js`). It knows only which
piece stands where, not what attacks what, and learned to give the full network's evaluation.
Weights derived from Pikafish's fall under Pikafish's network licence, so this one does too
(`public/THIRD_PARTY_NOTICES.md`).

These are the tools it was made with. They need Python with numpy, Node 22.15 or later, and
g++ on an x86-64 machine with AVX2.

1. `full.raw` is `public/pikafish.nnue` decompressed (`zstd -d --long=31`).
2. `positions.py` and `openings.py` read `master.npz`, the master positions that
   `scripts/train-human-net.py --save-masters master.npz` writes.
3. Build Pikafish with `sampler.patch` (made on revision `d06c3276`). It writes a share of the
   positions a search evaluates, with the network's verdict, while `bench` runs:

       printf 'setoption name EvalFile value full.nnue\nbench 16 1 2000 positions.txt nodes\nquit\n' |
         SN_DUMP=a.bin SN_EVERY=3 SN_FIT=fit-a.bin SN_FIT_EVERY=8 ./pikafish

4. `python3 init.py 4 full.raw init.f fit-*.bin`
5. `g++ -O3 -march=native -fopenmp -ffast-math train.cpp -o train`, then
   `./train 4 init.f trained.f <seconds> <threads> 0.001 *.bin`
6. `python3 export.py trained.f quick.raw full.raw && node pack.mjs quick.raw pikafish-quick.nnue`
7. `node match.mjs ./pikafish $PWD/quick.nnue $PWD/full.nnue 200 8000 4` plays them against each
   other, 8,000 nodes a move. The published one scored 14.5% over 200 games (about 310 Elo
   weaker) after 25 minutes of training on four cores, on 67 million positions.

After replacing the file, run `node scripts/write-engine-manifest.cjs public`.
