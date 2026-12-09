#!/usr/bin/env python3
# proxy_test.py — Cita Bot v2.29.2: proxies_decodo.txt (ya koi bhi proxy list) ki proxies CHAL RAHI HAIN YA NAHI, PC / Termux se jaanchne ke liye.
# Sirf Python 3 chahiye (koi pip install nahi). Browser / extension / bot band ho ya chalta ho — ye kuch nahi badalta (sirf apna alag connection kholta hai).
#
#   python proxy_test.py                       # proxies_decodo.txt se 30 random proxies
#   python proxy_test.py -n 100                # 100 random
#   python proxy_test.py --all --threads 32    # SAB 16,000 (PC par ~10-20 min) — chalne wali alag file mein save
#   python proxy_test.py --first 20            # list ki pehli 20 lines
#   python proxy_test.py --range 1000-1100     # lines 1000..1100
#   python proxy_test.py --site                # saath mein ICP site (icp.administracionelectronica.gob.es) bhi check
#   python proxy_test.py --dry-run             # sirf file padho (kitni proxies, format theek?) — network nahi
#   python proxy_test.py other_list.txt -n 10  # koi aur list file
#
# Har proxy ke liye: proxy se CONNECT api.ipify.org:443 -> TLS -> exit IP; (--site) phir ICP site par HEAD.
# Natija: summary + proxy_test_ok.txt (chalne wali, poori lines — user/pass hain, kisi ko share mat karna) + proxy_test_bad.txt.
# Line format (extension jaisa): host:port:user:pass   ya   user:pass@host:port   ya   host:port ;  username mein {rand} => random session.
import argparse, base64, json, os, random, re, socket, ssl, sys, threading, time
from concurrent.futures import ThreadPoolExecutor, as_completed

IP_TARGET = 'api.ipify.org:443'
SITE_TARGET = 'icp.administracionelectronica.gob.es:443'
SITE_PATH = '/icpplus/index.html'


def parse_lines(text):
    out = []
    for lineno, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        m = re.match(r'^(?:[a-z0-9]+://)?([^:@]+):([^@]*)@([^:@/]+):(\d+)/?$', line, re.I)
        if m:
            user, pw, host, port = m.group(1), m.group(2), m.group(3), m.group(4)
        else:
            p = re.sub(r'^[a-z0-9]+://', '', line, flags=re.I).split(':')
            if len(p) < 2:
                continue
            host, port = p[0], p[1]
            user = p[2] if len(p) > 2 else ''
            pw = ':'.join(p[3:]) if len(p) > 3 else ''
        if not host or not port.isdigit():
            continue
        out.append({'n': len(out) + 1, 'host': host, 'port': int(port), 'user': user, 'pass': pw, 'line': line})
    return out


def rand_sess():
    return ''.join(random.choice('abcdefghijklmnopqrstuvwxyz0123456789') for _ in range(8))


def read_headers(sock, limit=65536):
    buf = b''
    while b'\r\n\r\n' not in buf:
        chunk = sock.recv(4096)
        if not chunk:
            raise ConnectionError('proxy ne connection foran band kar diya')
        buf += chunk
        if len(buf) > limit:
            raise ConnectionError('proxy ka jawab bahut lamba / ajeeb')
    head, _, rest = buf.partition(b'\r\n\r\n')
    return head, rest


def tunnel(px, target, timeout):
    """proxy se CONNECT target. (socket, http status) wapas; status != 200 par socket band."""
    host, port = target.rsplit(':', 1)
    s = socket.create_connection((px['host'], px['port']), timeout=timeout)
    s.settimeout(timeout)
    try:
        req = 'CONNECT %s:%s HTTP/1.1\r\nHost: %s:%s\r\nProxy-Connection: keep-alive\r\nUser-Agent: cita-proxy-test\r\n' % (host, port, host, port)
        if px['user'] or px['pass']:
            user = px['user'].replace('{rand}', px['sess'])
            req += 'Proxy-Authorization: Basic %s\r\n' % base64.b64encode(('%s:%s' % (user, px['pass'])).encode()).decode()
        s.sendall((req + '\r\n').encode())
        head, rest = read_headers(s)
        m = re.match(rb'HTTP/\d\.\d\s+(\d+)', head)
        status = int(m.group(1)) if m else 0
        if status != 200:
            s.close()
        return s, status
    except Exception:
        s.close()
        raise


def https_via(px, target, method, path, timeout, ctx):
    s, st = tunnel(px, target, timeout)
    if st != 200:
        raise ProxyStatus(st)
    host = target.rsplit(':', 1)[0]
    t = ctx.wrap_socket(s, server_hostname=host)
    try:
        t.settimeout(timeout)
        t.sendall(('%s %s HTTP/1.0\r\nHost: %s\r\nUser-Agent: cita-proxy-test\r\nAccept: */*\r\n\r\n' % (method, path, host)).encode())
        buf = b''
        while True:
            c = t.recv(8192)
            if not c:
                break
            buf += c
            if len(buf) > 200000:
                break
        head, _, body = buf.partition(b'\r\n\r\n')
        m = re.match(rb'HTTP/\d\.\d\s+(\d+)', head)
        if not m:
            raise ConnectionError('server ne bina jawab ke connection band kar diya')
        return int(m.group(1)), body
    finally:
        try:
            t.close()
        except Exception:
            pass


class ProxyStatus(Exception):
    def __init__(self, status):
        Exception.__init__(self, 'CONNECT %s' % status)
        self.status = status


def explain(e):
    if isinstance(e, ProxyStatus):
        if e.status == 407:
            return 'user/pass reject (407)'
        if e.status == 403:
            return 'proxy ne mana kiya (403 — IP-whitelist / plan?)'
        if e.status in (502, 503, 504):
            return 'proxy gateway kharab (%d)' % e.status
        return 'proxy ne CONNECT mana kiya (%s)' % e.status
    if isinstance(e, socket.timeout) or 'timed out' in str(e).lower():
        return 'timeout'
    if isinstance(e, ConnectionRefusedError):
        return 'connection refused (port band)'
    if isinstance(e, socket.gaierror):
        return 'host ka naam nahi mila (DNS / internet)'
    if isinstance(e, ssl.SSLError):
        return 'TLS error (%s)' % str(e)[:40]
    if isinstance(e, (ConnectionResetError, BrokenPipeError, ConnectionAbortedError)):
        return 'connection reset'
    return (str(e) or e.__class__.__name__)[:60]


def test_one(px0, a):
    px = dict(px0)
    px['sess'] = rand_sess()
    res = {'n': px['n'], 'h': '%s:%d' % (px['host'], px['port']), 'line': px['line'], 'ok': False, 'ms': 0, 'ip': '', 'site': '', 'err': ''}
    ctx = a.ctx
    t0 = time.time()
    try:
        st, body = https_via(px, a.ip_target, 'GET', '/?format=json', a.timeout, ctx)
        res['ms'] = int((time.time() - t0) * 1000)
        try:
            ip = str(json.loads(body.decode('utf-8', 'replace')).get('ip', ''))
        except Exception:
            ip = ''
        if st == 407:
            res['err'] = 'user/pass reject (407)'
        elif not ip or not re.match(r'^[0-9a-f.:]+$', ip, re.I):
            res['err'] = 'jawab mein IP nahi (HTTP %s)' % st
        else:
            res['ok'], res['ip'] = True, ip
    except Exception as e:
        res['ms'] = int((time.time() - t0) * 1000)
        res['err'] = explain(e)
    if res['ok'] and a.site:
        try:
            st, _ = https_via(px, a.site_target, 'HEAD', SITE_PATH, a.timeout, ctx)
            res['site'] = 'ok %s' % st
        except Exception as e:
            res['site'] = 'ERR ' + explain(e)
    return res


def pick(proxies, a):
    if a.range:
        m = re.match(r'^(\d+)-(\d+)$', a.range)
        if not m:
            sys.exit('--range aise likho: 1000-1100')
        lo, hi = int(m.group(1)), int(m.group(2))
        return [p for p in proxies if lo <= p['n'] <= hi], 'lines %d-%d' % (lo, hi)
    if a.all:
        return proxies, 'sab'
    if a.first:
        return proxies[:a.first], 'pehli %d' % a.first
    n = min(a.n, len(proxies))
    rnd = random.Random(a.seed)
    return sorted(rnd.sample(proxies, n), key=lambda p: p['n']), 'random %d' % n


def main():
    ap = argparse.ArgumentParser(description='Proxy list ki proxies chal rahi hain ya nahi — jaanch')
    ap.add_argument('file', nargs='?', help='proxy list (default: proxies_decodo.txt)')
    ap.add_argument('-n', type=int, default=30, help='kitni random proxies (default 30)')
    ap.add_argument('--all', action='store_true', help='sab proxies')
    ap.add_argument('--first', type=int, default=0, help='list ki pehli N')
    ap.add_argument('--range', default='', help='lines A-B (jaise 1000-1100)')
    ap.add_argument('--seed', type=int, default=None, help='random sample ko dohrane ke liye')
    ap.add_argument('--threads', type=int, default=16)
    ap.add_argument('--timeout', type=float, default=8.0, help='har step ka timeout (seconds)')
    ap.add_argument('--site', action='store_true', help='ICP site ko bhi check karo')
    ap.add_argument('--dry-run', action='store_true', help='sirf file padho, network nahi')
    ap.add_argument('--out', default='.', help='proxy_test_ok.txt / proxy_test_bad.txt kahan save hon')
    ap.add_argument('--no-save', action='store_true')
    ap.add_argument('--ip-target', default=IP_TARGET, help=argparse.SUPPRESS)
    ap.add_argument('--site-target', default=SITE_TARGET, help=argparse.SUPPRESS)
    ap.add_argument('--cafile', default='', help=argparse.SUPPRESS)
    a = ap.parse_args()

    here = os.path.dirname(os.path.abspath(__file__))
    path = a.file
    if not path:
        for c in (os.path.join(os.getcwd(), 'proxies_decodo.txt'), os.path.join(here, 'proxies_decodo.txt'), os.path.join(here, '..', 'proxies_decodo.txt')):
            if os.path.exists(c):
                path = c
                break
    if not path or not os.path.exists(path):
        sys.exit('proxy list file nahi mili. Aise chalao:  python proxy_test.py proxies_decodo.txt')
    with open(path, encoding='utf-8-sig') as f:
        proxies = parse_lines(f.read())
    if not proxies:
        sys.exit('file mein koi proxy line nahi (format: host:port:user:pass)')
    hosts = sorted(set(p['host'] for p in proxies))
    print('File: %s — %d proxies (host: %s%s), ports %d..%d' % (os.path.basename(path), len(proxies), ', '.join(hosts[:3]), ' ...' if len(hosts) > 3 else '', min(p['port'] for p in proxies), max(p['port'] for p in proxies)))
    if a.dry_run:
        print('dry-run: file theek padh li gayi (network istemal nahi hua).')
        return 0
    sel, label = pick(proxies, a)
    if not sel:
        sys.exit('is hisse mein koi proxy nahi')
    a.ctx = ssl.create_default_context(cafile=a.cafile or None)
    print('Test: %d proxies (%s) • %d threads • timeout %gs%s' % (len(sel), label, a.threads, a.timeout, ' • ICP site bhi' if a.site else ''))
    results, lock, done = [], threading.Lock(), [0]
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=max(1, a.threads)) as ex:
        futs = [ex.submit(test_one, p, a) for p in sel]
        for f in as_completed(futs):
            r = f.result()
            with lock:
                done[0] += 1
                results.append(r)
                if len(sel) <= 60 or not r['ok'] or done[0] % 100 == 0:
                    print('  [%d/%d] #%d %s  %s' % (done[0], len(sel), r['n'], r['h'], ('OK %.1fs IP %s%s' % (r['ms'] / 1000.0, r['ip'], ('  site: ' + r['site']) if r['site'] else '')) if r['ok'] else ('FAIL ' + r['err'])), flush=True)
    results.sort(key=lambda r: r['n'])
    okr = [r for r in results if r['ok']]
    bad = [r for r in results if not r['ok']]
    print('\n========== SUMMARY ==========')
    print('tested %d | working %d (%d%%) | failed %d | %.0fs' % (len(results), len(okr), round(100.0 * len(okr) / len(results)), len(bad), time.time() - t0))
    if okr:
        ms = [r['ms'] for r in okr]
        print('exit IPs: %d distinct | speed avg %.1fs  min %.1fs  max %.1fs' % (len(set(r['ip'] for r in okr)), sum(ms) / len(ms) / 1000.0, min(ms) / 1000.0, max(ms) / 1000.0))
        if a.site:
            print('ICP site: %d/%d reachable' % (sum(1 for r in okr if r['site'].startswith('ok')), len(okr)))
    if bad:
        errs = {}
        for r in bad:
            errs[r['err']] = errs.get(r['err'], 0) + 1
        print('errors: ' + ' • '.join('%s x%d' % (k, v) for k, v in sorted(errs.items(), key=lambda kv: -kv[1])))
        for r in bad[:10]:
            print('  FAIL #%d %s -> %s' % (r['n'], r['h'], r['err']))
        if len(bad) > 10:
            print('  ... aur %d' % (len(bad) - 10))
    if not a.no_save:
        os.makedirs(a.out, exist_ok=True)
        okp, badp = os.path.join(a.out, 'proxy_test_ok.txt'), os.path.join(a.out, 'proxy_test_bad.txt')
        with open(okp, 'w', encoding='utf-8', newline='\n') as f:
            f.write(''.join(r['line'] + '\n' for r in okr))
        with open(badp, 'w', encoding='utf-8', newline='\n') as f:
            f.write(''.join(r['line'] + '\n' for r in bad))
        print('Saved: %s (%d lines — chalne wali; user/pass hain, share mat karo), %s (%d lines)' % (okp, len(okr), badp, len(bad)))
    return 0 if okr else 1


if __name__ == '__main__':
    sys.exit(main())
