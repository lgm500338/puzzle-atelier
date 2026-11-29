import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { UIStrings } from '../i18n/translations';

interface PWAInstallButtonProps {
  t: UIStrings;
  isLight?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ t, isLight = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const btnSurface = isLight
    ? 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
    : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold active:scale-[0.98] transition whitespace-nowrap shrink-0 ${btnSurface}`}
      >
        <Download className="w-3.5 h-3.5 text-amber-500" />
        <span className="hidden sm:inline">{t.installApp}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold active:scale-[0.98] transition whitespace-nowrap shrink-0 ${btnSurface}`}
          aria-label={t.addToHome}
        >
          <Smartphone className="w-3.5 h-3.5 text-amber-500" />
          <span className="hidden sm:inline">{t.addToHome}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
            <div
              className={`w-full max-w-sm rounded-3xl border p-6 shadow-2xl ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'bg-slate-900 border-slate-800 text-slate-100'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {t.addToHome}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full ${
                    isLight
                      ? 'text-slate-500 hover:bg-slate-100'
                      : 'text-slate-400 hover:bg-slate-800'
                  }`}
                  aria-label={t.close}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className={`text-sm leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                1. Safari <strong>Share</strong> → <strong>Add to Home Screen</strong>
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-amber-500 text-slate-950 text-sm font-bold hover:bg-amber-400 transition"
              >
                {t.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
