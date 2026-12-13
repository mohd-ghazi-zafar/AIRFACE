import { generateRoomCode } from '../main.js';

function initWebGLBackdrop(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
    if (!gl) return null;

    const vsSource = `
        attribute vec2 a_pos;
        void main() {
            gl_Position = vec4(a_pos, 0.0, 1.0);
        }
    `;

    const fsSource = `
        precision mediump float;
        uniform vec2 u_res;
        uniform float u_time;
        uniform float u_mix;

        void main() {
            vec2 uv = gl_FragCoord.xy / u_res.xy;
            vec2 p = uv - 0.5;
            p.x *= u_res.x / max(u_res.y, 1.0);

            // Soft Gaussian-like radial blobs
            vec2 c1 = vec2(sin(u_time * 0.35) * 0.25, cos(u_time * 0.28) * 0.18);
            vec2 c2 = vec2(cos(u_time * 0.25) * 0.3, sin(u_time * 0.32) * 0.22);

            float g1 = exp(-dot(p - c1, p - c1) * 4.5);
            float g2 = exp(-dot(p - c2, p - c2) * 3.8);

            vec3 createCol = vec3(0.00, 0.78, 0.59); // #00C896
            vec3 joinCol   = vec3(0.00, 0.48, 1.00); // #007AFF
            vec3 accent = mix(createCol, joinCol, u_mix);

            vec3 bg = vec3(0.935, 0.945, 0.965);
            vec3 col = mix(bg, accent, g1 * 0.14 + g2 * 0.10);

            // Subtle edge vignette
            float vig = smoothstep(1.2, 0.25, length(p));
            gl_FragColor = vec4(col * (0.96 + 0.04 * vig), 1.0);
        }
    `;

    const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uMix = gl.getUniformLocation(prog, 'u_mix');

    let targetMix = 0;
    let currentMix = 0;
    let rafId = 0;
    const start = performance.now();

    const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(window.innerWidth * dpr);
        canvas.height = Math.floor(window.innerHeight * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener('resize', resize);

    const render = (now) => {
        if (!canvas.isConnected) {
            window.removeEventListener('resize', resize);
            cancelAnimationFrame(rafId);
            return;
        }
        currentMix += (targetMix - currentMix) * 0.08;
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform1f(uTime, (now - start) * 0.001);
        gl.uniform1f(uMix, currentMix);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return {
        setMode(mode) {
            targetMix = mode === 'join' ? 1 : 0;
        },
    };
}

export function renderLobby(container, { initialRoomCode = '', onJoinRoom }) {
    container.innerHTML = '';

    let mode = initialRoomCode ? 'join' : 'create';
    let generatedCode = generateRoomCode();

    const neuRaised = 'bg-white/45 backdrop-blur-xl backdrop-saturate-150 shadow-[0_8px_32px_rgba(31,38,135,0.08),inset_0_1px_1px_rgba(255,255,255,0.9),inset_0_-1px_2px_rgba(255,220,185,0.35)] border border-white/70';
    const neuInset = 'bg-white/30 backdrop-blur-lg shadow-[inset_0_2px_6px_rgba(15,23,42,0.07),inset_0_-1px_1px_rgba(255,255,255,0.85)] border border-white/50';
    const prismWarp = 'transition-transform duration-300 ease-out hover:[transform:perspective(900px)_rotateX(2deg)_rotateY(-2deg)_scale(1.01)]';

    const wrapper = document.createElement('main');
    wrapper.className = 'relative min-h-screen w-full flex flex-col px-6 py-8 overflow-hidden bg-[#eef1f5] text-slate-800';
    wrapper.style.backgroundImage = "url('/lobby-bg.jpg')";
    wrapper.style.backgroundSize = 'cover';
    wrapper.style.backgroundPosition = 'center';

    // Full-screen WebGL ambient blur & fade backdrop (subtle overlay)
    const glCanvas = document.createElement('canvas');
    glCanvas.className = 'fixed inset-0 w-full h-full pointer-events-none z-0 opacity-45';
    wrapper.appendChild(glCanvas);
    const glCtrl = initWebGLBackdrop(glCanvas);

    // 1. AIRFACE header div
    const headerDiv = document.createElement('div');
    headerDiv.className = `relative z-10 w-full max-w-sm mx-auto text-center py-3 rounded-2xl ${neuRaised} ${prismWarp}`;
    const title = document.createElement('h1');
    title.className = 'text-lg font-bold tracking-[0.32em] text-slate-800 uppercase';
    title.textContent = 'AIRFACE';
    headerDiv.appendChild(title);

    // 2. Chunky iOS-style Neumorphic Sliding Pill Selector (drag or click)
    const tunerDiv = document.createElement('div');
    tunerDiv.className = 'relative z-10 w-full max-w-xs mx-auto';

    const pillTrack = document.createElement('div');
    pillTrack.setAttribute('role', 'tablist');
    pillTrack.className = `relative grid grid-cols-2 items-center p-1.5 rounded-full ${neuInset} cursor-pointer select-none touch-none`;

    const pillThumb = document.createElement('div');
    pillThumb.className = 'absolute top-1.5 bottom-1.5 left-1.5 w-[calc(50%-6px)] rounded-full bg-white/80 backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.08),inset_0_1px_1px_#ffffff] border border-white/90 transition-transform duration-300 ease-out pointer-events-none';

    const createOpt = document.createElement('button');
    createOpt.type = 'button';
    createOpt.className = 'relative z-10 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold tracking-wide cursor-pointer';
    createOpt.innerHTML = `
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/>
        </svg>
        <span>Create</span>
    `;

    const joinOpt = document.createElement('button');
    joinOpt.type = 'button';
    joinOpt.className = 'relative z-10 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold tracking-wide cursor-pointer';
    joinOpt.innerHTML = `
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
        </svg>
        <span>Join</span>
    `;

    pillTrack.append(pillThumb, createOpt, joinOpt);
    tunerDiv.appendChild(pillTrack);

    // 4. Fields / buttons div
    const formDiv = document.createElement('div');
    formDiv.className = `relative z-10 w-full max-w-md mx-auto rounded-3xl ${neuRaised} ${prismWarp} p-5 space-y-3`;

    const viewContainer = document.createElement('div');
    const errorText = document.createElement('p');
    errorText.className = 'hidden text-xs text-rose-400 text-center';

    formDiv.append(viewContainer, errorText);

    async function handleJoin(roomCode, submitBtn, defaultLabel) {
        errorText.classList.add('hidden');
        const cleanCode = roomCode.trim();
        if (cleanCode.length < 8) {
            errorText.textContent = 'Code must be at least 8 characters.';
            errorText.classList.remove('hidden');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Connecting...';

        try {
            await onJoinRoom({ roomCode: cleanCode, password: cleanCode, turnConfig: null });
        } catch (err) {
            errorText.textContent = err?.message || 'Could not join room.';
            errorText.classList.remove('hidden');
            submitBtn.disabled = false;
            submitBtn.textContent = defaultLabel;
        }
    }

    function renderCreateView() {
        const form = document.createElement('form');
        form.className = 'space-y-3';

        const codeRow = document.createElement('div');
        codeRow.className = `flex items-center justify-between gap-2 rounded-2xl ${neuInset} px-4 py-3`;

        const codeText = document.createElement('span');
        codeText.className = 'font-mono text-sm text-slate-700 select-all';
        codeText.textContent = generatedCode;

        const regenBtn = document.createElement('button');
        regenBtn.type = 'button';
        regenBtn.setAttribute('aria-label', 'Generate new meeting code');
        regenBtn.className = 'p-1 text-[#00C896] hover:text-[#00B386] transition-transform active:rotate-90 cursor-pointer';
        regenBtn.innerHTML = `
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
                <path d="M21 3v5h-5"/>
            </svg>
        `;
        regenBtn.addEventListener('click', () => {
            generatedCode = generateRoomCode();
            codeText.textContent = generatedCode;
        });

        codeRow.append(codeText, regenBtn);

        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'w-full rounded-2xl bg-[#00C896] px-4 py-3 text-sm font-semibold text-white shadow-[4px_4px_12px_#cbd5e1,-4px_-4px_12px_#ffffff] hover:bg-[#00B386] transition cursor-pointer';
        submitBtn.textContent = 'Start Meeting';

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            handleJoin(generatedCode, submitBtn, 'Start Meeting');
        });

        form.append(codeRow, submitBtn);
        return form;
    }

    function renderJoinView() {
        const form = document.createElement('form');
        form.className = 'space-y-3';

        const codeInput = document.createElement('input');
        codeInput.id = 'join-room-code';
        codeInput.name = 'roomCode';
        codeInput.type = 'text';
        codeInput.required = true;
        codeInput.minLength = 8;
        codeInput.placeholder = 'Meeting code';
        codeInput.value = initialRoomCode;
        codeInput.className = `w-full rounded-2xl ${neuInset} px-4 py-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none`;

        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'w-full rounded-2xl bg-[#007AFF] px-4 py-3 text-sm font-semibold text-white shadow-[4px_4px_12px_#cbd5e1,-4px_-4px_12px_#ffffff] hover:bg-[#0066D6] transition cursor-pointer';
        submitBtn.textContent = 'Join Meeting';

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            handleJoin(codeInput.value, submitBtn, 'Join Meeting');
        });

        form.append(codeInput, submitBtn);
        return form;
    }

    function updateView() {
        pillThumb.style.transform = mode === 'create' ? 'translateX(0%)' : 'translateX(100%)';
        createOpt.className = `relative z-10 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold tracking-wide cursor-pointer transition-colors ${
            mode === 'create' ? 'text-[#00C896]' : 'text-slate-400'
        }`;
        joinOpt.className = `relative z-10 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold tracking-wide cursor-pointer transition-colors ${
            mode === 'join' ? 'text-[#007AFF]' : 'text-slate-400'
        }`;

        if (glCtrl) glCtrl.setMode(mode);

        errorText.classList.add('hidden');
        viewContainer.innerHTML = '';
        viewContainer.appendChild(mode === 'create' ? renderCreateView() : renderJoinView());
    }

    createOpt.addEventListener('click', () => {
        if (mode !== 'create') {
            mode = 'create';
            updateView();
        }
    });

    joinOpt.addEventListener('click', () => {
        if (mode !== 'join') {
            mode = 'join';
            updateView();
        }
    });

    // Golden Ratio (φ ≈ 1.618): Upper 38.2% (header) | Lower 61.8% (pill + form)
    const upperSection = document.createElement('div');
    upperSection.className = 'relative z-10 flex-[0.618] flex flex-col items-center justify-start pt-4';
    upperSection.append(headerDiv);

    const lowerSection = document.createElement('div');
    lowerSection.className = 'relative z-10 flex-1 flex flex-col items-center justify-center gap-8';
    lowerSection.append(tunerDiv, formDiv);

    // 5. Footer credit link at the very bottom
    const footerCredit = document.createElement('a');
    footerCredit.href = 'https://mohd-ghazi.vercel.app/';
    footerCredit.target = '_blank';
    footerCredit.rel = 'noopener noreferrer';
    footerCredit.className = 'relative z-10 mx-auto pt-4 inline-flex items-center gap-1.5 text-[10px] font-medium tracking-[0.2em] uppercase text-slate-400 hover:text-slate-600 transition-colors';
    footerCredit.innerHTML = `
        <span>MADE WITH PASSION FROM MOHD GHAZI</span>
        <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
        </svg>
    `;

    wrapper.append(upperSection, lowerSection, footerCredit);
    container.appendChild(wrapper);
    updateView();
}
