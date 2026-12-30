# python scrape/photos.py [--minutes 110]: the words on photographed menus.
# .cache/gmaps.jsonl says where a menu was photographed; each photo is read in
# memory for its words and where they stand, and dropped. Only the words are
# kept, a line a photo, in .cache/photos.jsonl: scrape/board.ts makes sense of
# them. Best-known places first; it can stop and carry on.
import gzip, json, logging, os, sys, time, urllib.error, urllib.request
from multiprocessing import get_context

# One core a worker: the readers would otherwise each reach for all of them.
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[k] = '1'
AGENT = 'BiteMenuBot/0.1'
OUT = '.cache/photos.jsonl'
PER_SHOP = 3
_engine = None

def engine():
    global _engine
    if _engine is None:
        logging.disable(50)
        import cv2
        cv2.setNumThreads(1)
        from rapidocr import RapidOCR
        _engine = RapidOCR(params={'EngineConfig.onnxruntime.intra_op_num_threads': 1, 'EngineConfig.onnxruntime.inter_op_num_threads': 1, 'Global.use_cls': False, 'Rec.rec_batch_num': 1})
    return _engine

def read(job):
    fid, url, on = job
    try:
        req = urllib.request.Request(url.rsplit('=', 1)[0] + '=w1000-h1000', headers={'user-agent': AGENT})
        with urllib.request.urlopen(req, timeout=25) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        return {'fid': fid, 'url': url, 'on': on, 'bad': e.code}
    except Exception:
        return None
    try:
        r = engine()(body)
    except Exception as e:
        return {'fid': fid, 'url': url, 'on': on, 'bad': type(e).__name__}
    if r.boxes is None:
        return {'fid': fid, 'url': url, 'on': on, 'words': []}
    # Four corners from the top left, clockwise: a photo is seldom straight.
    return {'fid': fid, 'url': url, 'on': on, 'words': [[[int(v) for p in b for v in p], t, round(float(s), 2)] for b, t, s in zip(r.boxes, r.txts, r.scores)]}

def known():
    # Photos that gave prices last round, by place: a photo says the same twice.
    if not os.path.exists('data/places.ndjson.gz'): return {}
    return {int(p['c'], 36): max(d['on'] for d in p['d'] if d['v'] == -3)
            for p in map(json.loads, gzip.open('data/places.ndjson.gz', 'rt', encoding='utf8')) if any(d['v'] == -3 for d in p['d'])}

def jobs(done, had={}, urls=(), again=()):
    found = {}
    if os.path.exists('.cache/gmaps.jsonl'):
        for l in open('.cache/gmaps.jsonl', encoding='utf8'):
            if not l.endswith('\n'): break
            s = json.loads(l).get('seen')
            if s and s.get('menus') and (s['fid'] not in done or s['fid'] in again) and max(m[1] for m in s['menus']) > had.get(int(s['fid'].split(':')[1], 16), ''):
                # The newest photo of the menu; the next one only where that gave no price.
                left = [m for m in sorted(s['menus'], key=lambda m: m[1], reverse=True)[:PER_SHOP] if m[0] not in urls]
                if left: found[s['fid']] = (s['fid'] in again, s['reviews'], left[:1])
    # Places never tried before second tries, best known first.
    return [(f, u, on) for f, (_, _, ms) in sorted(found.items(), key=lambda x: (x[1][0], -x[1][1])) for u, on in ms]

if __name__ == '__main__':
    until = time.time() + 60 * float(sys.argv[sys.argv.index('--minutes') + 1] if '--minutes' in sys.argv else 110)
    n = bad = 0
    had = known()
    with get_context('spawn').Pool(os.cpu_count() or 2) as pool, open(OUT, 'a', encoding='utf8') as out:
        while time.time() < until:
            rows = [json.loads(l) for l in open(OUT, encoding='utf8') if l.endswith('\n')]
            done, urls = {r['fid'] for r in rows}, {r['url'] for r in rows}
            again = set(json.load(open('.cache/again.json'))) if os.path.exists('.cache/again.json') else set()
            todo = jobs(done, had, urls, again)[:400]
            if not todo:
                # The map may still be being read: look again shortly.
                if '--follow' not in sys.argv: break
                time.sleep(30); continue
            for r in pool.imap_unordered(read, todo):
                if r is None: bad += 1; continue
                if r.get('bad') in (403, 429):
                    print('refused', r['bad'], flush=True); sys.exit(1)
                out.write(json.dumps(r, ensure_ascii=False) + '\n'); out.flush(); n += 1
                if n % 200 == 0: print(time.strftime('%H:%M:%S'), n, 'photos', bad, 'failed', flush=True)
                if time.time() > until: break
    print('photos done:', n, 'read', bad, 'failed')
