import { MAX_PEERS } from '../state/roomState.js';

function createTile({ id, label, stream, isLocal, mirror, camOff, badgeText }) {
    const tile = document.createElement('div');
    tile.dataset.tileId = id;
    tile.className = 'relative overflow-hidden rounded-3xl bg-[#eef1f5] shadow-[8px_8px_18px_#d1d9e6,-8px_-8px_18px_#ffffff] flex items-center justify-center min-h-[220px]';

    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = Boolean(isLocal);
    video.className = `w-full h-full object-cover ${mirror ? 'video-mirror' : ''} ${camOff ? 'hidden' : ''}`;

    if (stream && video.srcObject !== stream) {
        video.srcObject = stream;
    }

    const placeholder = document.createElement('div');
    placeholder.className = `flex flex-col items-center justify-center gap-1 p-4 text-center ${camOff ? '' : 'hidden'}`;

    const avatar = document.createElement('div');
    avatar.className = 'w-12 h-12 rounded-full bg-[#eef1f5] shadow-[inset_3px_3px_8px_#d1d9e6,inset_-3px_-3px_8px_#ffffff] flex items-center justify-center text-sm font-semibold text-slate-700';
    avatar.textContent = label.slice(0, 2).toUpperCase();

    const camStatus = document.createElement('span');
    camStatus.className = 'text-xs text-slate-500';
    camStatus.textContent = 'Audio Only / Camera Off';

    placeholder.append(avatar, camStatus);

    const footer = document.createElement('div');
    footer.className = 'absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none';

    const nameTag = document.createElement('span');
    nameTag.className = 'rounded-xl bg-white/80 backdrop-blur-md px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm';
    nameTag.textContent = label;

    footer.appendChild(nameTag);

    if (badgeText) {
        const statTag = document.createElement('span');
        statTag.dataset.statBadge = id;
        statTag.className = 'rounded-xl bg-white/80 backdrop-blur-md px-2 py-1 text-[11px] font-mono text-emerald-600 shadow-sm';
        statTag.textContent = badgeText;
        footer.appendChild(statTag);
    }

    tile.append(video, placeholder, footer);
    return tile;
}

export function renderCallGrid(container, state) {
    container.innerHTML = '';

    const wrapper = document.createElement('main');
    wrapper.className = 'flex-1 flex flex-col p-4 gap-4 max-w-6xl w-full mx-auto bg-[#eef1f5] text-slate-800';

    const topBar = document.createElement('div');
    topBar.className = 'flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1';

    const roomInfo = document.createElement('div');
    roomInfo.className = 'flex items-center gap-2';

    const dot = document.createElement('span');
    dot.className = 'inline-block w-2 h-2 rounded-full bg-emerald-500';

    const codeSpan = document.createElement('span');
    codeSpan.className = 'font-mono text-slate-700 font-medium';
    codeSpan.textContent = `Room: ${state.roomCode || '—'}`;

    roomInfo.append(dot, codeSpan);

    const peerCount = document.createElement('div');
    peerCount.className = 'font-mono';
    peerCount.textContent = `Peers: ${state.peers.size + 1}/${MAX_PEERS}`;

    topBar.append(roomInfo, peerCount);

    if (state.audioOnlyFallback) {
        const banner = document.createElement('div');
        banner.className = 'rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200';
        banner.textContent = 'Low bandwidth detected — video paused automatically to protect voice clarity.';
        wrapper.append(topBar, banner);
    } else {
        wrapper.appendChild(topBar);
    }

    const activeLocalStream = state.isScreenSharing && state.screenStream ? state.screenStream : state.localStream;
    const localCamOff = !state.isScreenSharing && (!state.camEnabled || state.audioOnlyFallback);

    const localTile = createTile({
        id: 'local',
        label: state.isScreenSharing ? 'You (Screen)' : 'You',
        stream: activeLocalStream,
        isLocal: true,
        mirror: !state.isScreenSharing,
        camOff: localCamOff,
        badgeText: state.audioOnlyFallback ? 'Audio-Only' : null,
    });

    if (state.peers.size === 1) {
        // FaceTime-style Picture-in-Picture for 2-person calls
        const stage = document.createElement('div');
        stage.className = 'relative flex-1 flex flex-col min-h-[60vh]';

        const [[peerId, peer]] = state.peers.entries();
        const hasVideo = Boolean(peer.stream && peer.stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));
        const statsBadge = peer.stats
            ? `${peer.stats.availKbps || 0} kbps${peer.stats.rttMs !== null ? ` · ${peer.stats.rttMs}ms` : ''}`
            : peer.connectionState;

        const remoteTile = createTile({
            id: peerId,
            label: `Peer ${peerId.slice(0, 6)}`,
            stream: peer.stream,
            isLocal: false,
            mirror: false,
            camOff: !hasVideo,
            badgeText: statsBadge,
        });
        remoteTile.className += ' flex-1 w-full h-full';

        localTile.className = 'absolute bottom-3 right-3 w-28 sm:w-44 aspect-[3/4] sm:aspect-video z-10 overflow-hidden rounded-2xl bg-[#eef1f5] shadow-[8px_8px_18px_rgba(15,23,42,0.22)] border-2 border-white/80 flex items-center justify-center';

        stage.append(remoteTile, localTile);
        wrapper.appendChild(stage);
        container.appendChild(wrapper);
        return;
    }

    const totalTiles = 1 + state.peers.size;
    const gridCols = totalTiles <= 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2';

    const grid = document.createElement('div');
    grid.className = `flex-1 grid ${gridCols} gap-3.5 auto-rows-fr`;
    grid.appendChild(localTile);

    for (const [peerId, peer] of state.peers.entries()) {
        const hasVideo = Boolean(peer.stream && peer.stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'));
        const statsBadge = peer.stats
            ? `${peer.stats.availKbps || 0} kbps${peer.stats.rttMs !== null ? ` · ${peer.stats.rttMs}ms` : ''}`
            : peer.connectionState;

        grid.appendChild(
            createTile({
                id: peerId,
                label: `Peer ${peerId.slice(0, 6)}`,
                stream: peer.stream,
                isLocal: false,
                mirror: false,
                camOff: !hasVideo,
                badgeText: statsBadge,
            })
        );
    }

    wrapper.appendChild(grid);
    container.appendChild(wrapper);
}

export function updatePeerStatsBadge(peerId, stats) {
    const badge = document.querySelector(`[data-tile-id="${CSS.escape(peerId)}"] [data-stat-badge]`);
    if (!badge || !stats) return;
    badge.textContent = `${stats.availKbps || 0} kbps${stats.rttMs !== null ? ` · ${stats.rttMs}ms` : ''}`;
}