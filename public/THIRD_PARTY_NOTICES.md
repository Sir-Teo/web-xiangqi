# Third-party notices

Web Xiangqi bundles browser engine artifacts built from Pikafish, a UCI Xiangqi engine.

## Pikafish

- Upstream source: https://github.com/official-pikafish/Pikafish
- Source revision used by the default build script: `908ef41bfba45b56c3379cbf8e4d88058fcb02aa`
- Upstream license text included with this distribution: `Pikafish-Copying.txt`
- Bundled engine artifacts: `pikafish.js`, `pikafish-core*.js`, `pikafish-core*.wasm`, and `pikafish.nnue`
- Network (`pikafish.nnue`): the `master-net` release of https://github.com/official-pikafish/Networks, 50,308,806 bytes, SHA-256 `071aefc0730e124876a97609a4a75624d62fa5d3155858c9646a1a8272e9e458`

The corresponding source for the bundled engine artifacts is the pinned Pikafish revision above, plus this repository's `patches/pikafish-wasm.patch`, `templates/emscripten/`, `templates/pikafish.js`, and `scripts/build-pikafish.sh`.

To rebuild the distributed browser engine artifacts from source:

```bash
bash scripts/install-emsdk.sh
npm run build
```

Set `PIKAFISH_UPSTREAM_REF=<commit-or-ref>` only when intentionally testing a newer upstream revision, and update the WebAssembly patch and `pikafish.nnue` together.
