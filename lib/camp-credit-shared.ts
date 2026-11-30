/**
 * Client-safe camp credit constants (no DB / server imports).
 */
import { DETECTOR_ACADEMY_DEPOSIT } from "@/lib/detector-academy";

export const STANTON_CAMP_SLUG = "stanton-arizona";
export const ACADEMY_DEPOSIT_CREDIT_CENTS = DETECTOR_ACADEMY_DEPOSIT * 100;

export const CAMP_CREDIT_SOURCES = {
  academyDepositStaff: "academy_deposit_staff",
  academyDepositShopify: "academy_deposit_shopify",
  manual: "manual",
  reservationApply: "reservation_apply",
  adjust: "adjust",
} as const;

export type CampCreditSource = (typeof CAMP_CREDIT_SOURCES)[keyof typeof CAMP_CREDIT_SOURCES];

export function academyDepositSources(): string[] {
  return [CAMP_CREDIT_SOURCES.academyDepositStaff, CAMP_CREDIT_SOURCES.academyDepositShopify];
}
