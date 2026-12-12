import { state, setState } from '../state/roomState.js';
import { getActiveRoom, updatePeerStats } from './signaling.js';

const POLL_INTERVAL_MS = 2500;
const LOW_BANDWIDTH_KBPS = 150;
const RECOVERY_BANDWIDTH_KBPS = 320;
const CONSECUTIVE_LOW_SAMPLES_TO_FALLBACK = 2;

let monitorTimer = null;
const previousSamples = new Map(); // peerId -> { timestamp, bytesSent, bytesReceived, packetsLost }
let lowBandwidthStreak = 0;

function computePeerMetrics(peerId, report) {
    let bytesSent = 0;
    let bytesReceived = 0;
    let packetsLost = 0;
    let availableOutgoingBitrateBps = null;
    let currentRoundTripTimeMs = null;

    report.forEach((entry) => {
        if (entry.type === 'outbound-rtp' && (entry.kind === 'video' || entry.kind === 'audio')) {
            bytesSent += entry.bytesSent || 0;
        }
        if (entry.type === 'inbound-rtp' && (entry.kind === 'video' || entry.kind === 'audio')) {
            bytesReceived += entry.bytesReceived || 0;
            packetsLost += entry.packetsLost || 0;
        }
        if (entry.type === 'candidate-pair' && entry.nominated && entry.state === 'succeeded') {
            if (typeof entry.availableOutgoingBitrate === 'number') {
                availableOutgoingBitrateBps = entry.availableOutgoingBitrate;
            }
            if (typeof entry.currentRoundTripTime === 'number') {
                currentRoundTripTimeMs = Math.round(entry.currentRoundTripTime * 1000);
            }
        }
    });

    const now = performance.now();
    const prev = previousSamples.get(peerId);
    previousSamples.set(peerId, { timestamp: now, bytesSent, bytesReceived, packetsLost });

    if (!prev) {
        return {
            sendKbps: 0,
            recvKbps: 0,
            availKbps: availableOutgoingBitrateBps ? Math.round(availableOutgoingBitrateBps / 1000) : null,
            packetLossDelta: 0,
            rttMs: currentRoundTripTimeMs,
        };
    }

    const dtSec = Math.max((now - prev.timestamp) / 1000, 0.25);
    const sendKbps = Math.max(0, Math.round(((bytesSent - prev.bytesSent) * 8) / 1000 / dtSec));
    const recvKbps = Math.max(0, Math.round(((bytesReceived - prev.bytesReceived) * 8) / 1000 / dtSec));
    const packetLossDelta = Math.max(0, packetsLost - prev.packetsLost);
    const availKbps = availableOutgoingBitrateBps ? Math.round(availableOutgoingBitrateBps / 1000) : sendKbps;

    return {
        sendKbps,
        recvKbps,
        availKbps,
        packetLossDelta,
        rttMs: currentRoundTripTimeMs,
    };
}

function handleBandwidthPolicy(worstAvailKbps) {
    if (worstAvailKbps === null || worstAvailKbps === undefined) return;

    if (worstAvailKbps < LOW_BANDWIDTH_KBPS) {
        lowBandwidthStreak += 1;
        if (lowBandwidthStreak >= CONSECUTIVE_LOW_SAMPLES_TO_FALLBACK && !state.audioOnlyFallback && state.localStream) {
            state.localStream.getVideoTracks().forEach((track) => {
                track.enabled = false;
            });
            setState({ camEnabled: false, audioOnlyFallback: true });
            console.info(`[AirFace] Bandwidth at ${worstAvailKbps} kbps — switched to audio-only fallback.`);
        }
    } else if (worstAvailKbps >= RECOVERY_BANDWIDTH_KBPS) {
        lowBandwidthStreak = 0;
        if (state.audioOnlyFallback && state.localStream) {
            const videoTracks = state.localStream.getVideoTracks();
            if (videoTracks.length > 0) {
                videoTracks.forEach((track) => {
                    track.enabled = true;
                });
                setState({ camEnabled: true, audioOnlyFallback: false });
                console.info(`[AirFace] Bandwidth recovered (${worstAvailKbps} kbps) — restored video.`);
            }
        }
    } else {
        lowBandwidthStreak = Math.max(0, lowBandwidthStreak - 1);
    }
}

export function startQualityMonitor() {
    stopQualityMonitor();

    monitorTimer = window.setInterval(async () => {
        const room = getActiveRoom();
        if (!room || typeof room.getPeers !== 'function' || !state.inCall) return;

        const peersMap = room.getPeers();
        let lowestAvailKbps = null;

        for (const [peerId, peerInfo] of Object.entries(peersMap)) {
            const pc = peerInfo?.connection;
            if (!pc || typeof pc.getStats !== 'function') continue;

            try {
                const report = await pc.getStats();
                const metrics = computePeerMetrics(peerId, report);
                updatePeerStats(peerId, metrics);

                if (metrics.availKbps > 0) {
                    lowestAvailKbps = lowestAvailKbps === null ? metrics.availKbps : Math.min(lowestAvailKbps, metrics.availKbps);
                }
            } catch (e) {
                console.warn('[AirFace] Stats collection skipped for peer:', peerId, e);
            }
        }

        handleBandwidthPolicy(lowestAvailKbps);
    }, POLL_INTERVAL_MS);
}

export function stopQualityMonitor() {
    if (monitorTimer !== null) {
        clearInterval(monitorTimer);
        monitorTimer = null;
    }
    previousSamples.clear();
    lowBandwidthStreak = 0;
}