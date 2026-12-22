#!/usr/bin/env python3
"""Trains src/data/humanNet.bin, the network that guesses which move a person would play.

    python3 scripts/train-human-net.py --casual <elephantchess-csv-dir> --masters <masters.sqlite> \
        --seconds 5400 --threads 4 --out src/data/humanNet.bin

Needs numpy and a CPU build of PyTorch. The data is not in the repository:
  casual   the move CSVs of https://elephantchess.io/about/datasets (GPL-3.0)
  masters  the game database of https://github.com/jacobleft/MoonRiver
One network learns both; a constant input plane says whose move to guess. 5% of the casual games
and 1% of the masters' are held out, and the log gives how often the network finds their moves.
src/utils/humanNet.ts reads the file and must do exactly what `Net` does.
"""
import argparse
import collections
import csv
import glob
import sqlite3
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

CHANNELS, BLOCKS, KEYS = 64, 5, 32
START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR'
PIECE = {letter: index + 1 for index, letter in enumerate('RNBAKCPrnbakcp')}
NOWHERE = 90


def start_board():
    board = np.zeros(90, np.int8)
    for row, line in enumerate(START.split('/')):
        file = 0
        for letter in line:
            if letter.isdigit():
                file += int(letter)
            else:
                board[(9 - row) * 9 + file] = PIECE[letter]
                file += 1
    return board


# ---- Positions, always seen by the side to move: squares rank * 9 + file from its own corner,
# pieces 1-7 its own and 8-14 the opponent's.

SWAP = np.array([0, *range(8, 15), *range(1, 8)], np.int8)


def positions(games, limit):
    boards = np.zeros((limit, 90), np.int8)
    moves = np.zeros((limit, 4), np.int64)  # from, to, the last move's from and to
    game_of = np.zeros(limit, np.int32)
    count = 0
    first = start_board()
    for game, line in enumerate(games):
        board, last = first.copy(), (NOWHERE, NOWHERE)
        for ply, (origin, target) in enumerate(line):
            piece, black = board[origin], ply % 2 == 1
            taken = board[target]
            if count == limit or piece == 0 or (piece > 7) != black or (taken and (taken > 7) == black):
                break
            turn = (lambda square: 89 - square if square < 90 else NOWHERE) if black else (lambda square: square)
            boards[count] = SWAP[board[::-1]] if black else board
            moves[count] = turn(origin), turn(target), turn(last[0]), turn(last[1])
            game_of[count] = game
            count += 1
            board[target], board[origin] = piece, 0
            last = origin, target
    return boards[:count], moves[:count], game_of[:count]


def casual_games(folder):
    csv.field_size_limit(10 ** 9)
    games = collections.defaultdict(list)
    for path in sorted(glob.glob(folder + '/*.csv')):
        with open(path) as handle:
            for row in csv.DictReader(handle):
                games[row['game_id']].append((int(row['move_index']), row['move']))
    square = lambda name: ord(name[0]) - 97 + 9 * int(name[1])
    for _, line in sorted(games.items()):
        line.sort()
        if all(index == ply and len(move) == 4 for ply, (index, move) in enumerate(line)):
            yield [(square(move[:2]), square(move[2:])) for _, move in line]


def master_games(path):
    seen = set()
    for fen, packed in sqlite3.connect(f'file:{path}?mode=ro', uri=True).execute('select FEN, Moves2 from Games where Moves2 is not null'):
        if fen or packed in seen:
            continue
        seen.add(packed)
        words = np.frombuffer(packed, '<u2')
        own = lambda square: (9 - square // 9) * 9 + square % 9
        yield list(zip(own(words & 127).tolist(), own(words >> 7).tolist()))


class Data:
    def __init__(self, games, limit, held_out):
        boards, moves, game_of = positions(games, limit)
        self.game_of = game_of
        self.boards, self.moves = torch.from_numpy(boards), torch.from_numpy(moves)
        test = np.random.default_rng(1).random(int(game_of.max()) + 1) < held_out
        self.train, self.test = np.nonzero(~test[game_of])[0], np.nonzero(test[game_of])[0]

    def batch(self, picks, mirrored=None):
        index = torch.as_tensor(picks)
        boards, moves = self.boards[index], self.moves[index]
        if mirrored is not None:
            flip = torch.as_tensor(mirrored)[:, None]
            boards = torch.where(flip, boards[:, MIRROR[:90]], boards)
            moves = torch.where(flip, MIRROR[moves], moves)
        return boards, moves[:, 2:], moves[:, 0] * 90 + moves[:, 1]


MIRROR = torch.tensor([rank * 9 + 8 - file for rank in range(10) for file in range(9)] + [NOWHERE])


# ---- The network: a small residual one; a move's score is the match of its two squares.

class Net(nn.Module):
    def __init__(self):
        super().__init__()
        c = CHANNELS
        self.i = nn.Conv2d(18, c, 3, padding=1)
        self.b = nn.ModuleList(nn.Sequential(
            nn.BatchNorm2d(c), nn.ReLU(), nn.Conv2d(c, c, 3, padding=1, bias=False),
            nn.BatchNorm2d(c), nn.ReLU(), nn.Conv2d(c, c, 3, padding=1)) for _ in range(BLOCKS))
        self.g = nn.ModuleList(nn.Linear(c, c) for _ in range(BLOCKS))
        self.f, self.t = nn.Conv2d(c, KEYS, 1), nn.Conv2d(c, KEYS, 1)
        self.bias = nn.Parameter(torch.zeros(90, 90))

    def forward(self, x):
        x = self.i(x)
        for block, whole_board in zip(self.b, self.g):
            x = x + block(x) + whole_board(x.mean((2, 3)))[:, :, None, None]
        x = F.relu(x)
        return torch.einsum('bcf,bct->bft', self.f(x).flatten(2), self.t(x).flatten(2)).float() / 8


def planes(boards, last, master):
    """0 ones, 1-14 the pieces, 15-16 the last move, 17 whose move to guess (1 a master's)."""
    count = len(boards)
    x = torch.zeros(count, 18, 90)
    x.scatter_(1, boards[:, None].long(), 1.0)
    x[:, 0] = 1.0
    marks = torch.zeros(count, 2, 91)
    marks.scatter_(2, last[:, :, None], 1.0)
    x[:, 15:17] = marks[:, :, :90]
    x[:, 17] = master[:, None]
    return x.view(count, 18, 10, 9).to(memory_format=torch.channels_last)


def logits(net, boards, last, master):
    with torch.autocast('cpu', torch.bfloat16):
        scores = net(planes(boards, last, master))
    own = (boards >= 1) & (boards <= 7)
    return (scores.float() + net.bias).masked_fill(~(own[:, :, None] & ~own[:, None, :]), -1e4).flatten(1)


def measure(net, data, master):
    picks = data.test[np.random.default_rng(5).permutation(len(data.test))[:20000]]
    first = third = loss = 0
    with torch.no_grad():
        for at in range(0, len(picks), 2000):
            boards, last, played = data.batch(picks[at:at + 2000])
            scores = logits(net, boards, last, torch.full((len(played),), float(master)))
            hits = scores.topk(3).indices == played[:, None]
            first += hits[:, 0].sum().item()
            third += hits.any(1).sum().item()
            loss += F.cross_entropy(scores, played, reduction='sum').item()
    return f"{'masters' if master else 'casual'}: first {first / len(picks):.3f}, in three {third / len(picks):.3f}, loss {loss / len(picks):.3f}"


def train(casual, masters, seconds, batch_size=1024):
    net = Net().to(memory_format=torch.channels_last)
    average = {key: value.clone() for key, value in net.state_dict().items()}
    optimizer = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=0.02)
    rng = np.random.default_rng(2)
    sizes = (int(batch_size * 0.35), batch_size - int(batch_size * 0.35))
    master = torch.cat([torch.zeros(sizes[0]), torch.ones(sizes[1])])
    began, step, report = time.time(), 0, 300
    while True:
        elapsed = time.time() - began
        if elapsed >= report or elapsed >= seconds:
            current = {key: value.clone() for key, value in net.state_dict().items()}
            net.load_state_dict(average)
            net.eval()
            print(f'{elapsed:.0f} s, step {step} |', measure(net, casual, 0), '|', measure(net, masters, 1), flush=True)
            if elapsed >= seconds:
                return average
            net.load_state_dict(current)
            net.train()
            report += 300
        rate = 2e-3 * min(1, (step + 1) / 300) * (0.49 * (1 + np.cos(np.pi * min(1, elapsed / seconds))) + 0.02)
        for group in optimizer.param_groups:
            group['lr'] = rate
        parts = [data.batch(data.train[rng.integers(0, len(data.train), size)], rng.random(size) < 0.5)
                 for data, size in zip((casual, masters), sizes)]
        boards, last, played = (torch.cat(pair) for pair in zip(*parts))
        loss = F.cross_entropy(logits(net, boards, last, master), played)
        optimizer.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        optimizer.step()
        step += 1
        keep = min(0.999, step / (step + 20))
        with torch.no_grad():
            for key, value in net.state_dict().items():
                if value.dtype.is_floating_point:
                    average[key].mul_(keep).add_(value, alpha=1 - keep)
                else:
                    average[key] = value.clone()


# ---- The file: 'XQHM1', the three sizes, then the layers in order. Weights are int8 with one
# float scale per output; batch norms are folded into a scale and an offset per channel.

def export(state, path):
    d = {key: value.float().numpy() for key, value in state.items()}
    out = bytearray(b'XQHM1' + bytes([CHANNELS, BLOCKS, KEYS]))
    floats = lambda values: out.extend(values.astype('<f4').tobytes())

    def rounded(weights):
        weights = weights.reshape(len(weights), -1)
        scale = np.abs(weights).max(1) / 127
        scale[scale == 0] = 1
        floats(scale)
        out.extend(np.rint(weights / scale[:, None]).astype('i1').tobytes())

    def norm(name):
        scale = d[name + '.weight'] / np.sqrt(d[name + '.running_var'] + 1e-5)
        floats(scale)
        floats(d[name + '.bias'] - d[name + '.running_mean'] * scale)

    def layer(name):
        rounded(d[name + '.weight'])
        floats(d[name + '.bias'])

    layer('i')
    for block in range(BLOCKS):
        norm(f'b.{block}.0')
        rounded(d[f'b.{block}.2.weight'])
        norm(f'b.{block}.3')
        layer(f'b.{block}.5')
        layer(f'g.{block}')
    layer('f')
    layer('t')
    rounded(d['bias'])
    with open(path, 'wb') as handle:
        handle.write(out)
    print(f'{path}: {len(out):,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--casual', required=True)
    parser.add_argument('--masters', required=True)
    parser.add_argument('--out', required=True)
    parser.add_argument('--seconds', type=float, default=5400)
    parser.add_argument('--threads', type=int, default=4)
    parser.add_argument('--limit', type=int, default=13_000_000, help='most positions to read from each source')
    parser.add_argument('--save-masters', help='also write the master positions here, for scripts/quick-network')
    options = parser.parse_args()
    torch.set_num_threads(options.threads)
    torch.manual_seed(0)
    casual = Data(casual_games(options.casual), options.limit, 0.05)
    masters = Data(master_games(options.masters), options.limit, 0.01)
    if options.save_masters:
        np.savez(options.save_masters, X=masters.boards.numpy(), G=masters.game_of)
    print(len(casual.train), 'casual and', len(masters.train), 'master positions to learn from', flush=True)
    export(train(casual, masters, options.seconds), options.out)
