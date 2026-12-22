// Small-network trainer: piece-square features only, distilled from the big network's evaluation.
#include <immintrin.h>
#include <omp.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned long long u64;
struct Rec {
    u16 idx[32];
    short value;
    u8 stack;
    u8 blocks[2];
    u8 kings[2];
    u8 flip;
};
static const int F = 689, L1 = 1024, H = 512, S = 32;
static int NB = 1;
static float* aligned(size_t n) {
    float* p = (float*)aligned_alloc(64, (n * 4 + 63) / 64 * 64);
    memset(p, 0, n * 4);
    return p;
}
struct Stack {
    float w0[32][L1], b0[32], w1[32][64], b1[32], w2[128], b2, pad[15];
};
struct Net {
    float* e;
    float* bias;
    Stack* st;
};
static size_t ESZ() { return (size_t)NB * F * L1; }
static Net make() { return {aligned(ESZ()), aligned(L1), (Stack*)aligned(sizeof(Stack) / 4 * S)}; }
static u16 other[2][F];
static int offs[2][8][90];  // piece colour, type, square
static void tables() {
    // Order of K6H4::AllPieces: R A C P N B K, white then black. Squares a0..i9.
    int n = 0;
    struct P {
        int c, t, s;
    };
    std::vector<P> list;
    memset(offs, -1, sizeof offs);
    for (int c = 0; c < 2; ++c)
        for (int t = 0; t < 7; ++t)
            for (int s = 0; s < 90; ++s) {
                int r = s / 9, f = s % 9, rr = c ? 9 - r : r;
                bool ok;
                switch (t) {
                    case 1:
                        ok = ((rr == 0 || rr == 2) && (f == 3 || f == 5)) || (rr == 1 && f == 4);
                        break;
                    case 3:
                        ok = rr >= 5 || ((rr == 3 || rr == 4) && f % 2 == 0);
                        break;
                    case 5:
                        ok = ((rr == 0 || rr == 4) && (f == 2 || f == 6)) || (rr == 2 && (f == 0 || f == 4 || f == 8));
                        break;
                    case 6:
                        ok = rr <= 2 && f >= 3 && f <= (c ? 5 : 4);
                        break;
                    default:
                        ok = true;
                }
                if (ok) {
                    offs[c][t][s] = n++;
                    list.push_back({c, t, s});
                }
            }
    if (n != F) {
        printf("features %d\n", n);
        exit(1);
    }
    for (int m = 0; m < 2; ++m)
        for (int i = 0; i < F; ++i) {
            auto p = list[i];
            int r = 9 - p.s / 9, f = p.s % 9;
            if (m) f = 8 - f;
            int v = offs[!p.c][p.t][r * 9 + f];
            other[m][i] = v < 0 ? 0xffff : (u16)v;
        }
}
static inline int blockOf(const Rec& r, int p) {
    return NB == 1 ? 0 : NB == 4 ? r.blocks[p] : r.blocks[p] * 6 + r.kings[p];
}
static float K = 500;
static const float CAP = 127.f / 128, FTS = 255.f * 255 / 512 / 128;

struct Work {
    Net g;
    double loss, abs;
    long n;
};
static inline void accumulate(const Net& n, const Rec& r, int p, int* rows, int& m, float* acc) {
    m = 0;
    int b = blockOf(r, p) * F;
    for (int i = 0; i < 32 && r.idx[i] != 0xffff; ++i) rows[m++] = b + (p ? other[r.flip][r.idx[i]] : r.idx[i]);
    for (int k = 0; k < L1; k += 256) {
        __m512 v[16];
        for (int j = 0; j < 16; ++j) v[j] = _mm512_load_ps(n.bias + k + j * 16);
        for (int i = 0; i < m; ++i) {
            const float* e = n.e + (size_t)rows[i] * L1 + k;
            for (int j = 0; j < 16; ++j) v[j] = _mm512_add_ps(v[j], _mm512_load_ps(e + j * 16));
        }
        for (int j = 0; j < 16; ++j) _mm512_store_ps(acc + k + j * 16, v[j]);
    }
}
static float run(const Net& n, const Rec& r, Work* w) {
    alignas(64) float acc[2][L1], a[2][L1], ft[L1], h0[32], h1[32], x[128];
    int rows[2][32], m[2];
    for (int p = 0; p < 2; ++p) {
        accumulate(n, r, p, rows[p], m[p], acc[p]);
        for (int k = 0; k < L1; ++k) a[p][k] = std::min(std::max(acc[p][k], 0.f), 1.f);
        for (int k = 0; k < H; ++k) ft[p * H + k] = a[p][k] * a[p][k + H] * FTS;
    }
    const Stack& s = n.st[r.stack];
    for (int i = 0; i < 32; ++i) {
        float t = s.b0[i];
        for (int k = 0; k < L1; ++k) t += s.w0[i][k] * ft[k];
        h0[i] = t;
        x[i] = std::min(t * t, CAP);
        x[32 + i] = std::min(std::max(t, 0.f), CAP);
    }
    for (int i = 0; i < 32; ++i) {
        float t = s.b1[i];
        for (int k = 0; k < 64; ++k) t += s.w1[i][k] * x[k];
        h1[i] = t;
        x[64 + i] = std::min(t * t, CAP);
        x[96 + i] = std::min(std::max(t, 0.f), CAP);
    }
    float out = s.b2 + h0[30] - h0[31];
    for (int k = 0; k < 128; ++k) out += s.w2[k] * x[k];
    float v = out * 600;
    if (!w) return v;
    float q = 1 / (1 + expf(-r.value / K)), pr = 1 / (1 + expf(-v / K)), d = pr - q;
    w->loss += d * d;
    w->abs += fabsf(v - r.value);
    w->n++;
    // A little of the plain error keeps decided positions ordered.
    float gv = (2 * d * pr * (1 - pr) * 600 / K) + 0.004f * std::min(std::max((v - r.value) / 600, -1.f), 1.f);
    Stack& gs = w->g.st[r.stack];
    alignas(64) float gx[128], g0[32], g1[32], gft[L1];
    gs.b2 += gv;
    for (int k = 0; k < 128; ++k) {
        gs.w2[k] += gv * x[k];
        gx[k] = gv * s.w2[k];
    }
    for (int i = 0; i < 32; ++i) {
        g1[i] = (h1[i] * h1[i] < CAP ? gx[64 + i] * 2 * h1[i] : 0) + (h1[i] > 0 && h1[i] < CAP ? gx[96 + i] : 0);
        gs.b1[i] += g1[i];
    }
    for (int i = 0; i < 32; ++i)
        for (int k = 0; k < 64; ++k) {
            gs.w1[i][k] += g1[i] * x[k];
            gx[k] += g1[i] * s.w1[i][k];
        }
    for (int i = 0; i < 32; ++i)
        g0[i] = (h0[i] * h0[i] < CAP ? gx[i] * 2 * h0[i] : 0) + (h0[i] > 0 && h0[i] < CAP ? gx[32 + i] : 0);
    g0[30] += gv;
    g0[31] -= gv;
    memset(gft, 0, sizeof gft);
    for (int i = 0; i < 32; ++i) {
        gs.b0[i] += g0[i];
        const float g = g0[i];
        for (int k = 0; k < L1; ++k) {
            gs.w0[i][k] += g * ft[k];
            gft[k] += g * s.w0[i][k];
        }
    }
    for (int p = 0; p < 2; ++p) {
        alignas(64) float ga[L1];
        for (int k = 0; k < H; ++k) {
            float t = gft[p * H + k] * FTS;
            ga[k] = acc[p][k] > 0 && acc[p][k] < 1 ? t * a[p][k + H] : 0;
            ga[k + H] = acc[p][k + H] > 0 && acc[p][k + H] < 1 ? t * a[p][k] : 0;
        }
        for (int k = 0; k < L1; k += 256) {
            __m512 vg[16];
            for (int j = 0; j < 16; ++j) {
                vg[j] = _mm512_load_ps(ga + k + j * 16);
                float* b = w->g.bias + k + j * 16;
                _mm512_store_ps(b, _mm512_add_ps(_mm512_load_ps(b), vg[j]));
            }
            for (int i = 0; i < m[p]; ++i) {
                float* e = w->g.e + (size_t)rows[p][i] * L1 + k;
                for (int j = 0; j < 16; ++j)
                    _mm512_store_ps(e + j * 16, _mm512_add_ps(_mm512_load_ps(e + j * 16), vg[j]));
            }
        }
    }
    return v;
}
static void adam(float* w, float* m, float* v, float** g, int T, size_t n, float lr, float c1, float c2, float lim,
                 float scale) {
#pragma omp for schedule(static) nowait
    for (size_t i = 0; i < n / 1024 + 1; ++i)
        for (size_t k = i * 1024; k < std::min(n, (i + 1) * 1024); ++k) {
            float t = 0;
            for (int j = 0; j < T; ++j) {
                t += g[j][k];
                g[j][k] = 0;
            }
            t *= scale;
            m[k] += (1 - .9f) * (t - m[k]);
            v[k] += (1 - .999f) * (t * t - v[k]);
            w[k] -= lr * m[k] * c1 / (sqrtf(v[k] * c2) + 1e-8f);
            if (lim > 0) w[k] = std::min(std::max(w[k], -lim), lim);
        }
}
static std::vector<u8> readAll(const char* p) {
    FILE* f = fopen(p, "rb");
    if (!f) {
        perror(p);
        exit(1);
    }
    fseek(f, 0, SEEK_END);
    size_t n = ftell(f);
    rewind(f);
    std::vector<u8> d(n);
    if (fread(d.data(), 1, n, f) != n) exit(1);
    fclose(f);
    return d;
}
static void saveFloat(const Net& n, const char* p) {
    FILE* f = fopen(p, "wb");
    fwrite(&NB, 4, 1, f);
    fwrite(n.e, 4, ESZ(), f);
    fwrite(n.bias, 4, L1, f);
    fwrite(n.st, sizeof(Stack), S, f);
    fclose(f);
}
int main(int c, char** v) {
    // train NB init out seconds threads lr data...
    NB = atoi(v[1]);
    const char* init = v[2];
    const char* out = v[3];
    double seconds = atof(v[4]);
    int T = atoi(v[5]);
    float lr0 = atof(v[6]);
    tables();
    omp_set_num_threads(T);
    Net n = make(), m = make(), vv = make();
    {
        FILE* f = fopen(init, "rb");
        int nb;
        if (!f || fread(&nb, 4, 1, f) != 1) return 1;
        if (nb != NB) {
            printf("init has %d\n", nb);
            return 1;
        }
        size_t a = fread(n.e, 4, ESZ(), f) + fread(n.bias, 4, L1, f) + fread(n.st, sizeof(Stack), S, f);
        if (a != ESZ() + L1 + S) return 1;
        fclose(f);
    }
    std::vector<Rec> d;
    for (int i = 7; i < c; ++i) {
        auto b = readAll(v[i]);
        size_t k = b.size() / sizeof(Rec), o = d.size();
        d.resize(o + k);
        memcpy(&d[o], b.data(), k * sizeof(Rec));
    }
    size_t val = std::min<size_t>(d.size() / 50, 200000), N = d.size() - val;  // the last searches are held out
    printf("%zu positions, %zu held out\n", N, val);
    std::vector<Work> w(T);
    for (auto& x : w) x.g = make();
    auto test = [&](const char* tag) {
        double l = 0, a = 0, a5 = 0;
        long k5 = 0;
#pragma omp parallel for reduction(+ : l, a, a5, k5)
        for (size_t i = N; i < N + val; ++i) {
            float x = run(n, d[i], nullptr);
            float p = 1 / (1 + expf(-x / K)), q = 1 / (1 + expf(-d[i].value / K));
            l += (p - q) * (p - q);
            a += fabsf(x - d[i].value);
            if (abs(d[i].value) < 300) {
                a5 += fabsf(x - d[i].value);
                k5++;
            }
        }
        printf("%s  held-out rmse(winp) %.4f  mean|err| %.0f  near-even %.0f\n", tag, sqrt(l / val), a / val, a5 / k5);
        fflush(stdout);
    };
    test("start");
    const int B = 16384;
    auto t0 = std::chrono::steady_clock::now();
    u64 rng = 0x9E3779B97F4A7C15ull ^ (u64)seconds;
    double next = 30;
    std::vector<u64> pick(B);
    long steps = 0;
    double last = 0, sl = 0;
    for (;; ++steps) {
        double el = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
        if (el > seconds) break;
        for (auto& x : pick) {
            rng ^= rng << 13;
            rng ^= rng >> 7;
            rng ^= rng << 17;
            x = rng % N;
        }
        double fr = el / seconds;
        float lr = lr0 * std::min(1.0, (steps + 1) / 100.0) * (0.02 + 0.98 * 0.5 * (1 + cos(M_PI * fr)));
        float c1 = 1 / (1 - powf(.9f, steps + 1)), c2 = 1 / (1 - powf(.999f, steps + 1));
        for (auto& x : w) {
            x.loss = x.abs = 0;
            x.n = 0;
        }
#pragma omp parallel
        {
            Work& me = w[omp_get_thread_num()];
#pragma omp for schedule(dynamic, 256)
            for (int i = 0; i < B; ++i) {
                if (i + 8 < B) _mm_prefetch((const char*)&d[pick[i + 8]], _MM_HINT_T0);
                run(n, d[pick[i]], &me);
            }
            float* g[64];
            float sc = 1.f / B;
            for (int j = 0; j < T; ++j) g[j] = w[j].g.e;
            adam(n.e, m.e, vv.e, g, T, ESZ(), lr, c1, c2, 127.f / 255, sc);
#pragma omp barrier
            for (int j = 0; j < T; ++j) g[j] = w[j].g.bias;
            adam(n.bias, m.bias, vv.bias, g, T, L1, lr, c1, c2, 0, sc);
#pragma omp barrier
            for (int j = 0; j < T; ++j) g[j] = (float*)w[j].g.st;
            adam((float*)n.st, (float*)m.st, (float*)vv.st, g, T, sizeof(Stack) / 4 * S, lr, c1, c2, 0, sc);
        }
#pragma omp parallel for
        for (int s = 0; s < S; ++s) {
            auto cl = [](float* p, int k, float l) {
                for (int i = 0; i < k; ++i) p[i] = std::min(std::max(p[i], -l), l);
            };
            cl(n.st[s].w0[0], 32 * L1, 127.f / 128);
            cl(n.st[s].w1[0], 32 * 64, 127.f / 64);
            cl(n.st[s].w2, 128, 127.f / 128);
        }
        double l = 0;
        for (auto& x : w) l += x.loss;
        sl = sl ? sl * .99 + l / B * .01 : l / B;
        if (el > next) {
            char b[128];
            snprintf(b, 128, "t=%4.0f %5.1fM  %.0f pos/s  train %.4f", el, steps * B / 1e6,
                     (steps * (double)B - last) / 30, sqrt(sl));
            last = steps * (double)B;
            test(b);
            saveFloat(n, out);
            next = el + (seconds > 600 ? 60 : 30);
            if (seconds > 600) last = steps * (double)B;
        }
    }
    test("end");
    saveFloat(n, out);
    printf("%ld steps, %.1fM positions\n", steps, steps * B / 1e6);
}
