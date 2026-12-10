import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { MembersNav } from "../MembersNav";
import { verifySessionToken } from "@/lib/session";
import {
  STANTON_DETECTOR_TRAINING_PATH,
  comingSoonStantonDetectorTrainingSessions,
  upcomingStantonDetectorTrainingSessions,
} from "@/lib/stanton-detector-training";
import { getStantonDetectorTrainingAvailability } from "@/lib/stanton-detector-training-server";
import { StantonDetectorTrainingContent } from "./StantonDetectorTrainingContent";

export const metadata: Metadata = {
  title: "Stanton Detector Training with Kevin Hoagland | LDMA Members",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function StantonDetectorTrainingPage() {
  const token = (await cookies()).get("member_session")?.value;
  const session = token ? await verifySessionToken(token) : null;
  if (!session) redirect(`/members/login?redirect=${encodeURIComponent(STANTON_DETECTOR_TRAINING_PATH)}`);

  const openSessions = upcomingStantonDetectorTrainingSessions();
  const availability = await getStantonDetectorTrainingAvailability(openSessions).catch((e) => {
    console.error("[stanton-detector-training] availability failed:", e);
    return {};
  });

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Members", href: "/members" },
          { label: "Stanton Detector Training" },
        ]}
      />
      <MembersNav />
      <StantonDetectorTrainingContent
        openSessions={openSessions}
        availability={availability}
        comingSoonSessions={comingSoonStantonDetectorTrainingSessions()}
      />
    </>
  );
}
