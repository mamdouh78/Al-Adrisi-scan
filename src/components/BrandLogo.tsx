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
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
        <img
          src={appIconUrl}
          alt={isRtl ? 'أيقونة I-Scan' : 'I-Scan Icon'}
          referrerPolicy="no-referrer"
          className="w-10 h-10 sm:w-12 sm:h-12 object-contain shrink-0"
        />
        <div className="flex items-baseline gap-1 sm:gap-1.5 min-w-0 whitespace-nowrap">
          <span className="text-sm sm:text-base lg:text-lg font-display font-extrabold tracking-tight text-slate-900 truncate">
            I-Scan
          </span>
          <span className="hidden min-[400px]:inline text-[11px] font-mono-num font-semibold text-teal-700 shrink-0">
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
          alt={isRtl ? 'أيقونة تطبيق I-Scan' : 'I-Scan App Icon'}
          referrerPolicy="no-referrer"
          className="w-28 h-28 sm:w-32 sm:h-32 object-contain shrink-0"
        />

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-xl font-display font-extrabold text-slate-900">
              I-Scan
            </h3>
            <span className="text-xs font-mono-num font-bold text-teal-700">
              {isRtl ? `الإصدار ${APP_VERSION}` : `Version ${APP_VERSION}`}
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-500 tracking-wide">
            {isRtl
              ? 'I-Scan · ماسح ذكي للمستندات والبطاقات'
              : 'I-Scan · Smart Document & ID Scanner'}
          </p>
          <p className="text-sm font-bold text-teal-800 pt-0.5">
            {isRtl ? DESIGNER_CREDIT_AR : DESIGNER_CREDIT_EN}
          </p>
        </div>
      </div>
    </div>
  );
};
