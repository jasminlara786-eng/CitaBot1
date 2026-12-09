3-MOBILE RELAY (R + W + M) — SETUP (Roman Urdu)

A) Relay server (Termux) — kisi EK mobile par (R wale par karo to asaan)
   1. pkg update && pkg install python -y
   2. relay.py aur start_relay.sh Termux ke home mein copy karo:
        termux-setup-storage
        cp ~/storage/downloads/relay.py ~/storage/downloads/start_relay.sh ~/
   3. bash start_relay.sh            (token chahiye: bash start_relay.sh 8787 MYTOKEN)
   4. Screen par jo URL aaye (http://192.168.x.x:8787) note karo. Termux band mat karna.

B) Dono mobile EK network par hon (ek ka hotspot ya same Wi-Fi).

C) Extension popup -> "2-Mobile Relay":
   R mobile: ON, role R, URL http://127.0.0.1:8787 (agar Termux isi par hai)
   W mobile: ON, role W, URL http://<R-ka-IP>:8787
   M mobile (doosra waiter): ON, role M, URL http://<R-ka-IP>:8787 (W jaisa). v2.29.5.4: data sirf W par bharo — M par khud copy;
   W START => M usi provincia / tramite ka alag NIE wala profile khud chalata hai.
   Dono par "Test" dabao, phir same profile (NIE/data) dono mein rakho.
   Ab kisi bhi ek mobile par profile START karo — dusra khud ON ho jata hai.

D) Proxy: R par Oxylabs list daalo (pehli IP = Reload proxy #1; office-open confirm 5 baar ho to IP badal jati hai,
   koi error aaye to foran badal jati hai). W par proxy OFF rakho ya apni alag list.

E) Popup ke Telegram test mein "relay: HTTP 404" aaye? (v2.28.7)
   Matlab Termux mein PURANA relay.py chal raha hai (v2.9 wala) — isme Telegram wala "/tg" hai hi nahi.
   Relay jis mobile par chal raha hai (aam taur par R) wahin ye karo:
   1. Check:    grep -c "'/tg'" ~/relay.py        -> 0 aaye to purana, 1 aaye to naya.
   2. Is zip ke termux folder wala relay.py phone ke Downloads mein rakho, phir Termux mein:
        cp ~/storage/downloads/relay.py ~/relay.py
   3. Chalta hua relay band karo (Termux mein Ctrl+C), phir dobara:   bash start_relay.sh 8787 MYTOKEN
   4. W ke popup mein Telegram -> "Test message". "✅ Telegram par bhej diya (Termux relay se)" aana chahiye;
      Termux screen par "TELEGRAM sent ok=True" likha aata hai.
   Note: relay se Telegram tab jata hai jab Termux wala mobile khud api.telegram.org tak pahunch sake. Test pehle seedha raasta
   20 second try karta hai ("direct: timeout (20s)" = is network se Telegram 20 second mein nahi mila), phir relay.

F) W par "relay nahi mila" (v2.29.1)
   Popup ab [ERR_...] code aur wajah likhta hai (TUTORIAL_URDU.txt ka F hissa). Pehle W ke browser mein http://<R-ka-IP>:8787/ping?t=TOKEN kholo —
   {"ok": true, ...} aaye to network theek hai. R ke Termux screen par "W mobile juda (IP ...)" ki line aani chahiye (naya relay.py); "TOKEN GALAT" = dono mein token alag.

G) Proxies ki jaanch — proxy_test.py (v2.29.2)
   Ye Python script bina extension ke bata deti hai ke proxies_decodo.txt ki proxies chal rahi hain ya nahi (Termux mein ya PC par).
   1. proxy_test.py aur proxies_decodo.txt ek hi folder mein rakho (Termux: cp ~/storage/downloads/proxy_test.py ~/storage/downloads/proxies_decodo.txt ~/).
   2. python proxy_test.py -n 30 --site        (30 random + ICP site)      |   python proxy_test.py --all --threads 16     (sab 16,000)
   3. Natija screen par + proxy_test_ok.txt / proxy_test_bad.txt (user/pass hain — share mat karo).
   Koi pip install nahi chahiye. Detail TUTORIAL_URDU.txt ka G hissa.


H) Relay connect nahi hota, sab EK Wi-Fi par (v2.29.5.3)
   1. Termux mein NAYA relay.py chalao — screen par "Is mobile ke network: wlan0=192.168.x.x (WIFI) ..." aata hai. W / M mein wahi wlan0 wali IP likho
      (rmnet / ccmni = mobile data, tun = VPN — ye IP doosre mobile se nahi milti).
   2. W / M ke browser mein http://<IP>:8787/ping — {"ok": true} na aaye: router ka AP / client isolation band (guest Wi-Fi mein ON hota hai),
      mobile data + VPN band, ya Termux wale mobile ka hotspot chala ke W / M ko us par lagao.
   3. Termux: battery optimization OFF + wakelock — screen band hote hi relay ruk jata hai.

I) v2.29.5.4: W / M mein purana IP ho to extension relay khud dhoond leta hai (popup: "🔍 Relay dhoondo"). Sab se pakka raasta:
   Termux wale mobile ka hotspot — W / M usi par (router ki isolation beech mein nahi aati).

Z) v2.29.5.10 — INTERNET RELAY (router W ko R tak na jane de to ye chalao, sirf R mobile par)
   1. Usi folder mein jahan relay.py hai (misal ~/storage/shared/Fonts/termux):
        cd ~/storage/shared/Fonts/termux
        bash start_relay_net.sh 8787 Fahad2024xQ9          (Token kam az kam 8 akshar, teeno par wahi)
   2. Pehli dafa cloudflared khud install hoga. Na ho to:  pkg update -y && pkg install -y cloudflared
   3. Screen: "W / M mobile ke extension mein URL: https://….trycloudflare.com" — ye W aur M mein daalo; R mein http://127.0.0.1:8787
   4. Har restart par URL naya. Termux band mat karna (battery optimization se bahar rakho).
   5. URL na aaye => internet check karo, 1-2 minute baad dobara chalao.

Y) v2.29.5.11 — HAMESHA JUDA (Auto-connect) — ye sab se behtar tareeqa hai
   1. R par:  bash start_relay_net.sh 8787 Fahad2024xQ9     (relay_net.py khud: relay.py + tunnel + announce, kuch gire to dobara)
   2. Teeno extension: Token wahi + "🔄 Auto-connect" ✔ + Save. URL ki zaroorat nahi.
   3. Termux screen par "announce OK" aaye to W / M khud jud jayenge (Wi-Fi seedha ya internet).
