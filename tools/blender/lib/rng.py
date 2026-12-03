# 시드 난수 모음. 같은 시드면 같은 모양이 나온다는 뜻 (Math.random 같은 시계 난수는 안 쓴다)
import numpy as np


def make(seed):
    """numpy 난수기를 시드로 만든다는 뜻"""
    return np.random.default_rng(int(seed))


def value_noise(P, seed, freq):
    """3차원 값 노이즈(0~1). 격자점마다 해시 값을 두고 부드럽게 이어 붙이는 자리라는 뜻
    P: (N,3) 위치, freq: 1m 당 격자 수"""
    q = P * freq
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def h(ix, iy, iz):
        n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + int(seed) * 1274126177) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        n = n ^ (n >> 16)
        return (n & 0xFFFFFF) / float(0xFFFFFF)

    ix, iy, iz = i[:, 0], i[:, 1], i[:, 2]
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    c000 = h(ix, iy, iz); c100 = h(ix + 1, iy, iz)
    c010 = h(ix, iy + 1, iz); c110 = h(ix + 1, iy + 1, iz)
    c001 = h(ix, iy, iz + 1); c101 = h(ix + 1, iy, iz + 1)
    c011 = h(ix, iy + 1, iz + 1); c111 = h(ix + 1, iy + 1, iz + 1)
    x00 = c000 + (c100 - c000) * fx; x10 = c010 + (c110 - c010) * fx
    x01 = c001 + (c101 - c001) * fx; x11 = c011 + (c111 - c011) * fx
    y0 = x00 + (x10 - x00) * fy; y1 = x01 + (x11 - x01) * fy
    return y0 + (y1 - y0) * fz
