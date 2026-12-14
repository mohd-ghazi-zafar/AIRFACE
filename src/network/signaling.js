import { joinRoom } from '../lib/trystero/supabase.js';
import { MAX_PEERS, state, setState } from '../state/roomState.js';
import { updatePeerStatsBadge } from '../ui/CallGrid.js';

let activeRoom = null;

async function buildRtcConfig(turnConfig = null) {
    let iceServers = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.relay.metered.ca:80' },
        {
            urls: 'turn:global.relay.metered.ca:80',
            username: 'ec7e97d176b1851afe69f1f9',
            credential: '54JJrUMXSrz7LKkK',
        },
        {
            urls: 'turn:global.relay.metered.ca:443',
            username: 'ec7e97d176b1851afe69f1f9',
            credential: '54JJrUMXSrz7LKkK',
        },
        {
            urls: 'turns:global.relay.metered.ca:443?transport=tcp',
            username: 'ec7e97d176b1851afe69f1f9',
            credential: '54JJrUMXSrz7LKkK',
        },
    ];

    try {
        const res = await fetch('https://airface.metered.live/api/v1/turn/credentials?apiKey=bcffd8e6e09e1627ab250cf505bc875dd11e');
        if (res.ok) {
            const dynamicServers = await res.json();
            if (Array.isArray(dynamicServers) && dynamicServers.length > 0) {
                iceServers = [{ urls: 'stun:stun.l.google.com:19302' }, ...dynamicServers];
            }
        }
    } catch (_) {
        // Fall back to static iceServers
    }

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

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
        throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment.');
    }

    const config = {
        appId: supabaseUrl,
        supabaseKey,
        password: password || undefined,
        maxUsers: MAX_PEERS,
        rtcConfig: await buildRtcConfig(turnConfig),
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