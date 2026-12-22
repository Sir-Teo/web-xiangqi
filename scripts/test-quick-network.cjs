"use strict";

// An engine that started on the small network and took over the full one must search exactly
// like one that had the full one from the start (QUICK_NETWORK in templates/pikafish.js).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { engineDir, loadPikafishNode } = require("./load-pikafish-node.cjs");

async function search(engine, moves, depth) {
  let last = "";
  const listen = line => { if (line.startsWith("info depth")) last = line; };
  engine.addMessageListener(listen);
  engine.postMessage(`position startpos moves ${moves}`);
  const done = engine.waitForLine(/^bestmove/, { fresh: true, timeoutMs: 60000 });
  engine.postMessage(`go depth ${depth}`);
  const best = await done;
  engine.removeMessageListener(listen);
  return `${last.replace(/ (?:nps|time) \d+/g, "")} ${best}`;
}

async function main() {
  const dir = engineDir();
  const pikafish = loadPikafishNode(dir, "single-simd", "pikafish-quick");
  const common = {
    basePath: dir, variant: pikafish.variant, coreFactory: pikafish.coreFactory, threads: 1, hashMB: 16,
    allowSIMD: pikafish.allowSIMD, allowRelaxedSIMD: pikafish.allowRelaxedSIMD,
  };
  const read = name => fs.readFileSync(path.join(dir, name));
  const moves = "h2e2 h9g7 h0g2";

  const plain = await pikafish.createPikafish({ ...common, nnuePath: path.join(dir, "pikafish.nnue") });
  assert.equal(plain.quickNetwork, false);
  await plain.isReady();
  plain.postMessage("ucinewgame");
  const expected = await search(plain, moves, 12);
  await plain.terminate();

  let arrive;
  let announced = 0;
  const switched = await pikafish.createPikafish({
    ...common,
    nnuePromise: new Promise(resolve => { arrive = () => resolve({ bytes: read("pikafish.nnue") }); }),
    quickPromise: Promise.resolve(read("pikafish-quick.nnue")),
    onFullNetwork: error => { assert.equal(error, null); announced++; },
  });
  assert.equal(switched.quickNetwork, true);
  await switched.isReady();
  switched.postMessage("ucinewgame");
  assert.notEqual(await search(switched, moves, 12), expected, "The small network should not search like the full one");
  arrive();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(announced, 1);
  assert.equal(switched.quickNetwork, false);
  switched.postMessage("ucinewgame");
  assert.equal(await search(switched, moves, 12), expected, "The full network did not take over cleanly");
  await switched.terminate();
  console.log(`Quick network: starts the engine, and the full one takes over (${pikafish.variant}).`);
}

main().catch(error => { console.error(error); process.exit(1); });
