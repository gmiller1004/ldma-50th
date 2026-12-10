/**
 * LDMA member-only Stanton detector training (Gold Trails–style with Kevin Hoagland).
 * Client-safe: session catalog, copy facts, paths. No server imports.
 *
 * Signup requires an active Stanton camp reservation covering both event nights.
 * Not listed on the public /events page.
 */

export const STANTON_DETECTOR_TRAINING_PATH = "/members/stanton-detector-training";
export const STANTON_DETECTOR_TRAINING_CAMP_SLUG = "stanton-arizona";
export const STANTON_DETECTOR_TRAINING_CAMP_PATH = "/campgrounds/stanton-arizona";
export const STANTON_DETECTOR_TRAINING_CAPACITY = 25;
export const STANTON_DETECTOR_TRAINING_PHONE = "(888) 465-3717";
export const STANTON_DETECTOR_TRAINING_PHONE_TEL = "+18884653717";

/** Side-by-sides available for rent at Stanton for claim days. Phone to reserve. */
export const STANTON_SXS_RENTAL = {
  count: 3,
  pricePerDayUsd: 200,
  note: "Three side-by-sides available for rent at $200/day. Call to reserve. They go fast.",
} as const;

/** Member nightly campsite rates at Stanton, shown in the "book your stay" step. */
export const STANTON_CAMP_MEMBER_RATES = {
  dryPerNightUsd: 6,
  hookupsPerNightUsd: 12,
} as const;

export type StantonDetectorTrainingSessionStatus = "announced" | "coming_soon";

export type StantonDetectorTrainingSession = {
  id: string;
  /** Short label for UI, e.g. "Dec 28–29, 2026" */
  label: string;
  /** Inclusive nights the member must be reserved for (YYYY-MM-DD). */
  nights: [string, string];
  /**
   * Single-stay shorthand for covering all nights:
   * check_in_date <= checkInOnOrBefore AND check_out_date >= checkOutOnOrAfter
   * (checkout morning after the last night). Multiple contiguous stays that
   * together cover every night in `nights` also qualify.
   */
  checkInOnOrBefore: string;
  checkOutOnOrAfter: string;
  capacity: number;
  status: StantonDetectorTrainingSessionStatus;
  trainerName: string;
  locationLabel: string;
};

/**
 * Evergreen catalog. Only `announced` sessions are open for signup;
 * add future dates as `coming_soon` until they're ready to announce.
 */
export const STANTON_DETECTOR_TRAINING_SESSIONS: StantonDetectorTrainingSession[] = [
  {
    id: "2026-12-28",
    label: "December 28–29, 2026",
    nights: ["2026-12-28", "2026-12-29"],
    checkInOnOrBefore: "2026-12-28",
    checkOutOnOrAfter: "2026-12-30",
    capacity: STANTON_DETECTOR_TRAINING_CAPACITY,
    status: "announced",
    trainerName: "Kevin Hoagland",
    locationLabel: "LDMA Stanton camp · Congress, Arizona",
  },
  {
    id: "2027-01-11",
    label: "January 11–12, 2027",
    nights: ["2027-01-11", "2027-01-12"],
    checkInOnOrBefore: "2027-01-11",
    checkOutOnOrAfter: "2027-01-13",
    capacity: STANTON_DETECTOR_TRAINING_CAPACITY,
    status: "announced",
    trainerName: "Kevin Hoagland",
    locationLabel: "LDMA Stanton camp · Congress, Arizona",
  },
  {
    id: "2027-01-16",
    label: "January 16–17, 2027",
    nights: ["2027-01-16", "2027-01-17"],
    checkInOnOrBefore: "2027-01-16",
    checkOutOnOrAfter: "2027-01-18",
    capacity: STANTON_DETECTOR_TRAINING_CAPACITY,
    status: "announced",
    trainerName: "Kevin Hoagland",
    locationLabel: "LDMA Stanton camp · Congress, Arizona",
  },
];

export function getStantonDetectorTrainingSession(
  sessionId: string
): StantonDetectorTrainingSession | undefined {
  return STANTON_DETECTOR_TRAINING_SESSIONS.find((s) => s.id === sessionId);
}

export function announcedStantonDetectorTrainingSessions(): StantonDetectorTrainingSession[] {
  return STANTON_DETECTOR_TRAINING_SESSIONS.filter((s) => s.status === "announced");
}

export function comingSoonStantonDetectorTrainingSessions(): StantonDetectorTrainingSession[] {
  return STANTON_DETECTOR_TRAINING_SESSIONS.filter((s) => s.status === "coming_soon");
}

/** Today's date at Stanton as YYYY-MM-DD (Arizona doesn't observe DST). */
export function stantonTodayIso(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
}

/** Announced sessions whose last training day hasn't passed yet. */
export function upcomingStantonDetectorTrainingSessions(
  now: Date = new Date()
): StantonDetectorTrainingSession[] {
  const today = stantonTodayIso(now);
  return announcedStantonDetectorTrainingSessions().filter((s) => s.nights[1] >= today);
}

/** Seat counts for one session, keyed by session id in signup UIs. */
export type StantonDetectorTrainingAvailability = {
  registeredCount: number;
  waitlistCount: number;
  spotsRemaining: number;
};

/**
 * Signup picker default: first session (in catalog order) with an open seat,
 * else the first session so members can still join a waitlist.
 * Sessions with unknown availability are treated as open.
 */
export function defaultStantonDetectorTrainingSessionId(
  sessions: Pick<StantonDetectorTrainingSession, "id">[],
  availability: Record<string, Pick<StantonDetectorTrainingAvailability, "spotsRemaining"> | undefined>
): string | undefined {
  const open = sessions.find((s) => (availability[s.id]?.spotsRemaining ?? 1) > 0);
  return (open ?? sessions[0])?.id;
}

/** Formats a YYYY-MM-DD date for display without time zone drift, e.g. "Mon, Dec 28". */
export function formatStantonTrainingDate(
  isoDate: string,
  options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }
): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

/** Shifts a YYYY-MM-DD date by whole days. */
export function shiftStantonTrainingDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export type StantonDetectorTrainingScheduleItem = {
  /** Only set where Kevin's plan gives a clock time. */
  time?: string;
  title: string;
  detail?: string;
};

export type StantonDetectorTrainingScheduleDay = {
  title: string;
  items: StantonDetectorTrainingScheduleItem[];
};

/** Both days start in the Opera House at this time. */
export const STANTON_DETECTOR_TRAINING_DAY_START = "8:30 AM";

/** Kevin's two-day plan. Day 1 and Day 2 fall on the session's two nights. */
export const STANTON_DETECTOR_TRAINING_SCHEDULE: [
  StantonDetectorTrainingScheduleDay,
  StantonDetectorTrainingScheduleDay,
] = [
  {
    title: "Learn it, then tune it",
    items: [
      {
        time: STANTON_DETECTOR_TRAINING_DAY_START,
        title: "Opera House classroom",
        detail: "About three hours on gold geology, how detecting works, and the settings on your machine.",
      },
      { title: "Test garden", detail: "One-on-one time with Kevin on your own detector." },
      { title: "Lunch" },
      {
        title: "Out to the private claim",
        detail: "About a 20-minute drive. A 4×4, ATV, or side-by-side is required.",
      },
      { title: "Field tuning", detail: "Dial in your detector on real claim ground with Kevin." },
      { time: "About 4:30 PM", title: "Back at camp" },
    ],
  },
  {
    title: "Read the ground, work the claim",
    items: [
      {
        time: STANTON_DETECTOR_TRAINING_DAY_START,
        title: "Opera House Q&A",
        detail:
          "Bring your questions from Day 1. Then surface hydrology: how water moves and drops gold, so you know where to swing.",
      },
      { title: "Early lunch" },
      { title: "Claim work", detail: "Out on the claim, hunting with Kevin coaching you." },
      { time: "About 4:30 PM", title: "Wrap up" },
    ],
  },
];

export const STANTON_DETECTOR_TRAINING_IMAGES = {
  kevin: "/images/trainers/kevin-hoagland.jpg",
  kevinLocal: "/images/stanton-detector-training/kevin-hoagland.jpg",
  gt1: "/images/stanton-detector-training/gt1.jpg",
  gt2: "/images/stanton-detector-training/gt2.jpg",
  gt3: "/images/stanton-detector-training/gt3.jpg",
  gt4: "/images/stanton-detector-training/gt4.jpg",
  stantonCamp: "/images/campgrounds/stanton-arizona/camp-stanton.jpg",
} as const;

export const STANTON_DETECTOR_TRAINING_BRING = [
  "A gold-centric metal detector (any brand, VLF or PI)",
  "Your detector's manual",
  "Headphones (required)",
  "Digging tools",
  "Clothing for the desert",
  "Notebook and pen",
] as const;

export const STANTON_DETECTOR_TRAINING_REQUIREMENTS = [
  "Active LDMA membership (login required)",
  "Stanton camp reservation covering both nights of the session (one stay or back-to-back stays)",
  "Checked in at Stanton both nights to participate",
  "4×4, ATV, or side-by-side required for the private claim (about a 20-minute drive)",
] as const;

export type StantonDetectorTrainingRegistrationStatus = "registered" | "waitlist" | "cancelled";

/** Present for the night of `night` (YYYY-MM-DD): check-in on/before, checkout after that morning. */
export function stayCoversTrainingNight(
  checkInDate: string,
  checkOutDate: string,
  night: string
): boolean {
  return checkInDate <= night && checkOutDate > night;
}

/** True when one stay (or several combined) covers every session night. */
export function staysCoverTrainingSession(
  stays: Array<{ checkInDate: string; checkOutDate: string }>,
  session: Pick<StantonDetectorTrainingSession, "nights">
): boolean {
  if (stays.length === 0) return false;
  return session.nights.every((night) =>
    stays.some((s) => stayCoversTrainingNight(s.checkInDate, s.checkOutDate, night))
  );
}

/** Single reservation covers the whole session (same rule as multi-stay with one row). */
export function reservationCoversTrainingSession(
  checkInDate: string,
  checkOutDate: string,
  session: Pick<StantonDetectorTrainingSession, "nights">
): boolean {
  return staysCoverTrainingSession([{ checkInDate, checkOutDate }], session);
}
