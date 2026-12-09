#!/usr/bin/env python3
# Cita-Bot RELAY v1 — Termux par chalta hai (sirf Python, koi pip install nahi)
# Mobiles ke beech signal: R (reload mobile) -> W (waiter mobile) + M (doosra waiter mobile, v2.29.5.3)
#
# Chalane ka tareeqa:   python relay.py            (port 8787)
#                       python relay.py 8787 MYTOKEN   (optional token — dono mobiles ke popup mein wahi likho)
#
# Endpoints:
#   GET  /ping
#   GET  /state?role=R|W|M          -> last events + kaun online hai
#   GET  /events?since=N&wait=20&role=R|W|M   (long-poll: naya event aate hi foran jawab)
#   POST /event   {"from":"R","type":"R_CONFIRMED",...}
#   POST /reset
#   POST /tg      {"token":"..","chat_id":"..","text":".."}  -> Telegram sendMessage (Termux ke internet se, browser proxy se bahar)
import json, os, socket, sys, threading, time
import urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else int(os.environ.get('CITA_PORT', '8787'))
TG_BASE = os.environ.get('CITA_TG_BASE', 'https://api.telegram.org').rstrip('/')   # sirf testing ke liye badalta hai; asal mein Telegram ka apna address
TOKEN = (sys.argv[2] if len(sys.argv) > 2 else os.environ.get('CITA_TOKEN', '')).strip()

COND = threading.Condition()
EVENTS = []          # [{seq, ts, type, from, ...}]
SEQ = 0
LAST = {}            # type -> event
SEEN = {}            # role -> last time seen (client poll)
ROLES = ('R', 'W', 'M')   # v2.29.5.3: M = doosra waiter (booking) mobile — R ka signal W aur M dono ko


def now_ms():
    return int(time.time() * 1000)


def iface_ips():
    # v2.29.5.3: har network interface ki IPv4 (SIOCGIFCONF ioctl — Android / Termux par bina root chalta hai, "ip addr" wala netlink nahi).
    # Return: [(naam, ip)] — wlan0 = Wi-Fi, ap0 / swlan0 / wlan1 = hotspot, rmnet / ccmni = mobile data, tun = VPN
    out = []
    try:
        import fcntl, struct, array
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        size = 40 if struct.calcsize('P') == 8 else 32
        buf = array.array('B', b'\0' * (size * 64))
        addr, ln = buf.buffer_info()
        n = struct.unpack('iL', fcntl.ioctl(s.fileno(), 0x8912, struct.pack('iL', size * 64, addr)))[0]
        raw = buf.tobytes()
        for i in range(0, n, size):
            name = raw[i:i + 16].split(b'\0', 1)[0].decode(errors='ignore')
            ip = socket.inet_ntoa(raw[i + 20:i + 24])
            if not ip.startswith('127.'):
                out.append((name, ip))
        s.close()
    except Exception:
        pass
    return out


def iface_kind(name):
    n = name.lower()
    if n.startswith(('ap', 'swlan', 'softap')) or n == 'wlan1':
        return 'HOTSPOT'
    if n.startswith('wlan') or n.startswith('wifi'):
        return 'WIFI'
    if n.startswith(('rmnet', 'ccmni', 'pdp', 'v4-rmnet', 'seth', 'clat')):
        return 'MOBILE-DATA'
    if n.startswith(('tun', 'ppp', 'wg')):
        return 'VPN'
    return ''


def lan_ips():
    ips = []
    for name, ip in iface_ips():
        if iface_kind(name) in ('WIFI', 'HOTSPOT') and ip not in ips:
            ips.append(ip)
    if ips:
        return ips
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ips.append(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if not ip.startswith('127.') and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips


LAST_TOKEN_WARN = {}   # ip -> last time (ms) "TOKEN GALAT" line printed (spam na ho)
NOTED = {}             # role -> aakhri contact (ms) jo note_peer ne dekha


def note_peer(role, ip):
    # v2.29.1: R / W pehli dafa (ya 60 s khamoshi ke baad wapas) juden to ek line — Termux screen par dikhta hai ke dusra mobile pahunch raha hai aur uski IP kya hai
    t = now_ms()
    prev = NOTED.get(role)
    NOTED[role] = t
    if prev is None or t - prev > 60000:
        print('[%s] %s mobile juda (IP %s)' % (time.strftime('%H:%M:%S'), role, ip), flush=True)


def warn_token(ip):
    t = now_ms()
    if t - LAST_TOKEN_WARN.get(ip, 0) > 10000:
        LAST_TOKEN_WARN[ip] = t
        print('[%s] TOKEN GALAT — %s ne request bheji par token match nahi hua (dono mobiles mein wahi token likho)' % (time.strftime('%H:%M:%S'), ip), flush=True)


def with_age(ev, t):
    e = dict(ev)
    e['age'] = max(0, t - ev['ts'])
    return e


def peers(t):
    out = {}
    for r in ROLES:
        out[r] = (t - SEEN[r]) if r in SEEN else None
    return out


class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def cip(self):
        # v2.29.5.10: internet relay (Cloudflare tunnel) — request 127.0.0.1 se aati hai, asli mobile IP header mein
        ip = self.client_address[0]
        if ip in ('127.0.0.1', '::1'):
            cf = (self.headers.get('CF-Connecting-IP') or '').strip()
            if cf and len(cf) < 64:
                return cf
        return ip

    def _send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*, X-Token, Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Access-Control-Max-Age', '600')

    def _auth(self, q):
        if not TOKEN:
            return True
        return (self.headers.get('X-Token', '') == TOKEN) or (q.get('t', [''])[0] == TOKEN)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Content-Length', '0')
        self._cors()
        self.end_headers()

    def do_GET(self):
        global SEQ
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if not self._auth(q):
            warn_token(self.cip())
            return self._send(401, {'error': 'token galat'})
        role = (q.get('role', [''])[0] or '').upper()
        if role in ROLES:
            note_peer(role, self.cip())
            SEEN[role] = now_ms()
        if u.path == '/ping':
            return self._send(200, {'ok': True, 'seq': SEQ, 'now': now_ms(), 'peers': peers(now_ms())})
        if u.path == '/state':
            with COND:
                t = now_ms()
                last = {k: with_age(v, t) for k, v in LAST.items()}
                return self._send(200, {'seq': SEQ, 'now': t, 'last': last, 'peers': peers(t)})
        if u.path == '/events':
            try:
                since = int(q.get('since', ['0'])[0])
                wait = min(25.0, float(q.get('wait', ['0'])[0]))
            except ValueError:
                since, wait = 0, 0.0
            with COND:
                if since > SEQ:  # relay restart hua — client ko naya seq de do
                    return self._send(200, {'seq': SEQ, 'events': [], 'reset': True, 'peers': peers(now_ms())})
                if wait > 0 and SEQ <= since:
                    COND.wait_for(lambda: SEQ > since, timeout=wait)
                t = now_ms()
                if role in ROLES:
                    SEEN[role] = t
                evs = [with_age(e, t) for e in EVENTS if e['seq'] > since][-50:]
                return self._send(200, {'seq': SEQ, 'events': evs, 'peers': peers(t)})
        return self._send(404, {'error': 'not found'})

    def do_POST(self):
        global SEQ
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if not self._auth(q):
            warn_token(self.cip())
            return self._send(401, {'error': 'token galat'})
        n = int(self.headers.get('Content-Length', '0') or 0)
        raw = self.rfile.read(n) if n else b'{}'
        try:
            data = json.loads(raw.decode() or '{}')
        except Exception:
            return self._send(400, {'error': 'bad json'})
        if u.path == '/reset':
            with COND:
                EVENTS.clear()
                LAST.clear()
                COND.notify_all()
            return self._send(200, {'ok': True, 'seq': SEQ})
        if u.path == '/tg':
            tok = str(data.get('token', '')).strip()
            chat = str(data.get('chat_id', '')).strip()
            text = str(data.get('text', ''))
            if not tok or not chat or not text:
                return self._send(400, {'ok': False, 'description': 'token/chat_id/text missing'})
            # v3.0.1: parse_mode (HTML) bhi aage bhejo — warna <b>/<code> tags kachche text ki tarah dikhte
            payload = {'chat_id': chat, 'text': text}
            if data.get('parse_mode'):
                payload['parse_mode'] = str(data.get('parse_mode'))
            try:
                req = urllib.request.Request('%s/bot%s/sendMessage' % (TG_BASE, tok),
                                             data=json.dumps(payload).encode(),
                                             headers={'Content-Type': 'application/json'})
                with urllib.request.urlopen(req, timeout=15) as r:
                    body = json.loads(r.read().decode() or '{}')
                print('[%s] TELEGRAM sent ok=%s' % (time.strftime('%H:%M:%S'), body.get('ok')), flush=True)
                return self._send(200, body)
            except urllib.error.HTTPError as e:
                try:
                    body = json.loads(e.read().decode() or '{}')
                except Exception:
                    body = {'ok': False, 'description': 'HTTP %s' % e.code}
                print('[%s] TELEGRAM error: %s' % (time.strftime('%H:%M:%S'), body.get('description')), flush=True)
                return self._send(200, body)
            except Exception as e:
                print('[%s] TELEGRAM exception: %s' % (time.strftime('%H:%M:%S'), e), flush=True)
                return self._send(200, {'ok': False, 'description': str(e)})
        if u.path == '/event':
            typ = str(data.get('type', ''))[:40]
            if not typ:
                return self._send(400, {'error': 'type missing'})
            frm = str(data.get('from', '')).upper()
            if frm in ROLES:
                note_peer(frm, self.cip())
            with COND:
                SEQ += 1
                ev = dict(data)
                ev['seq'] = SEQ
                ev['ts'] = now_ms()
                ev['type'] = typ
                EVENTS.append(ev)
                del EVENTS[:-300]
                LAST[typ] = ev
                COND.notify_all()
            extra = ''
            if typ == 'START':
                extra = ' profile#%s' % data.get('profileIdx')
            print('[%s] #%d %s from %s%s %s' % (time.strftime('%H:%M:%S'), SEQ, typ, data.get('from', '?'), extra,
                                               data.get('reason', '') or ''), flush=True)
            return self._send(200, {'ok': True, 'seq': SEQ})
        return self._send(404, {'error': 'not found'})


def main():
    srv = ThreadingHTTPServer(('0.0.0.0', PORT), H)
    srv.daemon_threads = True
    print('=' * 52)
    print(' CITA-BOT RELAY chal gaya — port %d%s' % (PORT, ' (token ON)' if TOKEN else ''))
    print(' Isi mobile ke extension mein URL:  http://127.0.0.1:%d' % PORT)
    NET = os.environ.get('CITA_NET', '') == '1'   # v2.29.5.10: start_relay_net.sh (internet / Cloudflare tunnel)
    if NET:
        print(' INTERNET RELAY: W / M ka URL neeche tunnel wala https://….trycloudflare.com aayega (Wi-Fi / data koi bhi)')
        print(' Band karne ke liye Ctrl+C')
        print('=' * 52, flush=True)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            print('\nband.')
        return
    ips = lan_ips()
    for ip in ips:
        print(' W / M mobile ke extension mein URL: http://%s:%d' % (ip, PORT))
    allif = iface_ips()
    if allif:   # v2.29.5.3: saare network — galat (mobile data / VPN) IP W / M mein na daali jaye
        print(' Is mobile ke network: ' + ', '.join('%s=%s%s' % (n, ip, (' (' + iface_kind(n) + ')') if iface_kind(n) else '') for n, ip in allif))
        if not any(iface_kind(n) in ('WIFI', 'HOTSPOT') for n, _ in allif):
            print(' !! Wi-Fi / hotspot IP pehchani nahi gayi — ye mobile Wi-Fi par hai? Sab mobile EK Wi-Fi par karo (upar wali IP check kar lo).')
    print(' Kuch na jude to: router mein "AP / client isolation" band, mobile data aur VPN band, Termux ko battery optimization se bahar.')
    if ips:   # v2.29.1: W ke browser mein ye link kholo — {"ok": true ...} aaye to network theek hai
        print(' W / M ke browser mein check karo: http://%s:%d/ping%s   ({"ok": true ...} aana chahiye)' % (ips[0], PORT, ('?t=' + TOKEN) if TOKEN else ''))
    print(' Band karne ke liye Ctrl+C')
    print('=' * 52, flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nband.')


if __name__ == '__main__':
    main()
