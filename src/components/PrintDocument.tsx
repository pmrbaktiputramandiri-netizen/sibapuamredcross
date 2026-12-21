import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { UnitLogo } from './UI';
import { useSettings } from '../context/SettingsContext';
import { formatDateID, todayISO, type UnitSettings } from '../types';

export interface PrintColumn {
  label: string;
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
  className?: string;
}

export interface PrintSummaryItem {
  label: string;
  value: string;
  tone?: 'default' | 'green' | 'red' | 'amber';
}

export type SignatoryRoleKey = 'head' | 'secretary' | 'treasurer' | 'uks' | 'training';

export interface PrintSignatory {
  leftRole: string;
  leftName?: string;
  leftSubtext?: string;
  rightRole: string;
  rightRoleKey?: SignatoryRoleKey;
  rightName?: string;
  city?: string;
  dateISO?: string;
}

function getConfiguredOfficerName(key: SignatoryRoleKey | undefined, settings: UnitSettings): string {
  switch (key) {
    case 'head':
      return settings.headName;
    case 'secretary':
      return settings.secretaryName;
    case 'treasurer':
      return settings.treasurerName;
    case 'uks':
      return settings.uksCoordinatorName;
    case 'training':
      return settings.trainingCoordinatorName;
    default:
      return '';
  }
}

export interface PrintSectionBlock {
  heading?: string;
  summary?: PrintSummaryItem[];
  columns?: PrintColumn[];
  rows?: (string | number)[][];
  paragraphs?: string[];
  emptyMessage?: string;
}

export interface PrintDocumentPayload {
  title: string;
  subtitle?: string;
  periodLabel?: string;
  sections: PrintSectionBlock[];
  signatory?: PrintSignatory;
  orientation?: 'portrait' | 'landscape';
}

function formatLongDateID(isoDate?: string): string {
  const iso = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : todayISO();
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
}

export function PrintPreviewModal({
  payload,
  onClose,
}: {
  payload: PrintDocumentPayload | null;
  onClose: () => void;
}) {
  const { settings } = useSettings();
  const [orientation, setOrientation] = React.useState<'portrait' | 'landscape'>(
    payload?.orientation || 'portrait'
  );

  useEffect(() => {
    if (payload) {
      setOrientation(payload.orientation || 'portrait');
    }
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    document.body.classList.add('print-modal-open');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.classList.remove('print-modal-open');
      window.removeEventListener('keydown', handleKey);
    };
  }, [payload, onClose]);

  if (!payload) return null;

  const pageStyleId = 'pmr-dynamic-page-orientation';
  const handlePrint = () => {
    let styleEl = document.getElementById(pageStyleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = pageStyleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 ${orientation}; margin: 12mm; } }`;
    window.print();
  };

  const printedAt = formatDateID(todayISO());
  const sig = payload.signatory;
  const resolvedLeftName = sig?.leftName?.trim() || settings.pembinaName.trim();
  const resolvedLeftSubtext =
    sig?.leftSubtext !== undefined
      ? sig.leftSubtext
      : resolvedLeftName &&
          resolvedLeftName === settings.pembinaName.trim() &&
          settings.pembinaNip.trim()
        ? `NIP. ${settings.pembinaNip.trim()}`
        : '';
  const resolvedRightName =
    sig?.rightName?.trim() || getConfiguredOfficerName(sig?.rightRoleKey, settings).trim();
  const resolvedCity = sig?.city?.trim() || settings.city.trim();

  const contactParts = [
    settings.address.trim(),
    settings.phone.trim() ? `Telp. ${settings.phone.trim()}` : '',
    settings.email.trim(),
  ].filter(Boolean);

  return createPortal(
    <div
      className="print-modal-overlay fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex flex-col p-3 sm:p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau cetak: ${payload.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="print-modal-card w-full max-w-5xl mx-auto bg-white border border-slate-200 rounded-xl flex flex-col max-h-full overflow-hidden">
        {/* Toolbar (hidden on print) */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 truncate">
              Pratinjau Cetak — {payload.title}
            </h2>
            <p className="text-xs text-slate-500">
              Pilih &quot;Simpan sebagai PDF&quot; pada dialog cetak bila ingin menyimpan berkas.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                  orientation === 'portrait'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Potret
              </button>
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                  orientation === 'landscape'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lanskap
              </button>
            </div>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Cetak / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Paper canvas */}
        <div className="print-paper-container flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-8">
          <div
            className={`print-paper bg-white border border-slate-200 rounded-lg mx-auto p-6 sm:p-10 text-slate-900 ${
              orientation === 'landscape' ? 'max-w-[1040px]' : 'max-w-[794px]'
            }`}
          >
            {/* Formal Letterhead / Kop Surat */}
            <header className="pb-4 mb-5 border-b-2 border-slate-900 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <UnitLogo logoUrl={settings.logoUrl} unitName={settings.unitName} size={46} />
                <div className="min-w-0">
                  <p className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 leading-tight">
                    PALANG MERAH REMAJA ({settings.tier.toUpperCase()})
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-[#B91C1C] leading-tight mt-0.5">
                    {settings.unitName}
                    {settings.schoolName.trim() ? ` — ${settings.schoolName.trim()}` : ''}
                  </p>
                  {contactParts.length > 0 && (
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      {contactParts.join(' · ')}
                    </p>
                  )}
                  {settings.tagline.trim() && (
                    <p className="text-[10px] text-slate-500 mt-0.5 italic">
                      {settings.tagline.trim()}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-500 shrink-0 tabular-nums">
                {settings.academicYear.trim() && (
                  <p className="font-medium text-slate-700 mb-0.5">
                    TA {settings.academicYear.trim()}
                  </p>
                )}
                <p>Tanggal cetak</p>
                <p className="font-medium text-slate-800">{printedAt}</p>
              </div>
            </header>

            {/* Document Title */}
            <div className="text-center mb-6">
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                {payload.title}
              </h1>
              {payload.subtitle && (
                <p className="text-xs sm:text-sm text-slate-600 mt-1">{payload.subtitle}</p>
              )}
              {payload.periodLabel && (
                <p className="text-xs text-slate-500 mt-1 tabular-nums">{payload.periodLabel}</p>
              )}
            </div>

            {/* Sections */}
            <div className="space-y-6">
              {payload.sections.map((sec, idx) => (
                <section key={idx} className="space-y-3">
                  {sec.heading && (
                    <h2 className="font-display text-sm font-semibold text-slate-900 border-b border-slate-200 pb-1.5">
                      {sec.heading}
                    </h2>
                  )}

                  {sec.summary && sec.summary.length > 0 && (
                    <div
                      className={`print-avoid-break grid gap-3 ${
                        sec.summary.length <= 2
                          ? 'grid-cols-2'
                          : sec.summary.length === 3
                            ? 'grid-cols-3'
                            : 'grid-cols-2 sm:grid-cols-4'
                      }`}
                    >
                      {sec.summary.map((item, sIdx) => (
                        <div
                          key={sIdx}
                          className="border border-slate-200 rounded-md px-3.5 py-2.5 bg-slate-50/60"
                        >
                          <p className="text-[11px] text-slate-500">{item.label}</p>
                          <p
                            className={`font-mono text-sm font-semibold tabular-nums mt-0.5 ${
                              item.tone === 'green'
                                ? 'text-emerald-700'
                                : item.tone === 'red'
                                  ? 'text-[#B91C1C]'
                                  : item.tone === 'amber'
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                            }`}
                          >
                            {item.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {sec.paragraphs && sec.paragraphs.length > 0 && (
                    <div className="space-y-2 text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {sec.paragraphs.map((p, pIdx) => (
                        <p key={pIdx}>{p}</p>
                      ))}
                    </div>
                  )}

                  {sec.columns && sec.rows && (
                    sec.rows.length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-4 text-center border border-slate-200 rounded-md">
                        {sec.emptyMessage || 'Tidak ada data untuk periode atau filter ini.'}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px] sm:text-xs border border-slate-300">
                          <thead>
                            <tr className="bg-slate-100 text-slate-800">
                              {sec.columns.map((col, cIdx) => (
                                <th
                                  key={cIdx}
                                  className={`border border-slate-300 px-2.5 py-2 font-semibold ${
                                    col.align === 'right'
                                      ? 'text-right'
                                      : col.align === 'center'
                                        ? 'text-center'
                                        : 'text-left'
                                  } ${col.className || ''}`}
                                >
                                  {col.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {sec.rows.map((row, rIdx) => (
                              <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50/50' : ''}>
                                {row.map((cell, cIdx) => {
                                  const col = sec.columns?.[cIdx];
                                  return (
                                    <td
                                      key={cIdx}
                                      className={`border border-slate-300 px-2.5 py-1.5 align-top whitespace-pre-line ${
                                        col?.align === 'right'
                                          ? 'text-right'
                                          : col?.align === 'center'
                                            ? 'text-center'
                                            : 'text-left'
                                      } ${col?.mono ? 'font-mono tabular-nums' : ''} ${
                                        col?.className || ''
                                      }`}
                                    >
                                      {cell}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}
                </section>
              ))}
            </div>

            {/* Signatory block */}
            {sig && (
              <footer className="print-avoid-break mt-10 pt-2">
                <div className="grid grid-cols-2 gap-8 text-xs text-slate-800">
                  <div className="text-center">
                    <p className="text-slate-600 mb-0.5">Mengetahui,</p>
                    <p className="font-medium">{sig.leftRole}</p>
                    <div className="h-16" />
                    <p className="font-semibold underline underline-offset-2">
                      {resolvedLeftName || '____________________________'}
                    </p>
                    {resolvedLeftSubtext && (
                      <p className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
                        {resolvedLeftSubtext}
                      </p>
                    )}
                  </div>
                  <div className="text-center">
                    <p className="text-slate-600 mb-0.5">
                      {resolvedCity ? `${resolvedCity}, ` : ''}
                      {formatLongDateID(sig.dateISO)}
                    </p>
                    <p className="font-medium">{sig.rightRole}</p>
                    <div className="h-16" />
                    <p className="font-semibold underline underline-offset-2">
                      {resolvedRightName || '____________________________'}
                    </p>
                  </div>
                </div>
              </footer>
            )}

            {settings.footerNote.trim() && (
              <div className="mt-8 pt-3 border-t border-slate-200 text-center text-[10px] text-slate-400">
                {settings.footerNote.trim()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
