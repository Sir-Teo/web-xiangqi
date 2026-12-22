"""python3 positions.py master.npz 130000 positions.txt 1

Positions from master games, one FEN a line, some with a few pieces taken off."""
import numpy as np,sys
z=np.load(sys.argv[1]);X=z['X'];n=int(sys.argv[2]);rng=np.random.default_rng(int(sys.argv[4]))
print(X.shape,X[0].reshape(10,9),file=sys.stderr)
P='.RNBAKCPrnbakcp'
out=[]
def bad(b):
    # Can the side to move (own 1-7, moving up) take the other king (12), or do the kings face?
    k=int(np.flatnonzero(b==12)[0]); kr,kf=divmod(k,9)
    for dr,df in((1,0),(-1,0),(0,1),(0,-1)):
        r,f=kr+dr,kf+df; seen=0
        while 0<=r<10 and 0<=f<9:
            c=b[r*9+f]
            if c:
                if seen==0 and c in(1,5): return True
                if seen==0 and c==7 and abs(r-kr)+abs(f-kf)==1 and (r<kr or r==kr): return True
                if seen==1 and c==6: return True
                seen+=1
                if seen==2: break
            r+=dr; f+=df
    for dr in(-2,-1,1,2):
        for df in(-2,-1,1,2):
            if abs(dr)==abs(df): continue
            r,f=kr+dr,kf+df
            if 0<=r<10 and 0<=f<9 and b[r*9+f]==2:
                lr,lf=(r-(dr//2),f) if abs(dr)==2 else (r,f-(df//2))
                if b[lr*9+lf]==0: return True
    return False
for i in np.sort(rng.choice(len(X),n,replace=False)):
    b=X[i].copy()
    if rng.random()<.15:
        w=np.flatnonzero((b!=0)&(b!=5)&(b!=12)); k=min(len(w),rng.integers(1,5)); b[rng.choice(w,k,replace=False)]=0
        if bad(b): continue
    b=b.reshape(10,9); rows=[]
    for r in range(9,-1,-1):
        s='';e=0
        for c in b[r]:
            if c==0:e+=1
            else:
                if e:s+=str(e);e=0
                s+=P[c]
        if e:s+=str(e)
        rows.append(s)
    out.append('/'.join(rows)+' w - - 0 1')
rng.shuffle(out)
open(sys.argv[3],'w').write('\n'.join(out)+'\n')
