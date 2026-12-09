import React, { useState } from 'react';
import { Delete, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import { Language } from '../types';
import { saveNewPin, verifyPinCode } from '../utils/securityLock';

interface LockScreenModalProps {
  lang: Language;
  mode: 'unlock-app' | 'setup' | 'disable' | 'unlock-action';
  titleOverride?: string;
  onSuccess: () => void;
  onCancel?: () => void;
}

export const LockScreenModal: React.FC<LockScreenModalProps> = ({
  lang,
  mode,
  titleOverride,
  onSuccess,
  onCancel,
}) => {
  const isRtl = lang === 'ar';
  const [pin, setPin] = useState('');
  const [confirmStep, setConfirmStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDigit = async (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError(null);

    if (next.length === 4) {
      if (mode === 'setup') {
        if (!confirmStep) {
          setConfirmStep(next);
          setPin('');
          return;
        }
        if (confirmStep !== next) {
          setError(isRtl ? 'الرمزان غير متطابقين، أعد المحاولة' : 'PINs do not match, try again');
          setConfirmStep(null);
          setPin('');
          return;
        }
        await saveNewPin(next);
        onSuccess();
        return;
      }

      const valid = await verifyPinCode(next);
      if (valid) {
        onSuccess();
      } else {
        setError(isRtl ? 'رمز PIN غير صحيح' : 'Incorrect PIN');
        setPin('');
      }
    }
  };

  const title =
    titleOverride ??
    (mode === 'setup'
      ? confirmStep
        ? isRtl
          ? 'تأكيد رمز القفل الجديد'
          : 'Confirm New PIN'
        : isRtl
          ? 'تعيين رمز قفل من 4 أرقام'
          : 'Set 4-Digit Security PIN'
      : mode === 'disable'
        ? isRtl
          ? 'أدخل الرمز الحالي لإلغاء القفل'
          : 'Enter Current PIN to Disable'
        : isRtl
          ? 'التطبيق مقفل — أدخل رمز PIN'
          : 'Vault Locked — Enter PIN');

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-xs bg-white border border-slate-200 rounded-3xl p-6 space-y-5 text-center shadow-2xl relative">
        {onCancel && mode !== 'unlock-app' && (
          <button
            type="button"
            onClick={onCancel}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="absolute top-4 end-4 min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
          {mode === 'setup' ? (
            <ShieldCheck className="w-7 h-7" />
          ) : mode === 'disable' ? (
            <Unlock className="w-7 h-7" />
          ) : (
            <Lock className="w-7 h-7" />
          )}
        </div>

        <div className="space-y-1">
          <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">
            {isRtl
              ? 'حماية محلية لملفاتك ومستنداتك الخاصة'
              : 'Local protection for your scanned documents'}
          </p>
        </div>

        {/* 4-dot PIN indicator */}
        <div className="flex items-center justify-center gap-3.5 py-1" dir="ltr">
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border-2 transition-colors ${
                idx < pin.length
                  ? 'bg-teal-700 border-teal-700'
                  : 'bg-slate-100 border-slate-300'
              }`}
            />
          ))}
        </div>

        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

        {/* Touch Keypad */}
        <div className="grid grid-cols-3 gap-2.5" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-lg font-mono-num font-bold text-slate-900 transition-transform cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-lg font-mono-num font-bold text-slate-900 transition-transform cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPin((p) => p.slice(0, -1))}
            aria-label={isRtl ? 'مسح' : 'Backspace'}
            className="min-h-[52px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 flex items-center justify-center transition-transform cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
