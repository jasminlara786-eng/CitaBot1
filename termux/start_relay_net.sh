#!/data/data/com.termux/files/usr/bin/bash
# v2.29.5.11 — HAMESHA JUDA RELAY (Wi-Fi + internet, router ki rukawat se azaad). Sirf R mobile par chalao:
#     bash start_relay_net.sh 8787 MERA-LAMBA-TOKEN
# relay.py isi mobile par chalta hai + Cloudflare ka MUFAT tunnel us ko ek https://xxxx.trycloudflare.com pata deta hai.
#   R (isi mobile) ke extension mein URL:  http://127.0.0.1:8787
#   W / M ke extension mein: Token wahi + "🔄 Auto-connect" ON — URL khud aata hai (Wi-Fi par seedha, warna internet tunnel)
#   Token: teeno mobile par WAHI (kam az kam 8 akshar).

PORT="${1:-8787}"
TOKEN="${2:-$CITA_TOKEN}"
cd "$(dirname "$0")" || exit 1

case "$PORT" in ''|*[!0-9]*) echo "!! Pehla cheez port number hai. Misal: bash start_relay_net.sh 8787 MERA-LAMBA-TOKEN"; exit 1;; esac
if [ -z "$TOKEN" ]; then
  echo "!! Internet relay par TOKEN lazmi hai (warna URL kisi ke haath lage to wo relay chhed sakta hai)."
  echo "   Misal: bash start_relay_net.sh $PORT Fahad2024xQ9"
  exit 1
fi
if [ "${#TOKEN}" -lt 8 ]; then
  echo "!! Token chhota hai (${#TOKEN} akshar). Kam az kam 8 akshar rakho, misal: Fahad2024xQ9"
  exit 1
fi

termux-wake-lock 2>/dev/null   # mobile sleep mein relay / tunnel band na ho

PY=python; command -v python >/dev/null 2>&1 || PY=python3
if ! command -v "$PY" >/dev/null 2>&1; then echo "!! python nahi mila — pehle chalao: pkg install -y python"; exit 1; fi
if ! command -v cloudflared >/dev/null 2>&1; then
  echo ">> cloudflared install ho raha hai (sirf pehli dafa, internet chahiye)..."
  pkg install -y cloudflared || { echo "!! cloudflared install nahi hua. Ye chalao: pkg update -y && pkg install -y cloudflared"; exit 1; }
fi

# v2.29.5.11: relay_net.py sab sambhalta hai — relay.py, tunnel (gire to naya), naya pata announce (W / M Auto-connect khud uthate hain)
exec "$PY" relay_net.py "$PORT" "$TOKEN"
