export type RoomMessage =
    | { type: 'join'; roomCode: string; playerId: number }
    | { type: 'input'; tick: number; playerId: number; left: boolean; right: boolean; jump: boolean }
    | { type: 'kill'; tick: number; killer: number; victim: number }
    | { type: 'leave'; playerId: number };

export type MessageHandler = (msg: RoomMessage) => void;

export interface NetTransport {
    readonly roomCode: string;
    send(msg: RoomMessage): void;
    onMessage(handler: MessageHandler): () => void;
    close(): void;
}

export function generateRoomCode(length = 6): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < length; i++) {
        code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return code;
}

/**
 * In-memory loopback transport for local testing and multi-client simulation without sockets.
 */
export class LoopbackNetTransport implements NetTransport {
    readonly roomCode: string;
    private handlers = new Set<MessageHandler>();
    private peers = new Set<LoopbackNetTransport>();

    constructor(roomCode = generateRoomCode()) {
        this.roomCode = roomCode;
    }

    connectPeer(peer: LoopbackNetTransport) {
        this.peers.add(peer);
        peer.peers.add(this);
    }

    send(msg: RoomMessage): void {
        const serialized = JSON.stringify(msg);
        const decoded = JSON.parse(serialized) as RoomMessage;
        for (const peer of this.peers) {
            for (const handler of peer.handlers) {
                handler(decoded);
            }
        }
    }

    onMessage(handler: MessageHandler): () => void {
        this.handlers.add(handler);
        return () => this.handlers.delete(handler);
    }

    close(): void {
        for (const peer of this.peers) {
            peer.peers.delete(this);
        }
        this.peers.clear();
        this.handlers.clear();
    }
}

/**
 * WebSocket transport compatible with Bun.serve() rooms or any standard WS relay.
 */
export class WebSocketNetTransport implements NetTransport {
    readonly roomCode: string;
    private socket: WebSocket;
    private handlers = new Set<MessageHandler>();

    constructor(url: string, roomCode: string) {
        this.roomCode = roomCode;
        this.socket = new WebSocket(`${url}?room=${encodeURIComponent(roomCode)}`);
        this.socket.addEventListener('message', (event) => {
            if (typeof event.data !== 'string') return;
            try {
                const parsed = JSON.parse(event.data) as RoomMessage;
                for (const handler of this.handlers) {
                    handler(parsed);
                }
            } catch {
                // Ignore malformed messages
            }
        });
    }

    send(msg: RoomMessage): void {
        if (this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify(msg));
        }
    }

    onMessage(handler: MessageHandler): () => void {
        this.handlers.add(handler);
        return () => this.handlers.delete(handler);
    }

    close(): void {
        this.handlers.clear();
        this.socket.close();
    }
}
