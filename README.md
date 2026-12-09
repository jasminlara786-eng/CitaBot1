# Cita Bot (Android)

Native Kotlin & Jetpack Compose Android application rewritten from the `CitaBot1` browser extension and Termux relay companion.

## Features Preserved
- **4 × 8 Multi-Profile Management (`Perfiles`)**: Supports 4 people (`Fahad`, `Tayyab`, `Adnan`, `Waqar`) with 8 profile slots each (32 total), all 52 Spanish provinces, categorized trámites (`Policía`, `Extranjería`, `Regularización`), province-scoped Step 2 offices, Step 7 office/Cualquier selection, `Sin Cl@ve` / `Con Cl@ve` (`PIN`, `Permanente`, `Certificado/eIdentifier`), Smart Paste for NIE/DNI/Passport & name extraction, date range pickers (`Libre` & `Cita`), and customizable timing delays.
- **In-App Automation WebView (`Bot Web`)**: Interactive WebView loading `icp.administracionelectronica.gob.es` wired to a native `@JavascriptInterface` bridge for portal DOM automation, 2Captcha solving, HTTP/WAF error handling, explicit SSL consent prompts, TTS voice alerts, Android notifications, and scoped `Downloads/CitaBot` PNG confirmation screenshots.
- **Proxy Manager (`Proxy`)**: Oxylabs/HTTP proxy parser with `{rand}` session support, Home vs Booking IP split, 5-use daily cap, WebView `ProxyController` override + HTTP auth credentials, IP rotation, and live batch testing (IP + portal check).
- **3-Mobile Relay & Global Settings (`Relay & Ajustes`)**: HTTP long-poll client (`R`, `W`, `M`), LAN subnet scanner, `ntfy.sh` Auto-Connect discovery, optional built-in local Relay Server (port `8787`) for role `R`, learned `R-Marks` open-second scheduling, PKT reload seconds, Step 7 auto-reload & auto-confirm toggles, time-of-day filters, and Telegram HTML + Cita Card PNG notifications.

## Tech Stack
- Kotlin, Jetpack Compose, Material Design 3, Navigation Compose
- DataStore Preferences + `kotlinx.serialization`
- OkHttp + `androidx.webkit` (`ProxyController`)
- Android Gradle Plugin 9.1.1 / Gradle Kotlin DSL (`compileSdk = 36`, `minSdk = 26`)
