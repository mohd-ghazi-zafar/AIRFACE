import { joinRoom } from '../lib/trystero/index.js';
import { MAX_PEERS, state, setState } from '../state/roomState.js';
import { updatePeerStatsBadge } from '../ui/CallGrid.js';

let activeRoom = null;

function buildRtcConfig(turnConfig = null) {
    const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];

    if (turnConfig && turnConfig.urls) {
        iceServers.push({
            urls: turnConfig.urls,
            ...(turnConfig.username ? { username: turnConfig.username } : {}),
            ...(turnConfig.credential ? { credential: turnConfig.credential } : {}),
        });
    }

    return { iceServers };
}

export async function connectToRoom({ roomCode, password = '', turnConfig = null, onPeerJoined, onPeerLeft }) {
    if (activeRoom) {
        await disconnectFromRoom();
    }

    const config = {
        appId: 'air-face.p2p.meet',
        password: password || undefined,
        maxUsers: MAX_PEERS,
        rtcConfig: buildRtcConfig(turnConfig),
        relayUrls: [
            'wss://relay.damus.io',
            'wss://nos.lol',
            'wss://relay.snort.social',
            'wss://nostr.oxtr.dev',
        ],
    };

    const room = joinRoom(config, roomCode);
    activeRoom = room;

    room.onError((err) => {
        console.warn('[AirFace] Room error:', err);
    });

    room.onPeerJoin((peerId) => {
        const nextPeers = new Map(state.peers);
        nextPeers.set(peerId, {
            id: peerId,
            stream: null,
            connectionState: 'connecting',
            stats: null,
        });
        setState({ peers: nextPeers });

        if (state.localStream) {
            room.addStream(state.localStream).catch((e) => console.warn('[AirFace] addStream failed:', e));
        }

        if (onPeerJoined) onPeerJoined(peerId, room);
    });

    room.onPeerLeave((peerId) => {
        const nextPeers = new Map(state.peers);
        nextPeers.delete(peerId);
        setState({ peers: nextPeers });
        if (onPeerLeft) onPeerLeft(peerId);
    });

    room.onPeerStream((stream, peerId) => {
        const nextPeers = new Map(state.peers);
        const existing = nextPeers.get(peerId) || { id: peerId, connectionState: 'connected', stats: null };
        nextPeers.set(peerId, { ...existing, stream, connectionState: 'connected' });
        setState({ peers: nextPeers });
    });

    return room;
}

export function getActiveRoom() {
    return activeRoom;
}

export async function disconnectFromRoom() {
    if (!activeRoom) return;
    const roomToClose = activeRoom;
    activeRoom = null;
    try {
        await roomToClose.leave();
    } catch (e) {
        console.warn('[AirFace] Clean leave warning:', e);
    }
}

export function updatePeerConnectionState(peerId, connectionState) {
    if (!state.peers.has(peerId)) return;
    const nextPeers = new Map(state.peers);
    const current = nextPeers.get(peerId);

    if (connectionState === 'failed' || connectionState === 'closed') {
        nextPeers.delete(peerId);
    } else {
        nextPeers.set(peerId, { ...current, connectionState });
    }
    setState({ peers: nextPeers });
}

export function updatePeerStats(peerId, stats) {
    if (!state.peers.has(peerId)) return;
    const current = state.peers.get(peerId);
    current.stats = stats;
    updatePeerStatsBadge(peerId, stats);
}