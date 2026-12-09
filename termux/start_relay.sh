#!/data/data/com.termux/files/usr/bin/bash
# Termux (sirf R mobile par):   bash start_relay.sh 8787 Fahad2024xQ9
# v2.29.5.14: Token 8+ akshar ho to KHUD "hamesha juda" mode (start_relay_net.sh): Wi-Fi + internet tunnel + Auto-connect announce.
#             Router W / M ko R tak na jane de (ERR_ADDRESS_UNREACHABLE) tab bhi teeno jude rehte hain.
#             Token na ho / 8 se chhota ho => purana sirf-Wi-Fi relay (aur saaf bata deta hai kya karna hai).
cd "$(dirname "$0")" || exit 1
PORT="${1:-8787}"
TOKEN="${2:-$CITA_TOKEN}"
if [ "${#TOKEN}" -ge 8 ] && [ -f start_relay_net.sh ] && [ "$CITA_LAN_ONLY" != "1" ]; then
  exec bash start_relay_net.sh "$PORT" "$TOKEN"
fi
echo "===================================================="
echo " !! SIRF Wi-Fi wala relay chal raha hai (token '${TOKEN}' ${#TOKEN} akshar — 8 se kam)."
echo "    Router W / M ko is mobile tak nahi jane deta to W / M NAHI judenge."
echo "    Hamesha juda (internet) ke liye: Ctrl+C, phir:"
echo "        bash start_relay.sh $PORT Fahad2024xQ9"
echo "    aur TEENO mobile ke extension mein Token = Fahad2024xQ9 + 🔄 Auto-connect ✔ + Save."
echo "===================================================="
termux-wake-lock 2>/dev/null   # mobile sleep mein relay band na ho
exec python relay.py "$PORT" "$TOKEN"
