# Third-party notices

Web Xiangqi bundles browser engine artifacts built from Pikafish, a UCI Xiangqi engine.

## Pikafish

- Upstream source: https://github.com/official-pikafish/Pikafish
- Source revision used by the default build script: `4164e49b3bbe2968d296e49233cb6e877829a39c`
- Upstream license text included with this distribution: `Pikafish-Copying.txt`
- Bundled engine artifacts: `pikafish.js`, `pikafish-core*.js`, `pikafish-core*.wasm`, and `pikafish.nnue`
- Quick network (`pikafish-quick.nnue`): made by this project from Pikafish's network with the tools in `scripts/quick-network/`; it learned that network's evaluations and starts from some of its weights
- Network (`pikafish.nnue`): the `master-net` release of https://github.com/official-pikafish/Networks, 50,308,806 bytes, SHA-256 `071aefc0730e124876a97609a4a75624d62fa5d3155858c9646a1a8272e9e458`

### Licence of the network

The engine's code is GPL-3.0. The networks are not: Pikafish releases its weights, and weights derived from them, under its own "NNUE-License" (https://github.com/official-pikafish/Networks, read December 22, 2026). Its terms, in short:

- Using the weights means accepting that licence.
- Only for legal use; the user answers for any other use, such as cheating online.
- "No commercial use without permission." Pikafish lists the organisations that have it.

Web Xiangqi is free, without ads or payments. Anyone who reuses this app commercially needs Pikafish's permission for the network, or a different network.

The corresponding source for the bundled engine artifacts is the pinned Pikafish revision above, plus this repository's `patches/pikafish-wasm.patch`, `patches/pikafish.profdata`, `templates/emscripten/`, `templates/pikafish.js`, and `scripts/build-pikafish.sh`.

To rebuild the distributed browser engine artifacts from source:

```bash
bash scripts/install-emsdk.sh
npm run build
```

Set `PIKAFISH_UPSTREAM_REF=<commit-or-ref>` only when intentionally testing a newer upstream revision, and update the WebAssembly patch and `pikafish.nnue` together.

## Master games (MoonRiver Masters)

The opening statistics in `masterOpenings.bin.gz` were counted from MoonRiver Masters, the game database published with the MoonRiver program. The file holds positions, moves and counts of games and results only: no player or event names and no complete games.

- Upstream source: https://github.com/jacobleft/MoonRiver
- Terms: the repository is under the MIT licence and says of the database, "The data is free to use". It does not say where the games were collected.
- Built with `scripts/build-master-openings.mjs`

## Games the human move network learned from

`humanNet.bin`, behind "Like a person" and the review's tempting mistakes, is a network trained by this project with `scripts/train-human-net.py` on two sources. It holds weights only: no games and no players' names.

- Games between players on elephantchess.io, from the datasets the site publishes under GPL-3.0: https://elephantchess.io/about/datasets
- MoonRiver Masters, described above

## Board and piece themes (xiangqi-setup)

The optional boards in `themes/boards/` and piece sets in `themes/pieces/` come from the theme collection of xiangqi-setup by Sebastian Pipping. Each theme carries its own licence there; only themes dedicated to the public domain under CC0 1.0 were taken. They were optimised with SVGO; strokes on the boards were set to keep a constant width when scaled, and the files were renamed (`r`/`b` for the side plus the piece letter, for example `rk.svg` for the red general). Nothing else was changed.

- Upstream source: https://github.com/hartwork/xiangqi-setup
- Revision: `bf437f94148ef6c2502c31271b0425848c524cc9`
- Licence of every file listed here: CC0 1.0 Universal Public Domain Dedication, https://creativecommons.org/publicdomain/zero/1.0/

| Files | Upstream theme | Author, per the theme's `LICENSE.txt` |
| --- | --- | --- |
| `themes/boards/playok.svg` | `xiangqi_setup/themes/board/playok_2014_remake` | Sebastian Pipping, generated with xiangqi-board |
| `themes/boards/ccbridge.svg` | `xiangqi_setup/themes/board/ccbridge_3_0_beta4_default_preview_remake` | Sebastian Pipping, generated with xiangqi-board |
| `themes/boards/paper.svg` | `xiangqi_setup/themes/board/xiexie_2_5_0_remake_minimal` | Sebastian Pipping, generated with xiangqi-board |
| `themes/pieces/playok/*.svg` | `xiangqi_setup/themes/pieces/playok_2014_chinese` | Sebastian Pipping, derived from PlayOK's piece drawings, which PlayOK released under CC0 1.0 |
| `themes/pieces/ccbridge/*.svg` | `xiangqi_setup/themes/pieces/ccbridge_3_0_beta4_default_preview_remake` | Sebastian Pipping |
| `themes/pieces/retro/*.svg` | `xiangqi_setup/themes/pieces/retro_simple` | Sebastian Pipping |

The characters on the pieces are outlines drawn from fonts (WenQuanYi Micro Hei for the PlayOK and retro sets, Noto Sans T Chinese Medium for the CCBridge set); the files contain the drawn shapes only, no font data.
