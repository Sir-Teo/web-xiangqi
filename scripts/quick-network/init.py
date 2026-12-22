"""python3 init.py 4 full.raw init.f fit-a.bin fit-b.bin

A first small network without any training: for each piece on each square, the least-squares
share of what the full network's first layer adds up to, over the positions sampler.patch kept.
The later layers start as the full network's own. 4 is the number of sets of weights, one per
kind of attacking material (1 is half the size and a little weaker)."""
import numpy as np,sys,struct
nb=int(sys.argv[1]); ref=sys.argv[2]; out=sys.argv[3]; fits=sys.argv[4:]; N=690; KING=slice(337,343)
xx=np.zeros((4,N,N));xy=np.zeros((4,N,1024))
for f in fits:
    d=np.fromfile(f); xx+=d[:4*N*N].reshape(4,N,N); xy+=d[4*N*N:].reshape(4,N,1024)
print('samples per block',xx[:,-1,-1], 'own king share',xx[:,range(337,343),range(337,343)].sum(1)/xx[:,-1,-1])
def solve(A,Y,prior,lam):
    R=np.eye(N)*lam; R[-1,-1]=1e-3
    return np.linalg.solve(A+R, Y+R@prior)
base=solve(xx.sum(0),xy.sum(0),np.zeros((N,1024)),30.)
E=np.zeros((nb,689,1024)); bias=base[689].copy()
if nb==1: E[0]=base[:689]
else:
    per=nb//4
    for b in range(4):
        w=solve(xx[b],xy[b],base,300.); e=w[:689].copy(); e[KING]+=w[689]-bias
        E[b*per:(b+1)*per]=e
print('weights over int8:',(np.abs(E)>127).mean(),'largest',np.abs(E).max())
E=np.clip(E,-127,127)/255
d=open(ref,'rb').read()
o=292+4+2048+(45547+16536)*1024; st=[]
for s in range(32):
    p=o+s*35208+4; g=lambda t,n:np.frombuffer(d,t,n,p)
    b0=g('<i4',32)/16384;p+=128; w0=g('i1',32768)/128;p+=32768; b1=g('<i4',32)/8192;p+=128; w1=g('i1',2048)/64;p+=2048; b2=g('<i4',1)/16384;p+=4; w2=g('i1',128)/128
    st.append(np.concatenate([w0,b0,w1,b1,w2,b2,np.zeros(15)]))
with open(out,'wb') as f:
    f.write(struct.pack('<i',nb));f.write(E.astype('<f4').tobytes());f.write((bias/255).astype('<f4').tobytes());f.write(np.concatenate(st).astype('<f4').tobytes())
