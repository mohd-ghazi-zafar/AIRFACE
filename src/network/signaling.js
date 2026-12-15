import { createClient } from '@supabase/supabase-js';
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

export async function connectToRoom({ roomCode, turnConfig = null, onPeerJoined, onPeerLeft }) {
    if (activeRoom) {
        await disconnectFromRoom();
    }

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
        throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment.');
    }

    const rtcConfig = await buildRtcConfig(turnConfig);
    const selfId = crypto.randomUUID().slice(0, 8);
    const supabase = createClient(supabaseUrl, supabaseKey);
    const peers = new Map(); // peerId -> { connection: RTCPeerConnection }

    const channel = supabase.channel(`airface:${roomCode}`, {
        config: { broadcast: { self: false } },
    });

    const sendSignal = (event, payload) => {
        channel.send({ type: 'broadcast', event, payload: { ...payload, from: selfId } });
    };

    const getOrCreatePeer = (peerId) => {
        if (peers.has(peerId)) return peers.get(peerId).connection;

        const pc = new RTCPeerConnection(rtcConfig);
        peers.set(peerId, { connection: pc });

        const nextPeers = new Map(state.peers);
        nextPeers.set(peerId, {
            id: peerId,
            stream: null,
            connectionState: 'connecting',
            stats: null,
        });
        setState({ peers: nextPeers });

        if (state.localStream) {
            state.localStream.getTracks().forEach((track) => {
                pc.addTrack(track, state.localStream);
            });
        }

        pc.onicecandidate = (e) => {
            if (e.candidate) {
                sendSignal('ice', { to: peerId, candidate: e.candidate });
            }
        };

        pc.ontrack = (e) => {
            const [stream] = e.streams;
            if (!stream) return;
            const updated = new Map(state.peers);
            const existing = updated.get(peerId) || { id: peerId, connectionState: 'connected', stats: null };
            updated.set(peerId, { ...existing, stream, connectionState: 'connected' });
            setState({ peers: updated });
        };

        pc.onconnectionstatechange = () => {
            updatePeerConnectionState(peerId, pc.connectionState);
        };

        if (onPeerJoined) onPeerJoined(peerId, room);
        return pc;
    };

    channel
        .on('broadcast', { event: 'join' }, async ({ payload }) => {
            const peerId = payload?.from;
            if (!peerId || peerId === selfId || peers.size >= MAX_PEERS - 1) return;
            const pc = getOrCreatePeer(peerId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal('offer', { to: peerId, sdp: pc.localDescription });
        })
        .on('broadcast', { event: 'offer' }, async ({ payload }) => {
            if (payload?.to !== selfId || !payload?.from) return;
            const pc = getOrCreatePeer(payload.from);
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal('answer', { to: payload.from, sdp: pc.localDescription });
        })
        .on('broadcast', { event: 'answer' }, async ({ payload }) => {
            if (payload?.to !== selfId || !payload?.from) return;
            const entry = peers.get(payload.from);
            if (entry) {
                await entry.connection.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            }
        })
        .on('broadcast', { event: 'ice' }, async ({ payload }) => {
            if (payload?.to !== selfId || !payload?.from || !payload?.candidate) return;
            const entry = peers.get(payload.from);
            if (entry) {
                try {
                    await entry.connection.addIceCandidate(new RTCIceCandidate(payload.candidate));
                } catch (_) {
                    // Ignore late/stale ICE candidates
                }
            }
        })
        .on('broadcast', { event: 'leave' }, ({ payload }) => {
            const peerId = payload?.from;
            if (!peerId || !peers.has(peerId)) return;
            peers.get(peerId).connection.close();
            peers.delete(peerId);
            const nextPeers = new Map(state.peers);
            nextPeers.delete(peerId);
            setState({ peers: nextPeers });
            if (onPeerLeft) onPeerLeft(peerId);
        });

    const room = {
        getPeers: () => Object.fromEntries(peers.entries()),
        addStream: async (stream) => {
            for (const { connection: pc } of peers.values()) {
                const senders = pc.getSenders();
                for (const track of stream.getTracks()) {
                    const existing = senders.find((s) => s.track && s.track.kind === track.kind);
                    if (existing) {
                        await existing.replaceTrack(track);
                    } else {
                        pc.addTrack(track, stream);
                    }
                }
            }
        },
        leave: async () => {
            sendSignal('leave', {});
            for (const { connection: pc } of peers.values()) {
                pc.close();
            }
            peers.clear();
            await supabase.removeChannel(channel);
        },
    };

    activeRoom = room;

    channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
            sendSignal('join', {});
        }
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
