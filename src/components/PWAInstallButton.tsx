import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-medium rounded-lg bg-[#181D27] border border-[#2C3547] text-[#E2E8F0] hover:border-amber-500/60 hover:text-amber-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-amber-400" />
        <span className="hidden sm:inline">Install App</span>
        <span className="sm:hidden">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-[#181D27] border border-[#2C3547] text-[#E2E8F0] hover:border-amber-500/60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Install
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
            <div className="w-full max-w-sm rounded-xl bg-[#131720] border border-[#252D3D] p-5 shadow-2xl">
              <h3 className="text-sm font-semibold text-[#F3F5F8]">
                Install The Beast animator
              </h3>
              <p className="mt-2 text-xs text-[#9BA4B5] leading-relaxed">
                1. Tap the <strong className="text-[#E2E8F0]">Share</strong>{' '}
                button in Safari toolbar.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[#E2E8F0]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-amber-500 py-2 text-xs font-semibold text-[#0B0D11] hover:bg-amber-400 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
