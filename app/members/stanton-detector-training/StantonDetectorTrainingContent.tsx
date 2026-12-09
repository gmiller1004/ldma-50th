import Image from "next/image";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Calendar, Check, Headphones, MapPin, Phone, Smile, ThumbsUp, TriangleAlert, Users } from "lucide-react";
import {
  STANTON_CAMP_MEMBER_RATES,
  STANTON_DETECTOR_TRAINING_BRING,
  STANTON_DETECTOR_TRAINING_CAMP_PATH,
  STANTON_DETECTOR_TRAINING_CAPACITY,
  STANTON_DETECTOR_TRAINING_DAY_START,
  STANTON_DETECTOR_TRAINING_IMAGES as IMAGES,
  STANTON_DETECTOR_TRAINING_PHONE,
  STANTON_DETECTOR_TRAINING_PHONE_TEL,
  STANTON_DETECTOR_TRAINING_REQUIREMENTS,
  STANTON_DETECTOR_TRAINING_SCHEDULE,
  STANTON_SXS_RENTAL,
  formatStantonTrainingDate,
  type StantonDetectorTrainingSession,
} from "@/lib/stanton-detector-training";
import { TrainingSignupCard } from "./TrainingSignupCard";

const TEACHING_STYLE: { icon: LucideIcon; text: string }[] = [
  { icon: Smile, text: "Fun from start to finish. No monotone lectures." },
  { icon: ThumbsUp, text: "Coaching that builds on what you're already doing right." },
  { icon: Headphones, text: "One-on-one time with Kevin on your own detector." },
];

function SectionHeading({ id, eyebrow, title, intro }: { id: string; eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="mb-6 max-w-3xl">
      <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[#d4af37]">{eyebrow}</p>
      <h2 id={id} className="font-serif text-2xl font-semibold leading-tight text-[#f0d48f] sm:text-3xl">
        {title}
      </h2>
      {intro ? <p className="mt-3 leading-relaxed text-[#e8e0d5]/80">{intro}</p> : null}
    </div>
  );
}

function Chip({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <li className="inline-flex items-center gap-2 rounded-lg border border-[#d4af37]/25 bg-[#0f0a06]/80 px-3 py-2">
      <Icon className="h-4 w-4 text-[#d4af37]" aria-hidden />
      {children}
    </li>
  );
}

function Photo({ src, alt, className, sizes }: { src: string; alt: string; className: string; sizes: string }) {
  return (
    <div className={`relative overflow-hidden rounded-xl border border-[#d4af37]/20 bg-[#0f3d1e]/30 ${className}`}>
      <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />
    </div>
  );
}

function NoOpenSessionsCard() {
  return (
    <section className="rounded-2xl border-2 border-[#d4af37]/40 bg-[#0f0a06]/90 p-6">
      <p className="text-xs uppercase tracking-[0.18em] text-[#d4af37]">Signup</p>
      <h2 className="mt-1.5 font-serif text-2xl font-semibold text-[#f0d48f]">No open dates right now</h2>
      <p className="mt-2 text-sm leading-relaxed text-[#e8e0d5]/80">
        New sessions are posted here first. Check back soon.
      </p>
      <a
        href={`tel:${STANTON_DETECTOR_TRAINING_PHONE_TEL}`}
        className="mt-4 inline-flex items-center gap-2 text-sm text-[#d4af37] hover:text-[#f0d48f]"
      >
        <Phone className="h-4 w-4" aria-hidden /> Questions? Call {STANTON_DETECTOR_TRAINING_PHONE}
      </a>
    </section>
  );
}

export function StantonDetectorTrainingContent({
  openSessions,
  comingSoonSessions,
}: {
  openSessions: StantonDetectorTrainingSession[];
  comingSoonSessions: StantonDetectorTrainingSession[];
}) {
  const onlySession = openSessions.length === 1 ? openSessions[0] : null;
  const dateChip = onlySession
    ? onlySession.label
    : openSessions.length > 1
      ? `${openSessions.length} dates open`
      : "New dates coming soon";

  return (
    <div className="grid max-w-6xl gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
      {/* What it is */}
      <section className="relative overflow-hidden rounded-2xl border border-[#d4af37]/25 bg-[#0f0a06] lg:col-start-1 lg:row-start-1">
        <div className="relative aspect-[16/10] sm:aspect-[2/1] lg:aspect-[21/9]">
          <Image
            src={IMAGES.gt4}
            alt="Kevin Hoagland, center, with two detectorists and their machines on open desert ground"
            fill
            preload
            sizes="(max-width: 1024px) 100vw, 760px"
            className="object-cover object-[center_30%]"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0f0a06] via-[#0f0a06]/30 to-transparent"
            aria-hidden
          />
        </div>
        <div className="relative -mt-16 px-5 pb-7 sm:-mt-24 sm:px-8 sm:pb-8">
          <p className="text-xs uppercase tracking-[0.2em] text-[#d4af37]">LDMA members only · Free</p>
          <h1 className="mt-2 font-serif text-3xl font-bold leading-[1.1] text-[#f0d48f] sm:text-4xl md:text-5xl">
            Detector training at Stanton with Kevin Hoagland
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#e8e0d5]/90 sm:text-lg">
            Two hands-on days with the host of Gold Trails. Mornings in the Opera House classroom, afternoons tuning
            your detector on a private claim. Training is free for members with a Stanton stay covering both nights.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2 text-sm text-[#e8e0d5]/90">
            <Chip icon={Calendar}>{dateChip}</Chip>
            <Chip icon={MapPin}>Stanton camp, Congress, AZ</Chip>
            <Chip icon={Users}>Limited to {STANTON_DETECTOR_TRAINING_CAPACITY} per session</Chip>
          </ul>
          <div className="mt-6 flex items-center gap-3">
            <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-[#d4af37]/60">
              <Image src={IMAGES.kevin} alt="" fill sizes="48px" className="object-cover" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-[#f0d48f]">Taught by Kevin Hoagland</span>
              <span className="block text-xs text-[#e8e0d5]/65">Host of Gold Trails · 55 years in the field</span>
            </span>
          </div>
        </div>
      </section>

      {/* Dates, seats, reservation gate, CTA */}
      <aside aria-label="Sign up" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <div className="space-y-4 lg:sticky lg:top-28">
          {openSessions.length > 0 ? (
            openSessions.map((session) => <TrainingSignupCard key={session.id} session={session} />)
          ) : (
            <NoOpenSessionsCard />
          )}
          {comingSoonSessions.length > 0 ? (
            <a
              href="#more-dates"
              className="block text-center text-sm text-[#d4af37] underline underline-offset-4 hover:text-[#f0d48f]"
            >
              Can&apos;t make it? More dates are coming
            </a>
          ) : null}
        </div>
      </aside>

      <div className="min-w-0 space-y-16 lg:col-start-1 lg:row-start-2">
        <section aria-labelledby="trainer-heading">
          <SectionHeading id="trainer-heading" eyebrow="Your trainer" title="Learn from Kevin Hoagland" />
          <p className="max-w-3xl leading-relaxed text-[#e8e0d5]/85">
            Kevin has 55 years in the field and built his first detector at nine. He hosts GPAA&apos;s Gold Trails,
            appeared on HISTORY&apos;s Lost Gold of the Aztecs, and has taught Metal Detecting 101 for years. He turns
            complicated settings into habits you can repeat on your own.
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-3">
            {TEACHING_STYLE.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex gap-3 rounded-xl border border-[#d4af37]/20 bg-[#0f0a06]/60 p-4 text-sm leading-relaxed text-[#e8e0d5]/85"
              >
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#d4af37]" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Photo
              src={IMAGES.gt3}
              alt="Kevin Hoagland in the field"
              className="col-span-2 aspect-[3/2] sm:aspect-auto sm:h-60"
              sizes="(max-width: 640px) 100vw, 380px"
            />
            <Photo
              src={IMAGES.gt1}
              alt="Kevin Hoagland, right, with a detectorist and his machine"
              className="aspect-[3/4] sm:aspect-auto sm:h-60"
              sizes="(max-width: 640px) 50vw, 190px"
            />
            <Photo
              src={IMAGES.gt2}
              alt="Two detectorists heading out across desert ground"
              className="aspect-[3/4] sm:aspect-auto sm:h-60"
              sizes="(max-width: 640px) 50vw, 190px"
            />
          </div>
        </section>

        <section aria-labelledby="schedule-heading">
          <SectionHeading
            id="schedule-heading"
            eyebrow="The schedule"
            title="Classroom mornings. Claim afternoons."
            intro={`Both days start at ${STANTON_DETECTOR_TRAINING_DAY_START} in Stanton's Opera House and wrap up around 4:30 PM.`}
          />
          <div className="grid gap-5 md:grid-cols-2">
            {STANTON_DETECTOR_TRAINING_SCHEDULE.map((day, i) => (
              <article key={day.title} className="rounded-xl border border-[#d4af37]/20 bg-[#0f0a06]/60 p-5 sm:p-6">
                <p className="text-xs uppercase tracking-[0.18em] text-[#d4af37]">
                  Day {i + 1}
                  {onlySession
                    ? ` · ${formatStantonTrainingDate(onlySession.nights[i], { weekday: "long", month: "short", day: "numeric" })}`
                    : null}
                </p>
                <h3 className="mt-1 font-serif text-xl font-semibold text-[#f0d48f]">{day.title}</h3>
                <ol className="ml-1.5 mt-5 space-y-4 border-l border-[#d4af37]/25">
                  {day.items.map((item) => (
                    <li key={item.title} className="relative pl-5">
                      <span
                        aria-hidden
                        className="absolute -left-[5.5px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#d4af37] ring-4 ring-[#0f0a06]"
                      />
                      {item.time ? (
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#d4af37]">{item.time}</p>
                      ) : null}
                      <p className="font-medium text-[#f0d48f]">{item.title}</p>
                      {item.detail ? (
                        <p className="mt-0.5 text-sm leading-relaxed text-[#e8e0d5]/75">{item.detail}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
          <figure className="mt-5 grid items-center overflow-hidden rounded-xl border border-[#d4af37]/20 bg-[#0f0a06]/60 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="relative aspect-[16/9]">
              <Image
                src={IMAGES.certificateHat}
                alt="GPAA certificate of completion beside a Gold Trails cap"
                fill
                sizes="(max-width: 640px) 100vw, 400px"
                className="object-cover"
              />
            </div>
            <figcaption className="p-5 sm:p-6">
              <p className="font-serif text-lg font-semibold text-[#f0d48f]">Finish both days, take it home</p>
              <p className="mt-2 text-sm leading-relaxed text-[#e8e0d5]/80">
                Complete the training and go home with a GPAA certificate of completion and a complimentary Gold Trails
                cap.
              </p>
            </figcaption>
          </figure>
        </section>

        <div className="grid gap-5 md:grid-cols-2">
          <section
            aria-labelledby="bring-heading"
            className="rounded-xl border border-[#d4af37]/20 bg-[#0f0a06]/60 p-6"
          >
            <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[#d4af37]">Pack list</p>
            <h2 id="bring-heading" className="font-serif text-2xl font-semibold text-[#f0d48f]">
              What to bring
            </h2>
            <ul className="mt-4 space-y-2.5">
              {STANTON_DETECTOR_TRAINING_BRING.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-[#e8e0d5]/85">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#d4af37]" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-labelledby="sxs-heading"
            className="flex flex-col rounded-xl border-2 border-[#d4af37]/50 bg-gradient-to-br from-[#0f3d1e]/60 via-[#0f0a06] to-[#0f0a06] p-6"
          >
            <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[#d4af37]">Side-by-side rentals</p>
            <h2 id="sxs-heading" className="font-serif text-2xl font-semibold text-[#f0d48f]">
              No 4×4 or ATV? Rent a side-by-side.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#e8e0d5]/85">
              The private claim is about a 20-minute drive, and you&apos;ll head out both afternoons. Stanton has{" "}
              {STANTON_SXS_RENTAL.count} side-by-sides for rent at ${STANTON_SXS_RENTAL.pricePerDayUsd} a day.
            </p>
            <p className="mt-2 text-sm font-semibold text-[#f0d48f]">Reserve by phone only, and call soon. They go fast.</p>
            <a
              href={`tel:${STANTON_DETECTOR_TRAINING_PHONE_TEL}`}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg border-2 border-[#d4af37] px-5 py-3 font-semibold text-[#f0d48f] transition-colors hover:bg-[#d4af37]/10 md:mt-auto"
            >
              <Phone className="h-4 w-4" aria-hidden /> Call {STANTON_DETECTOR_TRAINING_PHONE}
            </a>
          </section>
        </div>

        <section aria-labelledby="requirements-heading">
          <SectionHeading id="requirements-heading" eyebrow="Before you sign up" title="Requirements" />
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
            <div>
              <ul className="space-y-3">
                {STANTON_DETECTOR_TRAINING_REQUIREMENTS.map((item) => (
                  <li key={item} className="flex gap-3 text-[#e8e0d5]/85">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#d4af37]" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex gap-3 rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-4 text-sm leading-relaxed">
                <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#d4af37]" aria-hidden />
                <p className="text-[#e8e0d5]/90">
                  <strong className="text-[#f0d48f]">Checked in both nights.</strong> You must be checked in at Stanton
                  both nights of your session to take part. Stanton&apos;s caretaker confirms check-ins on training
                  days.
                </p>
              </div>
            </div>
            <figure className="self-start overflow-hidden rounded-xl border border-[#d4af37]/20 bg-[#0f0a06]/60">
              <div className="relative aspect-square">
                <Image
                  src={IMAGES.stantonCamp}
                  alt="Hotel Stanton at sunset with Rich Hill behind it"
                  fill
                  sizes="(max-width: 768px) 100vw, 220px"
                  className="object-cover"
                />
              </div>
              <figcaption className="p-4 text-sm">
                <p className="font-semibold text-[#f0d48f]">Your Stanton stay</p>
                <p className="mt-1 text-[#e8e0d5]/75">
                  ${STANTON_CAMP_MEMBER_RATES.dryPerNightUsd}/night dry or ${STANTON_CAMP_MEMBER_RATES.hookupsPerNightUsd}
                  /night with hookups.
                </p>
                <Link
                  href={STANTON_DETECTOR_TRAINING_CAMP_PATH}
                  className="mt-2 inline-block text-[#d4af37] underline underline-offset-4 hover:text-[#f0d48f]"
                >
                  Book your campsite
                </Link>
              </figcaption>
            </figure>
          </div>
        </section>

        {comingSoonSessions.length > 0 ? (
          <section
            id="more-dates"
            aria-labelledby="more-dates-heading"
            className="scroll-mt-28 rounded-xl border border-dashed border-[#d4af37]/35 bg-[#0f0a06]/40 p-6"
          >
            <p className="mb-2 text-xs uppercase tracking-[0.2em] text-[#d4af37]">More dates coming</p>
            <h2 id="more-dates-heading" className="font-serif text-2xl font-semibold text-[#f0d48f]">
              More sessions with Kevin are on the way
            </h2>
            <ul className="mt-4 divide-y divide-[#d4af37]/10">
              {comingSoonSessions.map((session) => (
                <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="flex items-center gap-2 text-[#e8e0d5]/90">
                    <Calendar className="h-4 w-4 text-[#d4af37]" aria-hidden />
                    {session.label}
                  </span>
                  <span className="rounded-full border border-[#d4af37]/30 px-2.5 py-0.5 text-xs text-[#e8e0d5]/70">
                    Signup opens soon
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-[#e8e0d5]/65">
              Signup opens on this page when each date is announced.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
