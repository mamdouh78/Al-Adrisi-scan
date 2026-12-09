import React from 'react';
import appIconUrl from '../assets/images/al_idrisi_icon.png';
import {
  APP_VERSION,
  DESIGNER_CREDIT_AR,
  DESIGNER_CREDIT_EN,
} from '../config/appInfo';
import { Language } from '../types';

interface BrandLogoProps {
  lang: Language;
  variant?: 'compact' | 'showcase';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ lang, variant = 'compact' }) => {
  const isRtl = lang === 'ar';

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
    <div className="bg-white border border-slate-200 rounded-3xl p-5">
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
            {isRtl
              ? 'Al-Idrisi Scan · Smart Document & ID Scanner'
              : 'الإدريسي سكان · ماسح المستندات والبطاقات'}
          </p>
          <p className="text-sm font-bold text-teal-800 pt-0.5">
            {isRtl ? DESIGNER_CREDIT_AR : DESIGNER_CREDIT_EN}
          </p>
        </div>
      </div>
    </div>
  );
};
