"""Pack baked light layers (float) into web images: 2x downsample, gamma-coded, one range per layer.
Also turns the window HDRI into a small backdrop."""
import json, os, sys
import numpy as np
from PIL import Image
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); C = R + '/tools/.cache'
rng = np.random.default_rng(1)


def read_hdr(path):
    f = open(path, 'rb')
    while f.readline().strip(): pass
    _, h, _, w = f.readline().split(); h, w = int(h), int(w)
    d = np.frombuffer(f.read(), np.uint8); out = np.empty((h, w, 4), np.uint8); p = 0
    for y in range(h):
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[p]); p += 1
                if n > 128: out[y, x:x + n - 128, c] = d[p]; p += 1; x += n - 128
                else: out[y, x:x + n, c] = d[p:p + n]; p += n; x += n
    return out[..., :3].astype(np.float32) * np.exp2(out[..., 3:].astype(np.float32) - 136)


for room in sys.argv[1:] or ['library', 'cabin', 'loft', 'clinic']:
    meta = json.load(open(f'{C}/rooms/{room}.json')); meta['range'] = {}
    os.makedirs(f'{R}/public/rooms/{room}', exist_ok=True)
    for layer in ('window', 'lamps', 'tank'):
        a = np.load(f'{C}/rooms/{room}-{layer}.npy').astype(np.float32)
        ok = (a.max(-1, keepdims=True) > 0).astype(np.float32)      # ignore empty texels when averaging
        s = a.shape[0] // 2
        a = (a.reshape(s, 2, s, 2, 3).sum((1, 3)) / np.maximum(ok.reshape(s, 2, s, 2, 1).sum((1, 3)), 1))
        m = float(np.percentile(a.max(-1), 98.5)); meta['range'][layer] = m
        v = np.clip(a / m, 0, 1) ** (1 / 2.4) * 255 + rng.random(a.shape) - .5
        Image.fromarray(v.clip(0, 255).round().astype(np.uint8)).save(f'{R}/public/rooms/{room}/{layer}.webp', quality=88, method=6)
    sky = read_hdr(f"{C}/hdris/{meta['hdri']}.hdr") * np.array(meta['tint'], np.float32)
    k = .42 / float(np.median(sky.mean(-1))); sky = sky * k; sky = sky / (1 + sky * .35)
    Image.fromarray((np.clip(sky, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f'{R}/public/rooms/{room}/view.webp', quality=86)
    json.dump({k: meta[k] for k in ('turn', 'fire', 'half', 'range')}, open(f'{R}/public/rooms/{room}/room.json', 'w'))
    print(room, meta['range'])
