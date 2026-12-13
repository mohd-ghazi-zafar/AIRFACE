export class RoomDurableObject {
    constructor(state) {
        this.state = state;
        this.sessions = new Map(); // peerId -> WebSocket
    }

    async fetch(request) {
        if (request.headers.get('Upgrade') !== 'websocket') {
            return new Response('Expected WebSocket', { status: 426 });
        }

        const url = new URL(request.url);
        const peerId = url.searchParams.get('peerId') || crypto.randomUUID().slice(0, 8);

        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);

        server.accept();

        // Notify existing peers about the new peer, and tell the new peer who is already here
        const existingPeers = Array.from(this.sessions.keys());
        this.sessions.set(peerId, server);

        server.send(JSON.stringify({ type: 'peers', peers: existingPeers, selfId: peerId }));
        for (const [otherId, ws] of this.sessions.entries()) {
            if (otherId !== peerId && ws.readyState === 1) {
                ws.send(JSON.stringify({ type: 'peer-joined', peerId }));
            }
        }

        server.addEventListener('message', (event) => {
            try {
                const msg = JSON.parse(event.data);
                if (msg.to && this.sessions.has(msg.to)) {
                    const target = this.sessions.get(msg.to);
                    if (target.readyState === 1) {
                        target.send(JSON.stringify({ ...msg, from: peerId }));
                    }
                }
            } catch (_) {
                // Ignore malformed JSON
            }
        });

        const cleanup = () => {
            this.sessions.delete(peerId);
            for (const ws of this.sessions.values()) {
                if (ws.readyState === 1) {
                    ws.send(JSON.stringify({ type: 'peer-left', peerId }));
                }
            }
        };

        server.addEventListener('close', cleanup);
        server.addEventListener('error', cleanup);

        return new Response(null, { status: 101, webSocket: client });
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (url.pathname === '/ws') {
            const roomCode = url.searchParams.get('room');
            if (!roomCode) {
                return new Response('Missing room parameter', { status: 400 });
            }
            const id = env.ROOMS.idFromName(roomCode);
            const stub = env.ROOMS.get(id);
            return stub.fetch(request);
        }

        if (url.pathname === '/health') {
            return new Response(JSON.stringify({ ok: true }), {
                headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
            });
        }

        return new Response('AirFace Signaling Worker', { status: 200 });
    },
};
