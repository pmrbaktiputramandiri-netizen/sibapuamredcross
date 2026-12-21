import React, { useEffect, useRef, useState } from 'react';
import { Users, X } from 'lucide-react';
import { formatRelativeSeenID, getTimeGreetingID, usePresence } from '../context/PresenceContext';
import { useAuth } from '../context/AuthContext';
import type { PresenceEntry } from '../types';
import { UserProfileModal, type ProfileModalTarget } from './ProfileView';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function UserAvatar({ entry, size = 32 }: { entry: PresenceEntry; size?: number }) {
  const [imgErr, setImgErr] = useState(false);
  const bgClass =
    entry.role === 'admin'
      ? 'bg-slate-900 text-white'
      : entry.role === 'officer'
        ? 'bg-red-50 text-[#B91C1C]'
        : 'bg-slate-100 text-slate-700';

  if (entry.photoUrl && !imgErr) {
    return (
      <img
        src={entry.photoUrl}
        alt={entry.displayName}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="rounded-full object-cover shrink-0 border border-slate-200"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      className={`rounded-full font-display text-[11px] font-semibold inline-flex items-center justify-center shrink-0 border border-slate-200/70 ${bgClass}`}
      style={{ width: size, height: size }}
    >
      {getInitials(entry.displayName)}
    </span>
  );
}

export function OnlineUsersButton({ currentUid }: { currentUid: string }) {
  const { onlineUsers } = usePresence();
  const { isOfficer } = useAuth();
  const [open, setOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<ProfileModalTarget | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const nowMs = Date.now();

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Lihat pengguna yang sedang masuk"
        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
        <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span className="tabular-nums">{onlineUsers.length} aktif</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pengguna sedang masuk"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">
                Sedang Masuk ({onlineUsers.length})
              </p>
              <p className="text-[11px] text-slate-500">
                Daftar pengguna aktif dalam 10 menit terakhir
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup daftar pengguna aktif"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {onlineUsers.length === 0 ? (
              <li className="px-4 py-6 text-xs text-slate-500 text-center">
                Belum ada data pengguna aktif.
              </li>
            ) : (
              onlineUsers.map((entry) => {
                const isSelf = entry.uid === currentUid;
                const canView = isOfficer || isSelf;
                return (
                  <li key={entry.uid}>
                    <button
                      type="button"
                      disabled={!canView}
                      onClick={() => {
                        if (!canView) return;
                        setOpen(false);
                        setSelectedUser({
                          uid: entry.uid,
                          fallbackName: entry.displayName,
                          fallbackRole: entry.role,
                          fallbackLevelName: entry.levelName,
                          fallbackPhotoUrl: entry.photoUrl,
                        });
                      }}
                      className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
                        canView ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <UserAvatar entry={entry} size={34} />
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          {entry.displayName}
                          {isSelf && (
                            <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                              (Anda)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {entry.levelName} · {formatRelativeSeenID(entry, nowMs)}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      <UserProfileModal target={selectedUser} onClose={() => setSelectedUser(null)} />
    </div>
  );
}

export function WelcomeBanner({
  displayName,
  levelName,
  unitName,
  onDismiss,
}: {
  displayName: string;
  levelName: string;
  unitName: string;
  onDismiss: () => void;
}) {
  const { onlineUsers, otherOnlineCount } = usePresence();
  const greeting = getTimeGreetingID();

  const onlineSummary =
    otherOnlineCount > 0
      ? `Saat ini ada ${otherOnlineCount} pengguna lain (${onlineUsers.length} total) yang sedang masuk ke sistem.`
      : 'Anda satu-satunya pengguna yang sedang aktif saat ini.';

  return (
    <div
      role="status"
      className="no-print bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pmr-fade-up"
    >
      <div className="min-w-0 space-y-1">
        <p className="font-display text-base font-semibold text-slate-900">
          {greeting}, selamat datang, {displayName}!
        </p>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          Anda masuk ke <strong>{unitName}</strong> dengan level{' '}
          <strong>{levelName}</strong>. {onlineSummary}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
        >
          Mengerti
        </button>
      </div>
    </div>
  );
}

export function OnlineUsersStrip({ currentUid }: { currentUid: string }) {
  const { onlineUsers } = usePresence();
  const { isOfficer } = useAuth();
  const [selectedUser, setSelectedUser] = useState<ProfileModalTarget | null>(null);
  const nowMs = Date.now();

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Pengguna Sedang Masuk ({onlineUsers.length})
          </h2>
        </div>
        <span className="text-[11px] text-slate-500">Klik nama untuk melihat profil</span>
      </div>

      {onlineUsers.length === 0 ? (
        <p className="text-xs text-slate-500">Belum ada pengguna aktif terdeteksi.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {onlineUsers.slice(0, 9).map((entry) => {
            const isSelf = entry.uid === currentUid;
            const canView = isOfficer || isSelf;
            return (
              <button
                key={entry.uid}
                type="button"
                disabled={!canView}
                onClick={() => {
                  if (!canView) return;
                  setSelectedUser({
                    uid: entry.uid,
                    fallbackName: entry.displayName,
                    fallbackRole: entry.role,
                    fallbackLevelName: entry.levelName,
                    fallbackPhotoUrl: entry.photoUrl,
                  });
                }}
                className={`flex items-center gap-2.5 border border-slate-100 bg-slate-50/60 rounded-lg px-3 py-2 min-w-0 text-left transition-colors ${
                  canView ? 'hover:bg-slate-100/80 hover:border-slate-200 cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="relative shrink-0">
                  <UserAvatar entry={entry} size={30} />
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 border border-white"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 truncate">
                    {entry.displayName}
                    {isSelf && (
                      <span className="ml-1 text-[10px] font-normal text-slate-500">
                        (Anda)
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {entry.levelName} · {formatRelativeSeenID(entry, nowMs)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <UserProfileModal target={selectedUser} onClose={() => setSelectedUser(null)} />
    </section>
  );
}
