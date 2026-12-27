# Mind Activation Studio

A standalone, offline-first mobile Progressive Web App (PWA) for the 10-minute morning mind activation protocol — flip your "On Switch."

## Features

- **5-Stage Morning Protocol**: Kinetic State Shift, Autonomic Breath Calibration, Panoramic Visual Widening (with fullscreen Zen Mode), Oculomotor Narrowing, and Cognitive Ignition (with a 2-minute Brain Dump sprint).
- **100% Offline-Ready**: Zero external CDN dependencies; all assets are precached by the service worker (`sw.js`).
- **GitHub Pages Ready**: All asset, manifest, and service worker paths are relative (`./`), so it works seamlessly at a repository subpath (e.g., `https://<username>.github.io/<repo>/`).
- **Mobile-First Experience**: Drift-free wall-clock timers, Web Audio chimes, haptic feedback, Screen Wake Lock, daily `localStorage` persistence with streak tracking, touch-swipe navigation, and native sharing.

## Install on Your Phone

Open the hosted HTTPS URL on your phone:

- **iPhone (Safari)**: Tap the **Share** button → **Add to Home Screen** → **Add** (or tap the install button in the app's top bar for the in-app guide).
- **Android (Chrome)**: Tap the install button in the app's top bar, or open the browser menu (⋮) → **Install app**.

## Local Preview

```powershell
python -m http.server 8080
```

Then visit `http://localhost:8080`.
