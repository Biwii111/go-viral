# GO VIRAL — Companion Subscriber Tracker

Mobile-first real-time web companion for the **Go Viral** board game (3–6 players).

## Quick Start (4G / 5G / Any Wi-Fi — Recommended)

```bash
cd "go-viral"
npm run share
```

This starts the server **and** opens a public `https://....trycloudflare.com` tunnel automatically (works even on restricted campus/school Wi-Fi or 4G/5G). Even if you open **http://localhost:3456** on your Mac, the in-app **QR Code** automatically uses the public HTTPS link!

## Local-Only Start (Home Wi-Fi)

```bash
cd "go-viral"
npm start
```

## Deploying Online (4G / 5G Anywhere)

Because `go-viral` uses **zero external npm dependencies** (pure Node.js >= 18 + native browser EventSource/HTML5), you can deploy this folder for free on **Render**, **Railway**, or **Fly.io**:

- **Root Directory**: `go-viral`
- **Build Command**: *(leave empty)*
- **Start Command**: `node server.js`

Once deployed, scanning the QR code works across any 4G/5G/Wi-Fi connection with zero app installation.

## Adding Final Character Illustrations

Open `public/app.js` and update the `image` property in the `CHARACTERS` array:

```js
{
  id: 'fitness',
  name: 'Fitness',
  image: '/assets/characters/fitness.png', // replaces placeholder automatically
  ...
}
```
