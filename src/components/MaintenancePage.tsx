import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { VaCrestLogo } from './VaCrestLogo';

interface MaintenancePageProps {
  message?: string | null;
  onRecovered: () => void;
}

export const MaintenancePage: React.FC<MaintenancePageProps> = ({
  message,
  onRecovered,
}) => {
  const [checking, setChecking] = useState(false);
  const [secondsElapsed, setSecondsElapsed] = useState(0);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const response = await fetch('/api/status', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!response.ok) return;
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;
      const data = (await response.json()) as {
        ok?: boolean;
        maintenance?: boolean;
      };
      if (data.ok && !data.maintenance) {
        onRecovered();
      }
    } catch {
      // Backend is still restarting or applying updates — keep waiting
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const pollTimer = window.setInterval(() => {
      void checkStatus();
    }, 2500);

    const tickTimer = window.setInterval(() => {
      setSecondsElapsed((prev) => prev + 1);
    }, 1000);

    return () => {
      window.clearInterval(pollTimer);
      window.clearInterval(tickTimer);
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F7] px-4 py-12 text-[#444444]">
      <div className="w-full max-w-lg rounded-sm border border-[#EBE6DF] bg-white p-8 text-center shadow-sm sm:p-10">
        <div className="mx-auto mb-6 flex items-center justify-center gap-3">
          <VaCrestLogo size={42} />
          <div className="text-left leading-none">
            <span className="block font-serif text-2xl font-bold tracking-wider text-[#800020]">
              CODEX
            </span>
            <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B6560]">
              Vortex Adventures
            </span>
          </div>
        </div>

        <div className="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-full border border-[#EBE6DF] bg-[#FAF9F7] text-[#800020]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>

        <h1 className="font-serif text-2xl font-semibold text-[#1C1917]">
          Updating Codex
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[#6B6560]">
          {message ||
            'Backend and database updates are currently running. This page will automatically reload as soon as everything is ready.'}
        </p>

        <div className="mt-7 flex flex-col items-center gap-3 border-t border-[#EBE6DF] pt-6">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[#6B6560] tabular-nums">
            {checking
              ? 'Checking if updates are complete…'
              : `Waiting for updates to finish · ${secondsElapsed}s`}
          </p>

          <button
            type="button"
            onClick={() => void checkStatus()}
            disabled={checking}
            className="inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-2 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020] hover:text-[#800020] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>Check now</span>
          </button>
        </div>
      </div>
    </div>
  );
};
