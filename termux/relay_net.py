#!/usr/bin/env python3
# Cita-Bot RELAY NET v2.29.5.11 — "hamesha juda" system (sirf R mobile par, Termux). Koi pip install nahi.
#
#   python relay_net.py 8787 MERA-LAMBA-TOKEN      (start_relay_net.sh yahi chalata hai)
#
# Ye 3 kaam khud karta hai aur chalta rehta hai:
#  1) relay.py chalata hai (band ho jaye to dobara)
#  2) Cloudflare ka mufat tunnel (cloudflared) — internet par https://….trycloudflare.com pata. Gir jaye / pata kaam na kare => naya tunnel
#  3) Har naya pata + is mobile ki Wi-Fi IP "announce" karta hai (ntfy.sh, token se bana khufiya topic, HMAC sign).
#     W / M ka extension (Auto-connect ON) wahan se khud naya pata utha leta hai: Wi-Fi par seedha raasta chale to wo (tez), warna internet wala.
#     => URL copy karne ki zaroorat nahi, router jo bhi kare teeno mobile jude rehte hain.
import hashlib, hmac, json, os, re, signal, subprocess, sys, threading, time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else int(os.environ.get('CITA_PORT', '8787'))
TOKEN = (sys.argv[2] if len(sys.argv) > 2 else os.environ.get('CITA_TOKEN', '')).strip()
DISC = os.environ.get('CITA_DISC_BASE', 'https://ntfy.sh').rstrip('/')      # sirf testing ke liye badalta hai
CF_BIN = os.environ.get('CITA_CLOUDFLARED', 'cloudflared')
ANNOUNCE_EVERY = int(os.environ.get('CITA_ANNOUNCE_S', '1200'))             # 20 min (ntfy 12 ghante tak yaad rakhta hai)
HEALTH_EVERY = int(os.environ.get('CITA_HEALTH_S', '60'))
URL_RE = re.compile(r'https://[a-z0-9-]+\.trycloudflare\.com')

STATE = {'tun': '', 'tun_at': 0, 'lan': [], 'stop': False, 'cf': None, 'relay': None, 'ann_ok': 0, 'ann_try': 0, 'ann_err': ''}
LOCK = threading.Lock()


def log(msg):
    print('[%s] NET %s' % (time.strftime('%H:%M:%S'), msg), flush=True)


def topic():
    # extension (relay.js rlDiscTopic) bilkul yahi banata hai
    return 'cb' + hashlib.sha256(('citabot-relay:' + TOKEN).encode()).hexdigest()[:24]


def sign(tun, lan, port, ts):
    msg = '%s|%s|%d|%d' % (tun, ','.join(lan), port, ts)
    return hmac.new(TOKEN.encode(), msg.encode(), hashlib.sha256).hexdigest()


def get_lan():
    if os.environ.get('CITA_TEST_LAN') is not None:     # sirf testing
        return [x for x in os.environ['CITA_TEST_LAN'].split(',') if x]
    try:
        sys.path.insert(0, HERE)
        import relay as _r     # relay.py ka main() import par nahi chalta
        return list(_r.lan_ips())[:4]
    except Exception:
        return []


def http(url, data=None, timeout=10):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': 'citabot-relay', 'Cache-Control': 'no-cache'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read()


def announce(why=''):
    with LOCK:
        tun, lan = STATE['tun'], list(STATE['lan'])
    ts = int(time.time() * 1000)
    STATE['ann_try'] = time.time()
    body = {'v': 1, 'tun': tun, 'lan': lan, 'port': PORT, 'ts': ts, 'sig': sign(tun, lan, PORT, ts)}
    try:
        st, _ = http(DISC + '/' + topic(), json.dumps(body).encode(), 12)
        STATE['ann_ok'] = time.time(); STATE['ann_err'] = ''
        log('announce OK%s — W / M (Auto-connect) khud jud jayenge: %s%s' % ((' (' + why + ')') if why else '', tun or '(tunnel abhi nahi)', (' + Wi-Fi ' + ', '.join(lan)) if lan else ''))
        return True
    except Exception as e:
        STATE['ann_err'] = str(e)
        log('announce FAIL (%s) — 30 s baad dobara. Tab tak W / M mein URL khud daal sakte ho: %s' % (e, tun or '-'))
        return False


def run_relay():
    env = dict(os.environ, CITA_NET='1')
    while not STATE['stop']:
        p = subprocess.Popen([sys.executable, os.path.join(HERE, 'relay.py'), str(PORT), TOKEN], env=env)
        STATE['relay'] = p
        rc = p.wait()
        if STATE['stop']:
            return
        log('relay.py band ho gaya (code %s) — 3 s mein dobara chala raha hoon' % rc)
        time.sleep(3)


def run_tunnel():
    delay = 2      # v2.29.5.25: tunnel gire to 2 s mein naya (pehle 5 s)
    while not STATE['stop']:
        try:
            p = subprocess.Popen([CF_BIN, 'tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', 'http://127.0.0.1:%d' % PORT],
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        except FileNotFoundError:
            log('cloudflared nahi mila — chalao: pkg install -y cloudflared   (sirf Wi-Fi wala raasta announce hoga)')
            announce('sirf Wi-Fi')
            return
        STATE['cf'] = p
        started = time.time()
        tail = []
        for line in p.stdout:
            tail = (tail + [line.rstrip()])[-8:]
            m = URL_RE.search(line)
            if m and not m.group(0).startswith('https://api.'):
                url = m.group(0)
                with LOCK:
                    STATE['tun'] = url; STATE['tun_at'] = time.time()
                print('=' * 52)
                print(' TUNNEL TAYAR:  ' + url)
                print(' W / M mein "🔄 Auto-connect" ON ho to kuch nahi karna — khud jud jayenge.')
                print(' (Auto OFF ho to ye URL W / M mein daalo.)  R ka URL: http://127.0.0.1:%d' % PORT)
                print('=' * 52, flush=True)
                announce('naya tunnel')
                delay = 2
        p.wait()
        if STATE['stop']:
            return
        with LOCK:
            STATE['tun'] = ''
        log('tunnel band ho gaya (internet gaya?) — %d s mein naya tunnel. Aakhri log: %s' % (delay, ' | '.join(tail[-3:])))
        time.sleep(delay)
        if time.time() - started < 60:
            delay = min(delay * 2, 60)


def watchdog():
    # Wi-Fi IP badli => announce; har 20 min announce; fail => 30 s baad dobara; tunnel ka pata bahar se kaam na kare (3 dafa) => naya tunnel
    t0 = time.time(); bad = 0; last_h = 0
    while not STATE['stop']:
        time.sleep(5)
        now = time.time()
        lan = get_lan()
        with LOCK:
            changed = lan != STATE['lan']
            if changed:
                STATE['lan'] = lan
        retry_ok = now - STATE['ann_try'] > 30
        if changed:
            announce('Wi-Fi IP badli')
        elif not STATE['ann_ok'] and now - t0 > 25 and retry_ok:
            announce('tunnel ka intezar — abhi sirf Wi-Fi')
        elif STATE['ann_ok'] and now - STATE['ann_ok'] > ANNOUNCE_EVERY and retry_ok:
            announce('')
        elif STATE['ann_err'] and retry_ok:
            announce('dobara')
        tun = STATE['tun']
        if tun and now - STATE['tun_at'] > 45 and now - last_h > HEALTH_EVERY:
            last_h = now
            try:
                st, raw = http(tun + '/ping?t=' + TOKEN, None, 15)
                ok = st == 200 and json.loads(raw.decode('utf-8', 'replace')).get('ok') is True
            except Exception:
                ok = False
            bad = 0 if ok else bad + 1
            if bad:
                log('tunnel bahar se jawab nahi de raha (%d/3)' % bad)
            if bad >= 3:
                bad = 0
                log('tunnel kharab — naya bana raha hoon (naya pata khud announce hoga)')
                try:
                    STATE['cf'].terminate()
                except Exception:
                    pass


def stop(*_):
    STATE['stop'] = True
    for k in ('cf', 'relay'):
        try:
            STATE[k] and STATE[k].terminate()
        except Exception:
            pass
    print('\nband.', flush=True)
    os._exit(0)


def main():
    if len(TOKEN) < 8:
        print('!! Token lazmi (kam az kam 8 akshar). Misal: python relay_net.py %d Fahad2024xQ9' % PORT)
        sys.exit(1)
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    STATE['lan'] = get_lan()
    print('=' * 52)
    print(' CITA-BOT RELAY NET — "hamesha juda" (port %d)' % PORT)
    print(' R (isi mobile) ka URL: http://127.0.0.1:%d   Token: %s' % (PORT, TOKEN))
    print(' W / M: Token wahi + "🔄 Auto-connect" ON => URL khud aayega (Wi-Fi ya internet)')
    print(' Is mobile ki Wi-Fi IP: %s' % (', '.join(STATE['lan']) or 'nahi mili'))
    print('=' * 52, flush=True)
    threading.Thread(target=run_relay, daemon=True).start()
    time.sleep(1)
    threading.Thread(target=run_tunnel, daemon=True).start()
    threading.Thread(target=watchdog, daemon=True).start()
    while True:
        time.sleep(3600)


if __name__ == '__main__':
    main()
