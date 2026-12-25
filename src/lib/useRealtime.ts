import { useEffect, useRef } from 'react';
import type {
  AppNotificationPublic,
  ChatChannel,
  ChatMessage,
  RolePresenceMap,
} from '../types.ts';
import { resolveBearerToken } from './api.ts';

interface RealtimeCallbacks {
  onNotification: (notif: AppNotificationPublic) => void;
  onChatMessage: (
    msg: ChatMessage,
    unreadByChannel: Record<ChatChannel, number>
  ) => void;
  onPresence: (presence: RolePresenceMap) => void;
  onUnreadChat: (unreadByChannel: Record<ChatChannel, number>) => void;
  onReconnectSync: () => void;
}

export function useRealtime(enabled: boolean, callbacks: RealtimeCallbacks) {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connect = async () => {
      if (disposed) return;
      const token = await resolveBearerToken();
      if (!token || disposed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      ws = socket;

      socket.onopen = async () => {
        if (disposed) {
          socket.close();
          return;
        }
        attempt = 0;
        const freshToken = (await resolveBearerToken()) || token;
        socket.send(JSON.stringify({ type: 'auth', token: freshToken }));
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (data.type === 'auth:ok') {
            if (data.presence) {
              cbRef.current.onPresence(data.presence as RolePresenceMap);
            }
            if (data.unread_by_channel) {
              cbRef.current.onUnreadChat(
                data.unread_by_channel as Record<ChatChannel, number>
              );
            }
            cbRef.current.onReconnectSync();
          } else if (data.type === 'presence:update' && data.presence) {
            cbRef.current.onPresence(data.presence as RolePresenceMap);
          } else if (data.type === 'notification:new' && data.notification) {
            cbRef.current.onNotification(
              data.notification as AppNotificationPublic
            );
          } else if (data.type === 'chat:new' && data.message) {
            cbRef.current.onChatMessage(
              data.message as ChatMessage,
              (data.unread_by_channel || {
                public: 0,
                admin: 0,
                pmd: 0,
                kaban: 0,
                pptk: 0,
              }) as Record<ChatChannel, number>
            );
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        clearTimers();
        if (disposed) return;
        attempt = Math.min(attempt + 1, 5);
        const delay = Math.min(1000 * 2 ** (attempt - 1), 10_000);
        reconnectTimer = window.setTimeout(() => {
          void connect();
        }, delay);
      };

      socket.onerror = () => {
        // onclose handles reconnect
      };
    };

    void connect();

    return () => {
      disposed = true;
      clearTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [enabled]);
}
