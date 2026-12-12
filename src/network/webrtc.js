import { getActiveRoom, updatePeerConnectionState } from './signaling.js';

export function bindPeerConnectionWatchers(room) {
    if (!room || typeof room.getPeers !== 'function') return;

    const peersMap = room.getPeers();
    for (const [peerId, peerInfo] of Object.entries(peersMap)) {
        const pc = peerInfo?.connection;
        if (!pc || pc._airFaceBound) continue;
        pc._airFaceBound = true;

        pc.addEventListener('connectionstatechange', () => {
            updatePeerConnectionState(peerId, pc.connectionState);
        });

        applyCodecAndDegradationPreferences(pc);
    }
}

export async function applyCodecAndDegradationPreferences(pc) {
    if (!pc || typeof pc.getTransceivers !== 'function') return;

    for (const transceiver of pc.getTransceivers()) {
        const sender = transceiver.sender;
        if (!sender || !sender.track) continue;

        if (sender.track.kind === 'video') {
            try {
                const params = sender.getParameters();
                params.degradationPreference = 'maintain-framerate';
                if (Array.isArray(params.encodings) && params.encodings.length > 0) {
                    params.encodings[0].maxBitrate = 900_000;
                }
                await sender.setParameters(params);
            } catch (e) {
                console.warn('[AirFace] Could not apply video sender parameters:', e);
            }

            if (typeof RTCRtpSender.getCapabilities === 'function') {
                const caps = RTCRtpSender.getCapabilities('video');
                if (caps?.codecs?.length) {
                    const preferred = caps.codecs.filter((c) => /vp9|av1|vp8/i.test(c.mimeType));
                    if (preferred.length > 0 && typeof transceiver.setCodecPreferences === 'function') {
                        try {
                            transceiver.setCodecPreferences(preferred);
                        } catch (_) {
                            // Browser may reject codec preference reorder; ignore safely
                        }
                    }
                }
            }
        }
    }
}

export async function pushStreamToRoom(stream) {
    const room = getActiveRoom();
    if (!room || !stream) return;
    await room.addStream(stream);
    bindPeerConnectionWatchers(room);
}