import React from 'react';
import { Download } from 'lucide-react';
import appIconUrl from '../assets/images/al_idrisi_icon.png';
import {
  APP_VERSION,
  DESIGNER_CREDIT_AR,
  DESIGNER_CREDIT_EN,
} from '../config/appInfo';
import { Language } from '../types';
import { triggerBlobDownload } from '../utils/exportUtils';

interface BrandLogoProps {
  lang: Language;
  variant?: 'compact' | 'showcase';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ lang, variant = 'compact' }) => {
  const isRtl = lang === 'ar';

  const handleDownloadIcon = async () => {
    try {
      const res = await fetch(appIconUrl);
      const blob = await res.blob();
      triggerBlobDownload(blob, `al-idrisi-scan-icon-${APP_VERSION}.png`);
    } catch {
      // ignore
    }
  };

  const handleDownloadLogoSvg = () => {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="840" height="260" viewBox="0 0 840 260" dir="rtl">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f766e"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="beamGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#14b8a6" stop-opacity="0.1"/>
      <stop offset="50%" stop-color="#2dd4bf" stop-opacity="1"/>
      <stop offset="100%" stop-color="#14b8a6" stop-opacity="0.1"/>
    </linearGradient>
  </defs>
  <rect width="840" height="260" rx="28" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <rect x="610" y="34" width="192" height="192" rx="44" fill="url(#bgGrad)"/>
  <path d="M664 68h58l30 30v82a10 10 0 0 1-10 10h-78a10 10 0 0 1-10-10V78a10 10 0 0 1 10-10z" fill="#ffffff"/>
  <path d="M722 68v24a6 6 0 0 0 6 6h24" fill="#cbd5e1"/>
  <path d="M678 104v-12h16M720 92h16v12M678 156v12h16M720 168h16v-12" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
  <rect x="632" y="126" width="148" height="8" rx="4" fill="url(#beamGrad)"/>
  <text x="576" y="106" text-anchor="end" font-family="Cairo, Arial, sans-serif" font-size="48" font-weight="800" fill="#0f172a">الإدريسي سكان</text>
  <text x="576" y="148" text-anchor="end" font-family="system-ui, Arial, sans-serif" font-size="22" font-weight="700" fill="#0f766e">Al-Idrisi Scan · ${APP_VERSION}</text>
  <text x="576" y="192" text-anchor="end" font-family="Cairo, Arial, sans-serif" font-size="21" font-weight="600" fill="#475569">${DESIGNER_CREDIT_AR}</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `al-idrisi-scan-logo-${APP_VERSION}.svg`);
  };

  if (variant === 'compact') {
    return (
      <div className="flex items-center gap-2 shrink-0">
        <img
          src={appIconUrl}
          alt={isRtl ? 'أيقونة الإدريسي سكان' : 'Al-Idrisi Scan Icon'}
          referrerPolicy="no-referrer"
          className="w-8 h-8 rounded-xl object-cover shadow-sm border border-slate-200/70 shrink-0"
        />
        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span className="text-base lg:text-lg font-display font-extrabold tracking-tight text-slate-900">
            {isRtl ? 'الإدريسي سكان' : 'Al-Idrisi Scan'}
          </span>
          <span className="text-[11px] font-mono-num font-semibold text-teal-700">
            {APP_VERSION}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <img
          src={appIconUrl}
          alt={isRtl ? 'أيقونة تطبيق الإدريسي سكان' : 'Al-Idrisi Scan App Icon'}
          referrerPolicy="no-referrer"
          className="w-20 h-20 rounded-2xl object-cover shadow-md border border-slate-200 shrink-0"
        />

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-xl font-display font-extrabold text-slate-900">
              {isRtl ? 'الإدريسي سكان' : 'Al-Idrisi Scan'}
            </h3>
            <span className="text-xs font-mono-num font-bold text-teal-700">
              {isRtl ? `الإصدار ${APP_VERSION}` : `Version ${APP_VERSION}`}
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-500 tracking-wide">
            {isRtl ? 'Al-Idrisi Scan · Smart Document & ID Scanner' : 'الإدريسي سكان · ماسح المستندات والبطاقات'}
          </p>
          <p className="text-sm font-bold text-teal-800 pt-0.5">
            {isRtl ? DESIGNER_CREDIT_AR : DESIGNER_CREDIT_EN}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={handleDownloadIcon}
          className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 text-teal-700 shrink-0" />
          <span>{isRtl ? 'تحميل الأيقونة' : 'Download Icon'}</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadLogoSvg}
          className="min-h-[42px] px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{isRtl ? 'تحميل الشعار SVG' : 'Download Logo SVG'}</span>
        </button>
      </div>
    </div>
  );
};
