import { state, setState, subscribe, resetRoomState } from './state/roomState.js';
import {
    acquireLocalMedia,
    toggleMicrophone,
    toggleCamera,
    startScreenShare,
    stopScreenShare,
    stopAllMedia,
} from './media/devices.js';
import { connectToRoom, disconnectFromRoom } from './network/signaling.js';
import { bindPeerConnectionWatchers, pushStreamToRoom } from './network/webrtc.js';
import { startQualityMonitor, stopQualityMonitor } from './network/qualityMonitor.js';
import { renderLobby } from './ui/Lobby.js';
import { renderCallGrid } from './ui/CallGrid.js';
import { renderControls } from './ui/Controls.js';

const appRoot = document.getElementById('app');

export function generateRoomCode(length = 12) {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < length; i++) {
        out += alphabet[bytes[i] % alphabet.length];
        if ((i + 1) % 4 === 0 && i + 1 < length) out += '-';
    }
    return out;
}

function getRoomCodeFromUrl() {
    const cleaned = window.location.pathname.replace(/^\/+|\/+$/g, '');
    if (!cleaned) return '';
    return cleaned.split('/')[0].replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function setUrlRoomCode(roomCode) {
    const targetPath = roomCode ? `/${encodeURIComponent(roomCode)}` : '/';
    if (window.location.pathname !== targetPath) {
        window.history.pushState({ roomCode }, '', targetPath);
    }
}

async function handleJoinRoom({ roomCode, password, turnConfig }) {
    const localStream = await acquireLocalMedia();
    setState({ roomCode, roomPassword: password, inCall: true });
    setUrlRoomCode(roomCode);

    await connectToRoom({
        roomCode,
        password,
        turnConfig,
        onPeerJoined: (_peerId, room) => {
            bindPeerConnectionWatchers(room);
        },
    });

    if (localStream) {
        await pushStreamToRoom(localStream);
    }

    startQualityMonitor();
}

async function handleLeaveRoom({ updateUrl = true } = {}) {
    stopQualityMonitor();
    await disconnectFromRoom();
    stopAllMedia();
    resetRoomState();
    if (updateUrl) {
        setUrlRoomCode('');
    }
}

const controlHandlers = {
    onToggleMic: () => {
        toggleMicrophone();
    },
    onToggleCam: async () => {
        const enabled = toggleCamera();
        if (enabled && state.localStream) {
            await pushStreamToRoom(state.localStream);
        }
    },
    onToggleScreen: async () => {
        if (state.isScreenSharing) {
            stopScreenShare();
            if (state.localStream) {
                await pushStreamToRoom(state.localStream);
            }
            return;
        }

        try {
            const screenTrack = await startScreenShare(async () => {
                if (state.localStream) {
                    await pushStreamToRoom(state.localStream);
                }
            });
            const screenOnlyStream = new MediaStream([
                screenTrack,
                ...(state.localStream ? state.localStream.getAudioTracks() : []),
            ]);
            await pushStreamToRoom(screenOnlyStream);
        } catch (e) {
            console.warn('[AirFace] Screen share cancelled or failed:', e);
        }
    },
    onLeave: async () => {
        await handleLeaveRoom({ updateUrl: true });
    },
};

function renderApp() {
    appRoot.innerHTML = '';

    if (!state.inCall) {
        renderLobby(appRoot, {
            initialRoomCode: getRoomCodeFromUrl(),
            onJoinRoom: handleJoinRoom,
        });
        return;
    }

    const stage = document.createElement('div');
    stage.className = 'flex-1 flex flex-col min-h-screen';

    renderCallGrid(stage, state);
    renderControls(stage, state, controlHandlers);
    appRoot.appendChild(stage);
}

window.addEventListener('popstate', async () => {
    if (state.inCall) {
        await handleLeaveRoom({ updateUrl: false });
    } else {
        renderApp();
    }
});

window.addEventListener('beforeunload', () => {
    stopQualityMonitor();
    stopAllMedia();
});

subscribe(renderApp);
renderApp();