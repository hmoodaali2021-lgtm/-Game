import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/game';

export const PWAInstallButton: React.FC<{ lang: Language; compact?: boolean }> = ({ lang, compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="text-xs text-[#98a6b5]">
        {lang === 'ar' ? 'التطبيق مثبّت' : 'App installed'}
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`inline-flex items-center gap-2 rounded-lg bg-[#c9a24b] text-[#0c1219] font-semibold transition hover:bg-[#e2c170] whitespace-nowrap shrink-0 ${compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2.5 text-sm min-h-[44px]'}`}
      >
        <Download className="w-4 h-4" />
        <span>{lang === 'ar' ? 'تثبيت التطبيق' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#e6ebf0] hover:bg-white/5 whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Download className="w-4 h-4 text-[#c9a24b]" />
          <span>{lang === 'ar' ? 'تثبيت على iOS' : 'Install on iOS'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-xl border border-white/10 bg-[#131c26] p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-[#e6ebf0]">
                  {lang === 'ar' ? 'التثبيت على iPhone / iPad' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                  className="p-2 text-[#98a6b5] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#98a6b5] leading-relaxed">
                {lang === 'ar'
                  ? '1. اضغط على زر المشاركة في شريط متصفح Safari.\n2. اختر «إضافة إلى الشاشة الرئيسية».'
                  : '1. Tap the Share button in Safari.\n2. Scroll down and select Add to Home Screen.'}
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#c9a24b] py-2.5 text-sm font-semibold text-[#0c1219] hover:bg-[#e2c170] min-h-[44px]"
              >
                {lang === 'ar' ? 'حسناً' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <span className="text-xs text-[#98a6b5]">
      {lang === 'ar' ? 'جاهز للعمل دون اتصال عبر PWA' : 'Offline-ready PWA'}
    </span>
  );
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg border border-[#d6942a]/40 bg-[#192431] px-3 py-2 text-xs font-medium text-[#f2c879] shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'ar'
          ? 'وضع عدم الاتصال — المحرك المحلي نشط والبيانات محفوظة على جهازك'
          : 'Offline mode — Local engine active & saves stored locally'}
      </span>
    </div>
  );
};
