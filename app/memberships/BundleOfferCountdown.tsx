"use client";

import { useEffect, useState } from "react";
import { BUNDLE_OFFER_EXPIRES_AT_MS } from "@/lib/membership-bundle-config";

type Remaining = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
};

function getRemaining(nowMs: number): Remaining {
  const ms = Math.max(0, BUNDLE_OFFER_EXPIRES_AT_MS - nowMs);
  const totalSeconds = Math.floor(ms / 1000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    expired: ms <= 0,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function TimeUnit({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center min-w-[2.35rem] sm:min-w-[2.75rem]">
      <span className="font-semibold tabular-nums text-lg sm:text-xl text-[#f0d48f] leading-none">
        {value}
      </span>
      <span className="mt-1 text-[9px] sm:text-[10px] uppercase tracking-wide text-[#e8e0d5]/55">
        {label}
      </span>
    </div>
  );
}

/** Floating countdown for the Lifetime + Axiom Lite bundle (expires end of Dec 31, 2026 Pacific). */
export function BundleOfferCountdown() {
  const [remaining, setRemaining] = useState<Remaining | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(getRemaining(Date.now()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Avoid SSR/client mismatch — nothing until mounted.
  if (!remaining || remaining.expired) return null;

  return (
    <aside
      className="fixed z-[45] bottom-24 right-3 sm:right-5 md:bottom-6 pointer-events-auto"
      role="timer"
      aria-live="polite"
      aria-label={`Lifetime bundle offer ends in ${remaining.days} days, ${remaining.hours} hours, ${remaining.minutes} minutes, ${remaining.seconds} seconds`}
    >
      <a
        href="#bundle-offer"
        className="block rounded-2xl border border-[#d4af37]/45 bg-[#1a120b]/95 backdrop-blur-md shadow-[0_12px_34px_rgba(0,0,0,0.55)] px-3.5 py-3 sm:px-4 sm:py-3.5 hover:border-[#d4af37]/70 transition-colors"
      >
        <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-[#d4af37] text-center">
          Offer ends Dec 31
        </p>
        <div className="mt-2 flex items-center justify-center gap-1.5 sm:gap-2">
          <TimeUnit value={String(remaining.days)} label="Days" />
          <span className="text-[#d4af37]/45 text-base font-light pb-3.5" aria-hidden>
            :
          </span>
          <TimeUnit value={pad2(remaining.hours)} label="Hrs" />
          <span className="text-[#d4af37]/45 text-base font-light pb-3.5" aria-hidden>
            :
          </span>
          <TimeUnit value={pad2(remaining.minutes)} label="Min" />
          <span className="text-[#d4af37]/45 text-base font-light pb-3.5" aria-hidden>
            :
          </span>
          <TimeUnit value={pad2(remaining.seconds)} label="Sec" />
        </div>
      </a>
    </aside>
  );
}
