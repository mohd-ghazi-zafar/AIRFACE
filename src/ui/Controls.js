export function renderControls(container, state, handlers) {
    const bar = document.createElement('footer');
    bar.className = 'sticky bottom-0 z-10 bg-[#eef1f5]/90 backdrop-blur-md px-4 py-4';

    const row = document.createElement('div');
    row.className = 'max-w-xl mx-auto flex flex-wrap items-center justify-center gap-3';

    const btnBase = 'rounded-2xl px-4 py-2.5 text-xs font-semibold transition cursor-pointer';
    const neuBtn = 'bg-[#eef1f5] text-slate-700 shadow-[5px_5px_12px_#d1d9e6,-5px_-5px_12px_#ffffff] hover:shadow-[3px_3px_8px_#d1d9e6,-3px_-3px_8px_#ffffff]';

    const micBtn = document.createElement('button');
    micBtn.type = 'button';
    micBtn.className = `${btnBase} ${state.micEnabled
            ? neuBtn
            : 'bg-rose-50 text-rose-600 shadow-[inset_3px_3px_8px_#e2c6cc,inset_-3px_-3px_8px_#ffffff]'
        }`;
    micBtn.textContent = state.micEnabled ? 'Mute Mic' : 'Unmute Mic';
    micBtn.addEventListener('click', handlers.onToggleMic);

    const camBtn = document.createElement('button');
    camBtn.type = 'button';
    camBtn.className = `${btnBase} ${state.camEnabled && !state.audioOnlyFallback
            ? neuBtn
            : 'bg-amber-50 text-amber-600 shadow-[inset_3px_3px_8px_#e2d4be,inset_-3px_-3px_8px_#ffffff]'
        }`;
    camBtn.textContent = state.camEnabled && !state.audioOnlyFallback ? 'Stop Camera' : 'Start Camera';
    camBtn.addEventListener('click', handlers.onToggleCam);

    const screenBtn = document.createElement('button');
    screenBtn.type = 'button';
    screenBtn.className = `${btnBase} ${state.isScreenSharing
            ? 'bg-emerald-50 text-emerald-600 shadow-[inset_3px_3px_8px_#c3ded3,inset_-3px_-3px_8px_#ffffff]'
            : neuBtn
        }`;
    screenBtn.textContent = state.isScreenSharing ? 'Stop Share' : 'Share Screen';
    screenBtn.addEventListener('click', handlers.onToggleScreen);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = `${btnBase} ${neuBtn}`;
    copyBtn.textContent = 'Copy Link';
    copyBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            copyBtn.textContent = 'Copied!';
            window.setTimeout(() => {
                copyBtn.textContent = 'Copy Link';
            }, 1500);
        } catch (_) {
            copyBtn.textContent = 'Copy Failed';
        }
    });

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = `${btnBase} bg-rose-500 text-white shadow-[4px_4px_10px_#d1d9e6,-4px_-4px_10px_#ffffff] hover:bg-rose-400`;
    leaveBtn.textContent = 'Leave';
    leaveBtn.addEventListener('click', handlers.onLeave);

    row.append(micBtn, camBtn, screenBtn, copyBtn, leaveBtn);
    bar.appendChild(row);
    container.appendChild(bar);
}