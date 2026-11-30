/**
 * Client-safe early-checkout helpers (no DB / Stripe).
 */

import { campTodayStr } from "@/lib/camp-time";
import { addDays } from "@/lib/reservation-dates";

export function maxEarlyCheckoutRefundCents(input: {
  unusedStayValueCents: number;
  netPaidCents: number;
}): number {
  return Math.max(0, Math.min(input.unusedStayValueCents, input.netPaidCents));
}

/** Default early checkout date for UI: camp today, clamped into the valid early range. */
export function defaultEarlyCheckoutDate(
  campSlug: string,
  checkInDate: string,
  currentCheckOutDate: string
): string | null {
  const today = campTodayStr(campSlug);
  const minOut = addDays(checkInDate, 1);
  const maxOut = addDays(currentCheckOutDate, -1);
  if (!(minOut <= maxOut)) return null;
  if (today < minOut) return minOut;
  if (today > maxOut) return maxOut;
  return today;
}
