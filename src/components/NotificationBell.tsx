import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  KeyRound,
  MessageSquare,
} from 'lucide-react';
import type { AppNotificationPublic, NotificationCategory } from '../types.ts';
import { formatDateTime } from '../lib/formatters.ts';

function CategoryIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case 'pengajuan':
      return <FileSpreadsheet className="h-4 w-4 text-pink-700" />;
    case 'keputusan':
      return <CheckCircle2 className="h-4 w-4 text-emerald-700" />;
    case 'chat':
      return <MessageSquare className="h-4 w-4 text-sky-700" />;
    case 'akun':
      return <KeyRound className="h-4 w-4 text-amber-700" />;
    default:
      return <Info className="h-4 w-4 text-[#6f535f]" />;
  }
}

export function NotificationBell({
  items,
  unreadCount,
  open,
  onToggle,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onOpenTab,
}: {
  items: AppNotificationPublic[];
  unreadCount: number;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenTab: (tab: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [filterUnread, setFilterUnread] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  const visibleItems = filterUnread ? items.filter((n) => !n.read) : items;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        className="btn-secondary relative p-2 text-[#4a2c39]"
        aria-label="Notifikasi"
        title="Notifikasi"
      >
        <Bell className="h-4 w-4 text-pink-700" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed left-3 right-3 top-[66px] sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[370px] z-50 rounded-2xl border border-[#eedee4] bg-white shadow-[0_20px_50px_-16px_rgba(110,22,60,0.22)] overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#f2e5ea] bg-[#fffafd] px-4 py-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#361f29]">
                Notifikasi Akun
              </h3>
              <p className="text-[11px] text-[#7a5b68] tabular-nums">
                {unreadCount > 0
                  ? `${unreadCount} belum dibaca`
                  : 'Semua sudah dibaca'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-pink-800 hover:bg-pink-50 transition-colors cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Tandai Dibaca</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 border-b border-[#f5e8ed] px-4 py-2 text-[11px]">
            <button
              type="button"
              onClick={() => setFilterUnread(false)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                !filterUnread
                  ? 'bg-pink-100 text-pink-900'
                  : 'text-[#6f535f] hover:bg-pink-50'
              }`}
            >
              Semua ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterUnread(true)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                filterUnread
                  ? 'bg-pink-100 text-pink-900'
                  : 'text-[#6f535f] hover:bg-pink-50'
              }`}
            >
              Belum Dibaca ({unreadCount})
            </button>
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#f5e8ed]">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell className="mx-auto h-7 w-7 text-pink-200" />
                <p className="mt-2 text-xs font-semibold text-[#5a3b48]">
                  {filterUnread
                    ? 'Tidak ada notifikasi yang belum dibaca'
                    : 'Belum ada notifikasi'}
                </p>
                <p className="mt-1 text-[11px] text-[#8d6e7b]">
                  Pembaruan pengajuan, keputusan, dan pesan akan tampil langsung di sini.
                </p>
              </div>
            ) : (
              visibleItems.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.read) onMarkRead(n.id);
                    if (n.target_tab) {
                      onOpenTab(n.target_tab);
                      onClose();
                    }
                  }}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                    n.read
                      ? 'bg-white hover:bg-[#fdf8fa]'
                      : 'bg-pink-50/55 hover:bg-pink-50/85'
                  }`}
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white border border-[#eedee4] shadow-xs">
                    <CategoryIcon category={n.category} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs leading-snug ${
                          n.read
                            ? 'font-semibold text-[#4d303d]'
                            : 'font-bold text-[#361f29]'
                        }`}
                      >
                        {n.title}
                      </p>
                      {!n.read && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-600" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6f535f] break-words">
                      {n.message}
                    </p>
                    <p className="mt-1 text-[10px] font-mono text-[#9b7c89]">
                      {formatDateTime(n.created_at)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
