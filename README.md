# OUT — Darts Scorer (PWA)

An offline-first progressive web app for scoring darts. You can install it on Android, iOS and desktop.
It is a static SPA (vanilla JS ES modules, no build step) served by nginx in Docker.

## Features
- **X01**: 301 / 501 / 701 / custom start. In rules: straight, double, master, bull. Out rules: straight, double, master, bull. Matches can be first to N legs, and the starting player rotates each leg. Bust detection follows the out rule. Checkout suggestions are computed for the darts left in the turn.
- **Cricket**: standard, cut-throat or no-score, with an optional round limit.
- **Around the World**: 1–20 with or without a bull finish. Variant: doubles and trebles skip ahead by 2 or 3.
- **Statistics**: shown after every game and in a dashboard per player and across players. They include 3-dart average, per-dart average, first-9 average, checkout % (hits/attempts), highest checkout, best leg, highest turn, 180/140+/100+, win rate, Cricket MPR and ATW hit rate.
- **Undo** without limit: the game in progress survives a page reload. You also get a rematch button, JSON export/import, and the screen stays awake during a game.
- **Languages**: French by default, plus English, Spanish and German. Switch with the `🌐 FR` pill in the top bar, in Settings, or from the in-game menu.
- **Celebrations** for big shots (T20, 180, 100+ checkout, nine-darter, Cricket triples / White Horse…), with a separate, more dramatic winning-shot sequence and synthesised sounds. They can be turned off in Settings and follow the reduced-motion setting. Design: [docs/UX-SPEC.md](docs/UX-SPEC.md).
- **Taunts**: a turn that scores nothing shows a “fail” image with a sound. A dart off the board triggers a wind gust with **OUT TU ES NULL**. You can turn them off in Settings. To use your own media, put `fail.mp3`, `fail1.mp3`, `fail2.mp3`… and `fail.png`, `fail1.png`… (.jpg/.webp/.gif also work) in `public/media/`. One sound and one image are picked at random each time. Without files, a synthesised sound and an emoji are used.
- Big touch keypad. Desktop keyboard: `D`/`T` modifiers, `M` or `0` for a miss, `B` for the bull, `Backspace` to undo.

## Run
```bash
docker compose up -d --build
```
- Desktop: http://localhost:8080. Offline mode and "Install" work because `localhost` is a secure context.
- Phone/tablet on the same Wi-Fi: `https://<PC-LAN-IP>:8443`.
  Browsers only enable the service worker and installation over HTTPS. The container generates a **self-signed** certificate on first start. Put your LAN IP in it:
  ```bash
  CERT_HOSTS=192.168.1.20 docker compose up -d --build
  # if the certificate already exists, regenerate it:
  docker compose down -v && CERT_HOSTS=192.168.1.20 docker compose up -d --build
  ```
  For a clean install on the phone, the certificate must be trusted. Export `/etc/nginx/certs/oche.crt` from the container and install it as a trusted CA on the device. The other option is a local CA such as mkcert, mounted into the `oche-certs` volume. If you skip this step, scoring still works in the browser, but there is no offline mode or installation.
- iOS: Safari → Share → *Add to Home Screen*. Android/desktop Chrome/Edge: use the **Install app** button.

All data stays in the browser's `localStorage` on each device. There is no server-side storage and no account.

## Project layout
```
Dockerfile, docker-compose.yml, docker/   nginx config + self-signed certificate script
public/                                   the web app (copied as is into the image)
  index.html, manifest.json, sw.js        shell, PWA manifest, service worker (offline cache)
  css/app.css                             dark dartboard theme, responsive layout
  js/app.js                               router, views, events
  js/store.js, js/stats.js, js/ui.js      persistence, stats aggregation, UI helpers
  js/i18n.js                              translations (FR default, EN, ES, DE)
  js/celebrate.js, js/fx.js               big-shot detection / effects (particles, banners, WebAudio)
  js/games/{x01,cricket,atw,common}.js    pure game engines (state machines)
tests/*.test.mjs                          node tests/engines.test.mjs && node tests/celebrate.test.mjs
docs/UX-SPEC.md                           language selection & celebration design spec
tools/make_icons.py                       regenerates the PNG icons (no dependency)
```
When you change a file in `public/`, bump `CACHE_VERSION` in `public/sw.js` so installed clients update.

## Share it online (Vercel)
Hosting `public/` on Vercel gives a public HTTPS link that works on every OS: iPhone (Safari → Share → *Add to Home Screen*), Android and desktop (**Install app** button).
`vercel.json` serves `public/` as is: no install, no build, and `sw.js` is never cached. `.vercelignore` keeps the Android, Docker, tests and tools folders out of the upload.
```powershell
npx vercel login          # once, opens the browser
npm run deploy            # production deploy -> https://<project>.vercel.app (the link to share)
npm run deploy:preview    # optional test deploy (Vercel may protect preview URLs behind a login)
```
The first `deploy` asks a few questions: scope = your personal account, project name (for example `oche`), directory = `./`. Keep the detected settings.
For each update: bump `CACHE_VERSION` in `public/sw.js`, then run `npm run deploy` again. Installed apps pick up the new version on their next launch.
The app must stay at the root of its domain (absolute paths `/js/...`, `/sw.js`, `start_url: "/"`), which is the case on `*.vercel.app` or on a custom domain.

## Android APK (Capacitor)
The web files in `public/` are bundled into a native app, so it works offline without any hosting.
Requirements: Node 22, **JDK 21**, Android SDK (platform 35). The project uses Capacitor 7 because Capacitor 8 requires Node 24.
```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npx cap sync android                 # run again after every change in public/
cd android; .\gradlew.bat assembleDebug
# -> android\app\build\outputs\apk\debug\app-debug.apk
```
Release (signed) APK: create a key once with `keytool -genkeypair -v -keystore oche-release.jks -alias oche -keyalg RSA -keysize 2048 -validity 10000`.
Then set `OCHE_KEYSTORE`, `OCHE_KEYSTORE_PASSWORD` and `OCHE_KEY_PASSWORD` in your shell and run `.\gradlew.bat assembleRelease`.
Keep the `.jks` file safe and out of git: every update must be signed with the same key. Increase `versionCode` in `android/app/build.gradle` for each release.
Icons and splash screens: `python tools/make_android_assets.py`.

## Rule notes
- Checkout % = legs won ÷ darts thrown while a one-dart finish was possible (darts at a double for double-out).
- A bust resets the score to what it was at the start of the turn. With double-in, it also cancels the opening if the player opened in that same turn.
- Bull = outer bull (25) or bullseye (50). Master = double or treble.
