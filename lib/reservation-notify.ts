/**
 * Member Relations notification helpers for camp reservations.
 */

const DEFAULT_MRS_EMAIL = "info@lostdutchmans.com";

export function getReservationMrsNotifyEmail(): string {
  return process.env.RESERVATION_MRS_NOTIFY_EMAIL?.trim() || DEFAULT_MRS_EMAIL;
}

export function mrsNotifyBcc(): string[] {
  return [getReservationMrsNotifyEmail()];
}

function siteOrigin(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || "https://myldma.com").trim();
  return raw.replace(/\/+$/, "") || "https://myldma.com";
}

/** Tokenized pay page on our site; Stripe Checkout is created when the guest clicks Pay. */
export function reservationPayPageUrl(token: string): string {
  return `${siteOrigin()}/reservations/pay?token=${encodeURIComponent(token)}`;
}

export function caretakerAdminReservationsUrl(campSlug?: string): string {
  const base = siteOrigin();
  const path = "/members/caretaker";
  if (!campSlug) return `${base}${path}`;
  return `${base}${path}?camp=${encodeURIComponent(campSlug)}`;
}
