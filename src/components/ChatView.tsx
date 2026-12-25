import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AuthUser,
  ChatChannel,
  ChatMessage,
  RolePresenceMap,
  UserRole,
} from '../types.ts';
import { formatDateTime, ROLE_LABELS } from '../lib/formatters.ts';
import { apiFetch } from '../lib/api.ts';
import { NoticeBanner } from './UiPrimitives.tsx';

const ALL_ROLES: UserRole[] = ['admin', 'pmd', 'kaban', 'pptk'];

const ROLE_SHORT_DESC: Record<UserRole, string> = {
  admin: 'Bantuan sistem & administrasi',
  pmd: 'Pengajuan pencairan desa',
  kaban: 'Persetujuan Kepala Badan',
  pptk: 'Verifikasi SPP SIPD',
};

export function ChatView({
  user,
  presence,
  unreadByChannel,
  incomingMessage,
  onChannelRead,
  onUnreadChange,
}: {
  user: AuthUser;
  presence: RolePresenceMap;
  unreadByChannel: Record<ChatChannel, number>;
  incomingMessage: ChatMessage | null;
  onChannelRead: (channel: ChatChannel, unread: Record<ChatChannel, number>) => void;
  onUnreadChange: (unread: Record<ChatChannel, number>) => void;
}) {
  const [activeChannel, setActiveChannel] = useState<ChatChannel>('admin' === user.role ? 'public' : 'admin');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sendAsPublic, setSendAsPublic] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const privateChannels = useMemo(
    () => ALL_ROLES.filter((r) => r !== user.role),
    [user.role]
  );

  // Guard if user role changes
  useEffect(() => {
    if (activeChannel !== 'public' && activeChannel === user.role) {
      setActiveChannel('public');
    }
  }, [activeChannel, user.role]);

  // Reset public toggle when switching channels
  useEffect(() => {
    setSendAsPublic(activeChannel === 'public');
    setErrorMsg(null);
  }, [activeChannel]);

  // Fetch messages for active channel
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch<{
          items: ChatMessage[];
          unread_by_channel: Record<ChatChannel, number>;
        }>(`/api/chat/messages?channel=${encodeURIComponent(activeChannel)}`);
        if (cancelled) return;
        setMessages(res.items);
        onUnreadChange(res.unread_by_channel);

        if ((res.unread_by_channel[activeChannel] || 0) > 0) {
          const readRes = await apiFetch<{
            ok: boolean;
            unread_by_channel: Record<ChatChannel, number>;
          }>('/api/chat/read', {
            method: 'POST',
            body: JSON.stringify({ channel: activeChannel }),
          });
          if (!cancelled) {
            onChannelRead(activeChannel, readRes.unread_by_channel);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Gagal memuat riwayat percakapan.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChannel]);

  // Append live WebSocket messages matching the open channel (idempotent by id)
  useEffect(() => {
    if (!incomingMessage) return;
    const matchesChannel =
      activeChannel === 'public'
        ? incomingMessage.visibility === 'public'
        : incomingMessage.visibility === 'private' &&
          ((incomingMessage.sender_role === user.role &&
            incomingMessage.recipient_role === activeChannel) ||
            (incomingMessage.sender_role === activeChannel &&
              incomingMessage.recipient_role === user.role));

    if (!matchesChannel) return;

    setMessages((prev) => {
      if (prev.some((m) => m.id === incomingMessage.id)) return prev;
      return [...prev, incomingMessage];
    });

    if (incomingMessage.sender_role !== user.role) {
      apiFetch<{ ok: boolean; unread_by_channel: Record<ChatChannel, number> }>(
        '/api/chat/read',
        {
          method: 'POST',
          body: JSON.stringify({ channel: activeChannel }),
        }
      )
        .then((res) => onChannelRead(activeChannel, res.unread_by_channel))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingMessage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeChannel]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    setSending(true);
    const isPublic = activeChannel === 'public' || sendAsPublic;
    try {
      const res = await apiFetch<{
        message: ChatMessage;
        unread_by_channel: Record<ChatChannel, number>;
      }>('/api/chat/messages', {
        method: 'POST',
        body: JSON.stringify({
          visibility: isPublic ? 'public' : 'private',
          recipient_role: isPublic ? 'all' : activeChannel,
          text: trimmed,
        }),
      });
      setText('');
      onUnreadChange(res.unread_by_channel);
      if (isPublic && activeChannel !== 'public') {
        setActiveChannel('public');
      } else {
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim pesan.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const totalOnlineAll =
    presence.admin + presence.pmd + presence.kaban + presence.pptk;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <NoticeBanner
          tone="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      <div className="surface-card overflow-hidden grid grid-cols-1 lg:grid-cols-[290px_1fr] min-h-[580px] max-h-[76vh]">
        {/* Left Channel List */}
        <aside className="border-b lg:border-b-0 lg:border-r border-[#eedee4] bg-[#fffafd] flex flex-col">
          <div className="p-4 border-b border-[#f2e5ea]">
            <h2 className="font-display text-sm font-bold text-[#361f29] flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-pink-700" />
              <span>Komunikasi Antar Peran</span>
            </h2>
            <p className="mt-1 text-[11px] text-[#7a5b68] leading-relaxed">
              Pesan privat hanya dapat dibaca oleh kedua peran yang berinteraksi.
            </p>
          </div>

          <div className="p-2.5 space-y-1.5 overflow-y-auto flex-1">
            <p className="px-2.5 pt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9b7c89]">
              Publik
            </p>
            <button
              type="button"
              onClick={() => setActiveChannel('public')}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all cursor-pointer ${
                activeChannel === 'public'
                  ? 'bg-gradient-to-r from-pink-50 to-rose-50/40 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.3)]'
                  : 'hover:bg-[#fdf3f7]'
              }`}
            >
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 border border-sky-200/70 text-sky-700">
                <Globe className="h-4 w-4" />
                {totalOnlineAll > 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#361f29] truncate">
                  Ruang Publik
                </p>
                <p className="text-[10.5px] text-[#7a5b68] truncate">
                  Terbuka untuk semua peran ({totalOnlineAll} aktif)
                </p>
              </div>
              {unreadByChannel.public > 0 && (
                <span className="flex min-w-[20px] h-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadByChannel.public}
                </span>
              )}
            </button>

            <p className="px-2.5 pt-3 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9b7c89]">
              Privat (Hanya Kedua Peran)
            </p>
            {privateChannels.map((role) => {
              const isOnline = presence[role] > 0;
              const unread = unreadByChannel[role] || 0;
              const isActive = activeChannel === role;
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => setActiveChannel(role)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-pink-50 to-rose-50/40 shadow-[inset_0_0_0_1px_rgba(244,114,182,0.3)]'
                      : 'hover:bg-[#fdf3f7]'
                  }`}
                >
                  <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-50 border border-pink-200/70 text-pink-800">
                    {role === 'admin' ? (
                      <ShieldCheck className="h-4 w-4" />
                    ) : (
                      <Users className="h-4 w-4" />
                    )}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                        isOnline ? 'bg-emerald-500' : 'bg-[#d6c2cb]'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-bold text-[#361f29] truncate">
                        {ROLE_LABELS[role]}
                      </p>
                      <Lock className="h-3 w-3 text-[#9b7c89] shrink-0" />
                    </div>
                    <p className="text-[10.5px] text-[#7a5b68] truncate">
                      {ROLE_SHORT_DESC[role]}
                    </p>
                  </div>
                  {unread > 0 && (
                    <span className="flex min-w-[20px] h-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white tabular-nums">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Conversation Area */}
        <section className="flex flex-col min-h-0 bg-white">
          {/* Conversation Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f2e5ea] px-4 py-3.5 bg-white">
            <div className="flex items-center gap-2.5 min-w-0">
              {activeChannel === 'public' ? (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 border border-sky-200 text-sky-700">
                  <Globe className="h-4 w-4" />
                </div>
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-50 border border-pink-200 text-pink-800">
                  <Lock className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#361f29] truncate">
                  {activeChannel === 'public'
                    ? 'Ruang Publik (Semua Peran)'
                    : `${ROLE_LABELS[activeChannel]} (Privat)`}
                </h3>
                <p className="text-[11px] text-[#6f535f] truncate">
                  {activeChannel === 'public'
                    ? 'Pesan di ruang ini dapat dibaca oleh Admin, PMD, Kepala Badan, dan PPTK.'
                    : `Hanya dapat dibaca oleh ${ROLE_LABELS[user.role]} dan ${ROLE_LABELS[activeChannel]}.`}
                </p>
              </div>
            </div>
            {activeChannel !== 'public' && (
              <span
                className={`text-[11px] font-semibold flex items-center gap-1.5 ${
                  presence[activeChannel] > 0 ? 'text-emerald-700' : 'text-[#8d6e7b]'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    presence[activeChannel] > 0 ? 'bg-emerald-500' : 'bg-[#d6c2cb]'
                  }`}
                />
                {presence[activeChannel] > 0 ? 'Aktif' : 'Sedang tidak aktif'}
              </span>
            )}
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#fffcfd]">
            {loading ? (
              <div className="flex h-full items-center justify-center py-12 text-xs text-[#6f535f] gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-pink-700" />
                <span>Memuat pesan...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-12 text-center px-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200/60 text-pink-700">
                  {activeChannel === 'public' ? (
                    <Globe className="h-6 w-6" />
                  ) : (
                    <Lock className="h-6 w-6" />
                  )}
                </div>
                <p className="mt-3 text-sm font-semibold text-[#361f29]">
                  Belum ada pesan di sini
                </p>
                <p className="mt-1 max-w-sm text-xs text-[#7a5b68] leading-relaxed">
                  {activeChannel === 'public'
                    ? 'Mulai pengumuman atau koordinasi terbuka untuk seluruh peran di sini.'
                    : activeChannel === 'admin'
                      ? 'Sampaikan kendala sistem secara privat kepada Super Admin. Hanya Anda dan Admin yang dapat membaca.'
                      : `Mulai percakapan privat dengan ${ROLE_LABELS[activeChannel]}. Tidak ada peran lain yang dapat membacanya.`}
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const isMine = m.sender_role === user.role;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-[10.5px] text-[#7a5b68] px-1">
                      <span className="font-semibold text-[#4a2c39]">
                        {m.sender_name}
                      </span>
                      <span>·</span>
                      <span>{ROLE_LABELS[m.sender_role]}</span>
                      {m.visibility === 'public' && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 text-sky-700 font-semibold">
                            <Globe className="h-2.5 w-2.5" />
                            Publik
                          </span>
                        </>
                      )}
                    </div>
                    <div
                      className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-xs ${
                        isMine
                          ? 'bg-gradient-to-br from-pink-700 to-rose-600 text-white rounded-br-md'
                          : 'bg-white border border-[#eedee4] text-[#361f29] rounded-bl-md'
                      }`}
                    >
                      {m.text}
                    </div>
                    <span className="mt-1 px-1 text-[10px] font-mono text-[#9b7c89]">
                      {formatDateTime(m.created_at)}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="border-t border-[#f2e5ea] bg-white p-3 sm:p-4 space-y-2.5"
          >
            {activeChannel !== 'public' && (
              <label className="inline-flex items-center gap-2 text-xs text-[#5a3b48] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendAsPublic}
                  onChange={(e) => setSendAsPublic(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#d6bcc7] text-pink-700 focus:ring-pink-600"
                />
                <span className="inline-flex items-center gap-1">
                  {sendAsPublic ? (
                    <>
                      <Globe className="h-3.5 w-3.5 text-sky-700" />
                      <span>
                        Kirim ke <strong className="text-sky-800">Ruang Publik</strong> (dapat dibaca semua peran)
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 text-pink-700" />
                      <span>
                        Tampilkan pesan ini ke Publik (saat ini: <strong>Privat</strong>)
                      </span>
                    </>
                  )}
                </span>
              </label>
            )}

            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={2000}
                placeholder={
                  activeChannel === 'public' || sendAsPublic
                    ? 'Tulis pesan untuk semua peran... (Enter untuk kirim)'
                    : `Tulis pesan privat untuk ${ROLE_LABELS[activeChannel]}... (Enter untuk kirim)`
                }
                className="flex-1 resize-none rounded-xl border border-[#e5d2da] bg-[#fffcfd] px-3.5 py-2.5 text-sm text-[#361f29] placeholder:text-[#a68c97] focus:border-pink-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/15"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="btn-primary h-[46px] px-4 text-xs whitespace-nowrap shrink-0"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : activeChannel === 'public' || sendAsPublic ? (
                  <Globe className="h-4 w-4" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {activeChannel === 'public' || sendAsPublic
                    ? 'Kirim Publik'
                    : 'Kirim Privat'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
