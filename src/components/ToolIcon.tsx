import React from 'react';

export type VisualToolIconId =
  | 'to-word'
  | 'to-excel'
  | 'to-ppt'
  | 'to-pdf'
  | 'long-image'
  | 'import-photos'
  | 'import-files'
  | 'signature'
  | 'watermark'
  | 'merge-pdf'
  | 'extract-pdf'
  | 'reorder-pages'
  | 'compress-pdf'
  | 'print-doc'
  | 'app-lock'
  | 'erase-marks'
  | 'smart-erase'
  | 'enhance-docs'
  | 'translate'
  | 'restore-original'
  | 'id-card'
  | 'id-photo'
  | 'extract-text'
  | 'scan-books'
  | 'whiteboard'
  | 'timestamp-stamp'
  | 'qr-scan'
  | 'smart-scan'
  | 'sample-doc'
  | 'all-tools'
  | 'new-folder'
  | 'scan-device';

interface ToolIconProps {
  id: VisualToolIconId;
  size?: 'sm' | 'md';
}

const CONTAINER_THEMES: Record<VisualToolIconId, string> = {
  'to-word': 'bg-blue-50 border-blue-200/70',
  'to-excel': 'bg-emerald-50 border-emerald-200/70',
  'to-ppt': 'bg-orange-50 border-orange-200/70',
  'to-pdf': 'bg-rose-50 border-rose-200/70',
  'long-image': 'bg-sky-50 border-sky-200/70',
  'import-photos': 'bg-teal-50 border-teal-200/70',
  'import-files': 'bg-indigo-50 border-indigo-200/70',
  signature: 'bg-teal-50 border-teal-200/70',
  watermark: 'bg-indigo-50 border-indigo-200/70',
  'merge-pdf': 'bg-sky-50 border-sky-200/70',
  'extract-pdf': 'bg-violet-50 border-violet-200/70',
  'reorder-pages': 'bg-emerald-50 border-emerald-200/70',
  'compress-pdf': 'bg-amber-50 border-amber-200/70',
  'print-doc': 'bg-slate-100 border-slate-200/90',
  'app-lock': 'bg-emerald-50 border-emerald-200/70',
  'erase-marks': 'bg-indigo-50 border-indigo-200/70',
  'smart-erase': 'bg-cyan-50 border-cyan-200/70',
  'enhance-docs': 'bg-teal-50 border-teal-200/70',
  translate: 'bg-sky-50 border-sky-200/70',
  'restore-original': 'bg-rose-50 border-rose-200/70',
  'id-card': 'bg-sky-50 border-sky-200/70',
  'id-photo': 'bg-indigo-50 border-indigo-200/70',
  'extract-text': 'bg-teal-50 border-teal-200/70',
  'scan-books': 'bg-emerald-50 border-emerald-200/70',
  whiteboard: 'bg-amber-50 border-amber-200/70',
  'timestamp-stamp': 'bg-amber-50 border-amber-200/70',
  'qr-scan': 'bg-slate-100 border-slate-200/90',
  'smart-scan': 'bg-teal-50 border-teal-200/80',
  'sample-doc': 'bg-amber-50 border-amber-200/70',
  'all-tools': 'bg-slate-100 border-slate-200/90',
  'new-folder': 'bg-sky-50 border-sky-200/70',
  'scan-device': 'bg-teal-50 border-teal-200/70',
};

export const ToolIcon: React.FC<ToolIconProps> = ({ id, size = 'md' }) => {
  const boxClass =
    size === 'sm'
      ? 'w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 icon-gleam transition-all duration-300 group-hover:-translate-y-1 group-hover:scale-105 group-hover:shadow-sm group-active:scale-95'
      : 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border shadow-xs flex items-center justify-center shrink-0 icon-gleam transition-all duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-105 group-hover:shadow-md group-active:scale-90';

  const svgClass =
    size === 'sm'
      ? 'w-6 h-6 sm:w-7 sm:h-7 transition-transform duration-300 ease-out group-hover:scale-110'
      : 'w-7 h-7 sm:w-9 sm:h-9 transition-transform duration-300 ease-out group-hover:scale-110 group-hover:rotate-1';

  return (
    <div className={`${boxClass} ${CONTAINER_THEMES[id]}`}>
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={svgClass}
        aria-hidden="true"
      >
        {renderIconArtwork(id)}
      </svg>
    </div>
  );
};

function renderIconArtwork(id: VisualToolIconId): React.ReactNode {
  switch (id) {
    case 'to-word':
      return (
        <>
          <path
            d="M13 7h15l9 9v23a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z"
            fill="#ffffff"
            stroke="#2563EB"
            strokeWidth="2.2"
          />
          <path d="M28 7v7a2 2 0 0 0 2 2h7" fill="#DBEAFE" stroke="#2563EB" strokeWidth="2" strokeLinejoin="round" />
          <rect x="6" y="18" width="22" height="16" rx="4" fill="#2563EB" />
          <path
            d="M11 22l2.3 8L17 23l3.7 7L23 22"
            stroke="#ffffff"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M31 24h3M31 29h3M15 37h17" stroke="#93C5FD" strokeWidth="2.2" strokeLinecap="round" />
        </>
      );

    case 'to-excel':
      return (
        <>
          <path
            d="M14 7h22a3 3 0 0 1 3 3v28a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z"
            fill="#ffffff"
            stroke="#059669"
            strokeWidth="2.2"
          />
          <path d="M23 15h11v18H23z" fill="#D1FAE5" />
          <path d="M23 21h11M23 27h11M28.5 15v18" stroke="#10B981" strokeWidth="1.8" />
          <rect x="6" y="16" width="20" height="16" rx="4" fill="#059669" />
          <path
            d="M12.5 20.5l7 7M19.5 20.5l-7 7"
            stroke="#ffffff"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      );

    case 'to-ppt':
      return (
        <>
          <rect x="11" y="9" width="29" height="25" rx="4" fill="#ffffff" stroke="#EA580C" strokeWidth="2.2" />
          <path d="M20 38h11M25.5 34v4" stroke="#EA580C" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="32" cy="21" r="5" fill="#FED7AA" stroke="#EA580C" strokeWidth="1.8" />
          <path d="M32 16v5h5" stroke="#EA580C" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="6" y="15" width="19" height="16" rx="4" fill="#EA580C" />
          <path
            d="M12 27v-8h4.2a2.5 2.5 0 0 1 0 5H12"
            stroke="#ffffff"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'to-pdf':
      return (
        <>
          <path
            d="M13 7h15l9 9v23a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z"
            fill="#ffffff"
            stroke="#E11D48"
            strokeWidth="2.2"
          />
          <path d="M28 7v7a2 2 0 0 0 2 2h7" fill="#FFE4E6" stroke="#E11D48" strokeWidth="2" strokeLinejoin="round" />
          <path d="M16 14h8M16 19h14" stroke="#FDA4AF" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="7" y="23" width="32" height="13" rx="4" fill="#E11D48" />
          <text
            x="23"
            y="32.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="system-ui, sans-serif"
          >
            PDF
          </text>
        </>
      );

    case 'long-image':
      return (
        <>
          <rect x="13" y="5" width="22" height="38" rx="4" fill="#ffffff" stroke="#0284C7" strokeWidth="2.2" />
          <rect x="17" y="9" width="14" height="9" rx="2" fill="#BAE6FD" />
          <path d="M17 22h14M17 26h10M17 32h14M17 36h11" stroke="#0284C7" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M8 19v10M8 29l-2.5-2.5M8 29l2.5-2.5" stroke="#0284C7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="38" cy="36" r="6.5" fill="#0284C7" />
          <path d="M35.5 36l2 2 3.5-4" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'import-photos':
      return (
        <>
          <rect x="9" y="12" width="26" height="23" rx="4" fill="#CCFBF1" stroke="#0F766E" strokeWidth="2" transform="rotate(-6 9 12)" />
          <rect x="10" y="13" width="27" height="23" rx="4" fill="#ffffff" stroke="#0F766E" strokeWidth="2.2" />
          <circle cx="17.5" cy="20" r="2.6" fill="#F59E0B" />
          <path
            d="M12.5 33l7.5-7.5 4.8 4.5 4.2-4 5.5 7H12.5z"
            fill="#14B8A6"
          />
          <circle cx="36.5" cy="35.5" r="7" fill="#0F766E" stroke="#ffffff" strokeWidth="2" />
          <path d="M36.5 32.5v6M33.5 35.5h6" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
        </>
      );

    case 'import-files':
      return (
        <>
          <path
            d="M8 13a3 3 0 0 1 3-3h9l3 4h14a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V13z"
            fill="#E0E7FF"
            stroke="#4F46E5"
            strokeWidth="2.2"
          />
          <rect x="16" y="7" width="16" height="17" rx="2.5" fill="#ffffff" stroke="#4F46E5" strokeWidth="2" />
          <path d="M10 21h28l-2.5 16a2.5 2.5 0 0 1-2.5 2H13a2.5 2.5 0 0 1-2.5-2L10 21z" fill="#4F46E5" />
          <path d="M24 12v13M20 21l4 4 4-4" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'signature':
      return (
        <>
          <rect x="8" y="10" width="32" height="28" rx="4" fill="#ffffff" stroke="#0F766E" strokeWidth="2.2" />
          <path
            d="M13 30c3-6 5.5-8 7-3s3.5 3.5 6.5-1.5c2-3.5 4.5-1.5 7.5 2.5"
            stroke="#0F766E"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M13 34h22" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M32 7l6 6-11 11-6.5 1 1-6.5L32 7z"
            fill="#F59E0B"
            stroke="#0F172A"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </>
      );

    case 'watermark':
      return (
        <>
          <rect x="10" y="7" width="24" height="31" rx="3.5" fill="#ffffff" stroke="#6366F1" strokeWidth="2" />
          <path d="M15 14h14M15 19h10" stroke="#C7D2FE" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M21 28a5.5 5.5 0 0 1 11 0v3H21v-3z" fill="#4F46E5" />
          <path d="M25 22v-4a3 3 0 0 1 6 0v4" stroke="#4F46E5" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="18" y="31" width="21" height="6" rx="2" fill="#4338CA" />
          <path d="M16 40h25" stroke="#818CF8" strokeWidth="2.5" strokeLinecap="round" />
        </>
      );

    case 'merge-pdf':
      return (
        <>
          <rect x="7" y="12" width="16" height="22" rx="3" fill="#ffffff" stroke="#0284C7" strokeWidth="2.1" />
          <rect x="25" y="12" width="16" height="22" rx="3" fill="#E0F2FE" stroke="#0284C7" strokeWidth="2.1" />
          <path d="M11 18h8M11 23h6M29 18h8M29 23h6" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
          <circle cx="24" cy="31" r="8" fill="#0284C7" stroke="#ffffff" strokeWidth="2" />
          <path d="M20.5 31h7M24 27.5v7" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
        </>
      );

    case 'extract-pdf':
      return (
        <>
          <rect x="10" y="9" width="20" height="27" rx="3" fill="#EDE9FE" stroke="#7C3AED" strokeWidth="2" />
          <rect x="18" y="13" width="20" height="27" rx="3" fill="#ffffff" stroke="#7C3AED" strokeWidth="2.2" />
          <path d="M23 20h10M23 25h8" stroke="#A78BFA" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="14" cy="33" r="4" fill="#ffffff" stroke="#7C3AED" strokeWidth="2.2" />
          <circle cx="14" cy="23" r="4" fill="#ffffff" stroke="#7C3AED" strokeWidth="2.2" />
          <path d="M17.5 25l12 6M17.5 31l12-6" stroke="#7C3AED" strokeWidth="2.2" strokeLinecap="round" />
        </>
      );

    case 'reorder-pages':
      return (
        <>
          <rect x="8" y="8" width="15" height="20" rx="3" fill="#ffffff" stroke="#059669" strokeWidth="2.2" />
          <rect x="25" y="20" width="15" height="20" rx="3" fill="#D1FAE5" stroke="#059669" strokeWidth="2.2" />
          <text x="15.5" y="21" textAnchor="middle" fill="#059669" fontSize="10" fontWeight="800">1</text>
          <text x="32.5" y="33" textAnchor="middle" fill="#065F46" fontSize="10" fontWeight="800">2</text>
          <path d="M28 12h6v6M34 12l-6 6" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 36h6v-6M14 36l6-6" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'compress-pdf':
      return (
        <>
          <rect x="13" y="11" width="22" height="26" rx="3.5" fill="#ffffff" stroke="#D97706" strokeWidth="2.2" />
          <rect x="16" y="20" width="16" height="9" rx="2" fill="#D97706" />
          <text x="24" y="27" textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="800">PDF</text>
          <path d="M5 24h7m0 0l-3-3m3 3l-3 3" stroke="#B45309" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M43 24h-7m0 0l3-3m-3 3l3 3" stroke="#B45309" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'print-doc':
      return (
        <>
          <rect x="14" y="7" width="20" height="11" rx="2" fill="#ffffff" stroke="#334155" strokeWidth="2.1" />
          <rect x="7" y="17" width="34" height="16" rx="4" fill="#334155" />
          <circle cx="34" cy="23" r="1.8" fill="#34D399" />
          <rect x="13" y="26" width="22" height="15" rx="2" fill="#ffffff" stroke="#0F766E" strokeWidth="2.1" />
          <path d="M17 31h14M17 35h10" stroke="#0F766E" strokeWidth="2" strokeLinecap="round" />
        </>
      );

    case 'app-lock':
      return (
        <>
          <path
            d="M24 6l14 5v11c0 9.5-5.8 16.5-14 20-8.2-3.5-14-10.5-14-20V11l14-5z"
            fill="#D1FAE5"
            stroke="#059669"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <rect x="17" y="21" width="14" height="11" rx="2.5" fill="#059669" />
          <path d="M20 21v-3a4 4 0 0 1 8 0v3" stroke="#065F46" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="24" cy="26.5" r="1.6" fill="#ffffff" />
        </>
      );

    case 'erase-marks':
      return (
        <>
          <rect x="10" y="8" width="28" height="32" rx="3.5" fill="#ffffff" stroke="#4F46E5" strokeWidth="2.1" />
          <path d="M15 15h18" stroke="#CBD5E1" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="15" y="20" width="18" height="4.5" rx="1.5" fill="#1E293B" />
          <rect x="15" y="27" width="12" height="4.5" rx="1.5" fill="#1E293B" />
          <circle cx="35" cy="34" r="7" fill="#4F46E5" stroke="#ffffff" strokeWidth="2" />
          <path d="M31.5 34.5c1.8-2.4 5.2-2.4 7 0M32 37l6-5.5" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
        </>
      );

    case 'smart-erase':
      return (
        <>
          <rect x="9" y="9" width="26" height="30" rx="3.5" fill="#ffffff" stroke="#0891B2" strokeWidth="2" />
          <path d="M14 16h16M14 22h11" stroke="#BAE6FD" strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M27 20l10 10-8.5 8.5a3 3 0 0 1-4.2 0l-5.8-5.8a3 3 0 0 1 0-4.2L27 20z"
            fill="#F43F5E"
            stroke="#0F172A"
            strokeWidth="1.8"
          />
          <path d="M22 25l10 10" stroke="#ffffff" strokeWidth="1.8" />
          <path d="M13 35h9" stroke="#0891B2" strokeWidth="2.4" strokeLinecap="round" />
        </>
      );

    case 'enhance-docs':
      return (
        <>
          <rect x="9" y="8" width="24" height="31" rx="3.5" fill="#ffffff" stroke="#0F766E" strokeWidth="2.2" />
          <path d="M14 16h14M14 22h14M14 28h9" stroke="#14B8A6" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M25 38l13-13" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M35 28l3-3" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" />
          <path
            d="M36 9l1.2 3.2L40.5 13l-3.3 1.2L36 17.5l-1.2-3.3L31.5 13l3.3-.8L36 9z"
            fill="#F59E0B"
          />
        </>
      );

    case 'translate':
      return (
        <>
          <rect x="8" y="8" width="20" height="19" rx="4" fill="#0284C7" />
          <text x="18" y="21.5" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="800">ع</text>
          <rect x="20" y="21" width="20" height="19" rx="4" fill="#ffffff" stroke="#0284C7" strokeWidth="2.2" />
          <text x="30" y="34.5" textAnchor="middle" fill="#0284C7" fontSize="11.5" fontWeight="800">A</text>
          <path d="M32 10h6v6M16 38h-6v-6" stroke="#0EA5E9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'restore-original':
      return (
        <>
          <rect x="13" y="10" width="22" height="28" rx="3.5" fill="#ffffff" stroke="#E11D48" strokeWidth="2.1" />
          <circle cx="20" cy="18" r="2.3" fill="#FB7185" />
          <path d="M16 32l6-6 4 4 3-3 3 5H16z" fill="#FDA4AF" />
          <path
            d="M11 24a13 13 0 1 1 3.8 9.2"
            stroke="#E11D48"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path d="M7 20l4 5 4.5-4" stroke="#E11D48" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'id-card':
      return (
        <>
          <rect x="6" y="12" width="36" height="24" rx="4" fill="#ffffff" stroke="#0284C7" strokeWidth="2.2" />
          <rect x="10" y="17" width="10" height="12" rx="2" fill="#BAE6FD" />
          <circle cx="15" cy="21" r="2.2" fill="#0284C7" />
          <path d="M12 27c0-1.6 1.3-2.5 3-2.5s3 .9 3 2.5" stroke="#0284C7" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M24 19h13M24 24h10M24 29h7" stroke="#0284C7" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="33" y="27" width="5" height="4" rx="1" fill="#F59E0B" />
        </>
      );

    case 'id-photo':
      return (
        <>
          <rect x="11" y="7" width="26" height="34" rx="4" fill="#E0E7FF" stroke="#4F46E5" strokeWidth="2.2" />
          <rect x="15" y="11" width="18" height="22" rx="2" fill="#ffffff" />
          <circle cx="24" cy="19" r="4" fill="#4F46E5" />
          <path d="M17.5 31c0-3.3 2.9-5.2 6.5-5.2s6.5 1.9 6.5 5.2" fill="#4F46E5" />
          <path d="M15 36.5h18" stroke="#4F46E5" strokeWidth="2" strokeLinecap="round" />
        </>
      );

    case 'extract-text':
      return (
        <>
          <path d="M9 16V11a2 2 0 0 1 2-2h5M32 9h5a2 2 0 0 1 2 2v5M9 32v5a2 2 0 0 0 2 2h5M39 32v5a2 2 0 0 1-2 2h-5" stroke="#0F766E" strokeWidth="2.6" strokeLinecap="round" />
          <rect x="13" y="13" width="22" height="22" rx="3" fill="#ffffff" />
          <path d="M18 19h12M24 19v11" stroke="#0F766E" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M14 25h20" stroke="#14B8A6" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 2" />
        </>
      );

    case 'scan-books':
      return (
        <>
          <path
            d="M7 12c6 0 13 1.5 17 4 4-2.5 11-4 17-4v24c-6 0-13 1.5-17 4-4-2.5-11-4-17-4V12z"
            fill="#ffffff"
            stroke="#059669"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M24 16v24" stroke="#059669" strokeWidth="2.2" />
          <path d="M11 19h8M11 24h8M11 29h6M29 19h8M29 24h8M29 29h6" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
        </>
      );

    case 'whiteboard':
      return (
        <>
          <rect x="7" y="9" width="34" height="22" rx="3" fill="#ffffff" stroke="#D97706" strokeWidth="2.2" />
          <path d="M14 39l6-8M34 39l-6-8M24 31v8" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M13 24l6-6 5 4 9-8" stroke="#0F766E" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="33" cy="14" r="2.2" fill="#F59E0B" />
        </>
      );

    case 'timestamp-stamp':
      return (
        <>
          <rect x="8" y="10" width="26" height="26" rx="4" fill="#ffffff" stroke="#D97706" strokeWidth="2.2" />
          <path d="M8 18h26M15 7v5M27 7v5" stroke="#D97706" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M13 24h7M13 29h5" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="33" cy="32" r="8.5" fill="#D97706" stroke="#ffffff" strokeWidth="2" />
          <path d="M33 28v4.5l3 1.5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'qr-scan':
      return (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2" fill="#0F172A" />
          <rect x="12" y="12" width="5" height="5" rx="0.8" fill="#ffffff" />
          <rect x="28" y="9" width="11" height="11" rx="2" fill="#0F172A" />
          <rect x="31" y="12" width="5" height="5" rx="0.8" fill="#ffffff" />
          <rect x="9" y="28" width="11" height="11" rx="2" fill="#0F172A" />
          <rect x="12" y="31" width="5" height="5" rx="0.8" fill="#ffffff" />
          <rect x="27" y="27" width="5" height="5" rx="1" fill="#0F766E" />
          <rect x="34" y="27" width="5" height="5" rx="1" fill="#0F172A" />
          <rect x="27" y="34" width="5" height="5" rx="1" fill="#0F172A" />
          <rect x="34" y="34" width="5" height="5" rx="1" fill="#14B8A6" />
          <path d="M7 24h34" stroke="#14B8A6" strokeWidth="2.4" strokeLinecap="round" />
        </>
      );

    case 'smart-scan':
      return (
        <>
          <path d="M9 16V11a2 2 0 0 1 2-2h5M32 9h5a2 2 0 0 1 2 2v5M9 32v5a2 2 0 0 0 2 2h5M39 32v5a2 2 0 0 1-2 2h-5" stroke="#0F766E" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="14" y="12" width="20" height="24" rx="2.5" fill="#ffffff" stroke="#0F766E" strokeWidth="2" />
          <path d="M18 18h12M18 29h8" stroke="#99F6E4" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M10 24h28" stroke="#14B8A6" strokeWidth="2.8" strokeLinecap="round" />
        </>
      );

    case 'sample-doc':
      return (
        <>
          <rect x="10" y="8" width="24" height="31" rx="3.5" fill="#ffffff" stroke="#D97706" strokeWidth="2.2" />
          <path d="M15 16h14M15 22h14M15 28h10" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M35 23l1.4 3.6 3.6 1.4-3.6 1.4L35 33l-1.4-3.6L30 28l3.6-1.4L35 23z"
            fill="#F59E0B"
            stroke="#ffffff"
            strokeWidth="1"
          />
        </>
      );

    case 'all-tools':
      return (
        <>
          <rect x="9" y="9" width="13" height="13" rx="3.5" fill="#0F766E" />
          <rect x="26" y="9" width="13" height="13" rx="3.5" fill="#0284C7" />
          <rect x="9" y="26" width="13" height="13" rx="3.5" fill="#F59E0B" />
          <rect x="26" y="26" width="13" height="13" rx="3.5" fill="#E11D48" />
        </>
      );

    case 'new-folder':
      return (
        <>
          <path
            d="M8 14a3 3 0 0 1 3-3h9l3 3.5h14a3 3 0 0 1 3 3V35a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V14z"
            fill="#BAE6FD"
            stroke="#0284C7"
            strokeWidth="2.2"
          />
          <circle cx="34" cy="33" r="7" fill="#0284C7" stroke="#ffffff" strokeWidth="2" />
          <path d="M34 30v6M31 33h6" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
        </>
      );

    case 'scan-device':
      return (
        <>
          <rect x="7" y="10" width="34" height="20" rx="3" fill="#ffffff" stroke="#0F766E" strokeWidth="2.2" />
          <path d="M12 16h12M12 21h8" stroke="#14B8A6" strokeWidth="2" strokeLinecap="round" />
          <circle cx="33" cy="20" r="3" fill="#F59E0B" />
          <rect x="11" y="30" width="26" height="8" rx="2" fill="#0F766E" />
          <path d="M18 6l12 4" stroke="#0F766E" strokeWidth="2" strokeLinecap="round" />
        </>
      );
  }
}
