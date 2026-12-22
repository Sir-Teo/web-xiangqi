"""python3 openings.py master.npz openings.txt

600 different positions 8 to 16 plies into master games, for match.mjs."""
import numpy as np,sys
z=np.load(sys.argv[1]);X,G=z['X'],z['G'];rng=np.random.default_rng(7)
starts=np.flatnonzero(np.r_[True,G[1:]!=G[:-1]]); n=np.diff(np.r_[starts,len(G)]); P='.RNBAKCPrnbakcp'; seen=set(); out=[]
for g in rng.permutation(len(starts)):
    k=int(rng.integers(8,17))
    if n[g]<=k: continue
    b=X[starts[g]+k].reshape(10,9)
    if b.tobytes() in seen: continue
    seen.add(b.tobytes()); rows=[]
    for r in range(9,-1,-1):
        s='';e=0
        for c in b[r]:
            if c==0:e+=1
            else:
                if e:s+=str(e);e=0
                s+=P[c]
        rows.append(s+(str(e) if e else ''))
    out.append('/'.join(rows)+' w - - 0 1')
    if len(out)==600: break
open(sys.argv[2],'w').write('\n'.join(out)+'\n')
