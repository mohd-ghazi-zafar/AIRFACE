# P2P Decentralized Meet — Architecture Blueprint

A fast, zero-backend, no-redirect video & audio calling web app built on **WebRTC** and **decentralized signaling**. All room logic, media streaming, and adaptive quality control run 100% in the browser.

---

## 1. Core Principles

- **Zero Backend / Zero Database:** No MongoDB, Supabase, or auth servers. Rooms are ephemeral and exist only in memory while peers are connected.
- **No Redirects:** Single-Page App (SPA) using `history.pushState` (or hash routing) so creating or joining a room mounts the call UI in-place.
- **End-to-End Encrypted:** WebRTC mandates **DTLS-SRTP** encryption for all audio, video, and data-channel packets.
- **Low-Network First:** Prioritizes Opus audio with FEC/DTX, VP9/AV1 video, `maintain-framerate` degradation, and automatic audio-only fallback.
- **Supply-Chain Safe:** Pin exact package versions (no `^` or `~`) or vendor the audited signaling code directly into `src/lib/` so no external updates can ever be pushed at runtime.

---

## 2. Tech Stack

| Layer | Choice | Cost |
| :--- | :--- | :--- |
| **Frontend** | React / Svelte / Vanilla JS + Tailwind CSS (Vite) | Free |
| **Media & Data** | Native Browser **WebRTC** (`RTCPeerConnection`) | Free |
| **Signaling / Discovery** | **Trystero** (BitTorrent trackers / Nostr relays / IPFS) — *vendored or pinned* | Free |
| **NAT Traversal (STUN)** | Google Public STUN (`stun:stun.l.google.com:19302`) | Free |
| **Relay Fallback (TURN)** | Optional: Metered.ca free tier or Cloudflare TURN | Free tier |
| **Hosting** | Cloudflare Pages / Vercel / GitHub Pages | Free |

---

## 3. Project Structure

```text
airbase-meet/
├── index.html
├── package.json
└── src/
    ├── main.js                 # App entry & in-place URL routing (no redirects)
    ├── lib/
    │   └── signaling-vendor.js # Vendored/pinned signaling module (no auto-updates)
    ├── state/
    │   └── roomState.js        # Local state: roomCode, peers, mic/cam/screen flags
    ├── network/
    │   ├── signaling.js        # Room join/leave, peer discovery, optional password
    │   ├── webrtc.js           # RTCPeerConnection, STUN/TURN config, track handling
    │   └── qualityMonitor.js   # getStats() loop: Opus FEC, VP9, Simulcast/degradation
    ├── media/
    │   └── devices.js          # getUserMedia, getDisplayMedia, mic/cam toggles
    └── ui/
        ├── Lobby.js            # Create/Join room code UI
        ├── CallGrid.js         # Responsive video tiles + speaking indicator
        └── Controls.js         # Mute, camera, screen share, copy link, leave
```

---

## 4. How the Flow Works

1. **Instant Room Creation (`main.js` + `Lobby.js`):**
   - User clicks **Create Room** → generates a high-entropy 12–16+ character code (e.g., `k9m4-p2x8-q7v1`).
   - `history.pushState` updates the URL in-place (`yoursite.com/k9m4-p2x8-q7v1`) and immediately mounts `CallGrid`.

2. **Decentralized Discovery (`network/signaling.js`):**
   - Connects to public BitTorrent trackers or Nostr relays using the room code (and optional room password).
   - Exchanges WebRTC SDP offers/answers and ICE candidates between peers.

3. **Direct P2P Media (`network/webrtc.js`):**
   - Establishes encrypted DTLS-SRTP streams directly between browsers using STUN (and TURN only if a strict firewall blocks direct P2P).

4. **Low-Network Quality Protection (`network/qualityMonitor.js`):**
   - **Audio Priority:** Uses **Opus** with **FEC** (Forward Error Correction) and **DTX** (Discontinuous Transmission) so voice stays clear down to 16–32 kbps.
   - **Video Codec & Degradation:** Prefers **VP9** (or **AV1**) and sets `degradationPreference: "maintain-framerate"` on `RTCRtpSender` so resolution scales down smoothly instead of freezing.
   - **Auto Audio-Only Fallback:** Polls `RTCPeerConnection.getStats()` every 2–3 seconds; if available bandwidth drops below ~150 kbps, it pauses video tracks to keep audio uninterrupted.

---

## 5. Security Checklist

- **High-Entropy Room Codes:** Always generate 12–16+ random characters to prevent room guessing.
- **Optional Room Password:** Encrypt signaling messages with a shared passphrase so only users with both the code and password can discover each other.
- **No `@latest` CDNs:** Bundle everything statically; vendor or lock dependencies in `package-lock.json`.
- **IP Visibility Note:** Pure P2P exposes peers' public IP addresses to each other (standard for direct WebRTC). Route through a TURN relay if IP privacy is required.
