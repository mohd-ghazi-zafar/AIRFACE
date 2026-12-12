export const MAX_PEERS = 4; // Hard mesh ceiling to protect client CPU & upload bandwidth

const listeners = new Set();

export const state = {
    roomCode: null,
    roomPassword: '',
    inCall: false,
    localStream: null,
    screenStream: null,
    micEnabled: true,
    camEnabled: true,
    isScreenSharing: false,
    audioOnlyFallback: false,
    peers: new Map(), // peerId -> { id, stream, connectionState, stats }
};

export function setState(patch) {
    Object.assign(state, patch);
    notify();
}

export function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function notify() {
    for (const fn of listeners) {
        fn(state);
    }
}

export function resetRoomState() {
    state.peers.clear();
    setState({
        roomCode: null,
        roomPassword: '',
        inCall: false,
        localStream: null,
        screenStream: null,
        micEnabled: true,
        camEnabled: true,
        isScreenSharing: false,
        audioOnlyFallback: false,
    });
}