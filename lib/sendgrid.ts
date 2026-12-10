import sgMail from "@sendgrid/mail";
import { buildBalanceReminderEmail, type BalanceReminderEmailInput } from "@/lib/balance-reminder-email";
import { campCancellationPolicyUrl } from "@/lib/camp-cancellation-policy";
import { mrsNotifyBcc } from "@/lib/reservation-notify";

const SENDER_EMAIL = process.env.SENDGRID_FROM_EMAIL || "noreply@example.com";
const SENDER_NAME = process.env.SENDGRID_FROM_NAME || "LDMA";
const LDMA_MEMBER_SERVICES_PHONE = "888-465-3717";

export async function sendLoginCode(email: string, code: string): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Login code for ${email}: ${code}`);
      return true; // Allow dev without SendGrid
    }
    console.warn("SENDGRID_API_KEY not set; skipping email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const textContent = `Your LDMA member login code is: ${code}

This code expires in 10 minutes. Enter it on the sign-in page to access your member account.

If you didn't request this code, you can safely ignore this email.`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">50 Years of Gold, Discovery, and Adventure</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Your member login code is:</p>
              <p style="margin: 0 0 24px; font-size: 36px; font-weight: 700; letter-spacing: 0.25em; color: #d4af37; font-variant-numeric: tabular-nums;">${code}</p>
              <p style="margin: 0 0 24px; font-size: 14px; color: #e8e0d5b3; line-height: 1.5;">Enter this code on the sign-in page to access your member account. The code expires in <strong>10 minutes</strong>.</p>
              <p style="margin: 0; font-size: 13px; color: #e8e0d580; line-height: 1.5;">If you didn't request this code, you can safely ignore this email.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to: email,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: "Your LDMA member login code",
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid error:", e);
    return false;
  }
}

import type { DigestActivity } from "./digest";

export async function sendCommentDigestEmail(
  email: string,
  firstName: string | undefined,
  activities: DigestActivity[],
  baseUrl: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Comment digest for ${email}:`, activities.length, "discussions");
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping digest email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = firstName || "there";
  const totalComments = activities.reduce((sum, a) => sum + a.comments.length, 0);

  const itemsHtml = activities
    .map(
      (a) => `
    <tr>
      <td style="padding: 16px 24px; border-bottom: 1px solid #d4af3720;">
        <p style="margin: 0 0 8px; font-size: 16px; font-weight: 600; color: #f0d48f;">
          <a href="${baseUrl}/directory/${a.campSlug}/d/${a.discussionId}" style="color: #f0d48f; text-decoration: none;">${escapeHtml(a.discussionTitle)}</a>
        </p>
        <p style="margin: 0 0 8px; font-size: 12px; color: #e8e0d5b3;">${a.campSlug.replace(/-/g, " ")} camp</p>
        ${a.comments
          .map(
            (c) => `
        <div style="margin: 12px 0; padding: 12px; background: #1a120b; border-radius: 6px; border-left: 3px solid #d4af37;">
          <p style="margin: 0 0 4px; font-size: 12px; color: #d4af37;">${escapeHtml(c.authorDisplayName)}</p>
          <p style="margin: 0; font-size: 14px; color: #e8e0d5; line-height: 1.5;">${escapeHtml(c.body.slice(0, 200))}${c.body.length > 200 ? "…" : ""}</p>
        </div>
        `
          )
          .join("")}
        <p style="margin: 8px 0 0;">
          <a href="${baseUrl}/directory/${a.campSlug}/d/${a.discussionId}" style="color: #d4af37; font-size: 14px; text-decoration: underline;">View and reply →</a>
        </p>
      </td>
    </tr>
  `
    )
    .join("");

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Daily comment recap</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">You have <strong>${totalComments}</strong> new ${totalComments === 1 ? "comment" : "comments"} on ${activities.length} of your ${activities.length === 1 ? "post" : "posts"} today.</p>
            </td>
          </tr>
          ${itemsHtml}
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">You're receiving this because you opted in to comment notifications. Adjust in your <a href="${baseUrl}/members/profile" style="color: #d4af37;">profile settings</a>.</p>
              <p style="margin: 8px 0 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  const textParts = activities.flatMap((a) =>
    a.comments.map(
      (c) =>
        `"${a.discussionTitle}" (${a.campSlug}): ${c.authorDisplayName} - ${c.body.slice(0, 100)}…\n${baseUrl}/directory/${a.campSlug}/d/${a.discussionId}`
    )
  );
  const textContent = `Hi ${name},\n\nYou have ${totalComments} new comment(s) on your posts.\n\n${textParts.join("\n\n")}\n\nView your profile: ${baseUrl}/members/profile`;

  try {
    await sgMail.send({
      to: email,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Your LDMA posts have ${totalComments} new ${totalComments === 1 ? "comment" : "comments"}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid digest error:", e);
    return false;
  }
}

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Send welcome email when a member is checked in at a caretaker camp.
 */
export async function sendCaretakerCheckInWelcomeEmail(
  to: string,
  campName: string,
  memberDisplayName: string,
  checkInDate: string,
  checkOutDate: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Caretaker welcome email for ${to}: ${campName}, ${checkInDate}–${checkOutDate}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping caretaker welcome email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = memberDisplayName || "there";
  const textContent = `Welcome to ${campName}!

Hi ${name},

We have you joining us from ${checkInDate} to ${checkOutDate}. If you need anything during your stay, please stop by the caretaker or camp office—we're here to help.

We're excited to have you. Enjoy your time at camp!

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Welcome to ${escapeHtml(campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">We have you joining us from <strong>${escapeHtml(checkInDate)}</strong> to <strong>${escapeHtml(checkOutDate)}</strong>. If you need anything during your stay, please stop by the caretaker or camp office—we're here to help.</p>
              <p style="margin: 0; font-size: 16px; color: #e8e0d5; line-height: 1.5;">We're excited to have you. Enjoy your time at camp!</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Welcome to ${campName} — see you soon!`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid caretaker welcome email error:", e);
    return false;
  }
}

/**
 * Send welcome email when a guest (non-member) is checked in at a caretaker camp.
 * Includes CTA to /memberships for membership exploration.
 */
export async function sendCaretakerGuestCheckInWelcomeEmail(
  to: string,
  campName: string,
  guestFirstName: string,
  checkInDate: string,
  checkOutDate: string,
  baseUrl: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Caretaker guest welcome email for ${to}: ${campName}, ${checkInDate}–${checkOutDate}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping caretaker guest welcome email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = guestFirstName?.trim() || "there";
  const membershipsUrl = `${baseUrl.replace(/\/$/, "")}/memberships`;

  const textContent = `Welcome to ${campName}!

Hi ${name},

You're checked in as our guest from ${checkInDate} to ${checkOutDate}. If you need anything during your stay, please stop by the caretaker or camp office—we're here to help.

Save on site fees and access LDMA exclusive claims. Explore LDMA membership: ${membershipsUrl}

We're glad you're here. Enjoy your time at camp!

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Welcome to ${escapeHtml(campName)} — you're our guest</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">You're checked in as our guest from <strong>${escapeHtml(checkInDate)}</strong> to <strong>${escapeHtml(checkOutDate)}</strong>. If you need anything during your stay, please stop by the caretaker or camp office—we're here to help.</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Save on site fees and access LDMA exclusive claims. Explore LDMA membership:</p>
              <p style="margin: 0 0 24px; text-align: center;">
                <a href="${escapeHtml(membershipsUrl)}" style="display: inline-block; padding: 14px 24px; background-color: #d4af37; color: #1a120b; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 8px;">Explore LDMA Membership</a>
              </p>
              <p style="margin: 0; font-size: 16px; color: #e8e0d5; line-height: 1.5;">We're glad you're here. Enjoy your time at camp!</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Welcome to ${campName} — you're checked in as our guest`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid caretaker guest welcome email error:", e);
    return false;
  }
}

/**
 * Send confirmation email when a site reservation is created (member or guest).
 */
export async function sendReservationConfirmationEmail(
  to: string,
  campName: string,
  siteName: string,
  checkInDate: string,
  checkOutDate: string,
  guestOrMemberName: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Reservation confirmation for ${to}: ${siteName}, ${checkInDate}–${checkOutDate}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping reservation confirmation email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = guestOrMemberName?.trim() || "there";
  const cancellationPolicyUrl = campCancellationPolicyUrl();
  const textContent = `Your reservation at ${campName} is confirmed.

Hi ${name},

You're reserved at ${siteName} from ${checkInDate} to ${checkOutDate}. We look forward to seeing you.

If you need to change or cancel your reservation, please contact the camp caretaker.

Cancellation & refund policy: ${cancellationPolicyUrl}

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Reservation confirmed — ${escapeHtml(campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">You're reserved at <strong>${escapeHtml(siteName)}</strong> from <strong>${escapeHtml(checkInDate)}</strong> to <strong>${escapeHtml(checkOutDate)}</strong>. We look forward to seeing you.</p>
              <p style="margin: 0 0 12px; font-size: 14px; color: #e8e0d5b3; line-height: 1.5;">If you need to change or cancel your reservation, please contact the camp caretaker.</p>
              <p style="margin: 0; font-size: 14px; color: #e8e0d5b3; line-height: 1.5;">By completing this reservation you agree to our <a href="${escapeHtml(cancellationPolicyUrl)}" style="color: #d4af37; text-decoration: underline;">cancellation &amp; refund policy</a>.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Reservation confirmed — ${siteName} at ${campName}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid reservation confirmation error:", e);
    return false;
  }
}

/**
 * Public web booking: confirmation with assigned site number and MRS follow-up.
 */
export type PublicReservationConfirmationPayment = {
  paidInFull: boolean;
  isLongTermMember: boolean;
  balanceDueBeforeArrivalCents: number;
  payableNowCents: number;
  nextPaymentDueDate?: string | null;
  nextPaymentDueCents?: number | null;
};

function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function buildConfirmationPaymentCopy(payment: PublicReservationConfirmationPayment): {
  balanceLine: string;
  showPayButton: boolean;
} {
  if (payment.paidInFull) {
    return {
      balanceLine: "Your campsite fees are paid in full for this reservation.",
      showPayButton: false,
    };
  }

  if (payment.balanceDueBeforeArrivalCents > 0) {
    const label = payment.isLongTermMember
      ? "Balance due before arrival (first month)"
      : "Balance due before arrival";
    return {
      balanceLine: `${label}: ${formatUsd(payment.balanceDueBeforeArrivalCents)}.`,
      showPayButton: payment.payableNowCents > 0,
    };
  }

  if (payment.nextPaymentDueDate && payment.nextPaymentDueCents) {
    return {
      balanceLine: `Your first month is paid in full. Next payment of ${formatUsd(payment.nextPaymentDueCents)} is due on ${payment.nextPaymentDueDate}.`,
      showPayButton: payment.payableNowCents > 0,
    };
  }

  return {
    balanceLine: "Your reservation is confirmed. We will send a reminder before your next payment is due.",
    showPayButton: false,
  };
}

export async function sendPublicCampReservationConfirmationEmail(input: {
  to: string;
  campName: string;
  guestOrMemberName: string;
  checkInDate: string;
  checkOutDate: string;
  siteTypeLabel: string;
  siteAssignmentLabel: string;
  payment: PublicReservationConfirmationPayment;
  payBalanceUrl?: string | null;
  notifyMrs?: boolean;
  caretakerCc?: string[];
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Public reservation confirmation for ${input.to}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping public reservation confirmation");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = input.guestOrMemberName?.trim() || "there";
  const { balanceLine, showPayButton } = buildConfirmationPaymentCopy(input.payment);
  const cancellationPolicyUrl = campCancellationPolicyUrl();
  const payLine =
    showPayButton && input.payBalanceUrl
      ? `\nPay online: ${input.payBalanceUrl}\n`
      : "";

  const textContent = `Your reservation at ${input.campName} is confirmed.

Hi ${name},

We received your reservation for ${input.siteTypeLabel} from ${input.checkInDate} to ${input.checkOutDate}.

Your assigned site: ${input.siteAssignmentLabel}

${balanceLine}${payLine}
A Member Relations Specialist will follow up with you if anything else is needed before your arrival.

By completing this reservation you agree to our cancellation & refund policy:
${cancellationPolicyUrl}

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#1a120b;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:520px;background:#2a1f14;border-radius:8px;border:1px solid #d4af3740;">
        <tr><td style="padding:28px 24px;text-align:center;border-bottom:1px solid #d4af3720;">
          <h1 style="margin:0;font-size:20px;color:#f0d48f;">Reservation confirmed</h1>
          <p style="margin:8px 0 0;font-size:14px;color:#e8e0d5b3;">${escapeHtml(input.campName)}</p>
        </td></tr>
        <tr><td style="padding:28px 24px;color:#e8e0d5;font-size:16px;line-height:1.55;">
          <p style="margin:0 0 16px;">Hi ${escapeHtml(name)},</p>
          <p style="margin:0 0 16px;">We received your reservation for <strong>${escapeHtml(input.siteTypeLabel)}</strong> from <strong>${escapeHtml(input.checkInDate)}</strong> to <strong>${escapeHtml(input.checkOutDate)}</strong>.</p>
          <p style="margin:0 0 16px;padding:14px 16px;background:#1a120b;border-radius:6px;border:1px solid #d4af3725;">
            <span style="display:block;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#d4af37;margin-bottom:6px;">Your assigned site</span>
            <strong style="color:#f0d48f;">${escapeHtml(input.siteAssignmentLabel)}</strong>
          </p>
          <p style="margin:0 0 16px;">${escapeHtml(balanceLine)}</p>
          ${
            showPayButton && input.payBalanceUrl
              ? `<p style="margin:0 0 16px;"><a href="${escapeHtml(input.payBalanceUrl)}" style="display:inline-block;padding:12px 20px;background:#d4af37;color:#1a120b;text-decoration:none;border-radius:6px;font-weight:600;">Pay online</a></p>`
              : ""
          }
          <p style="margin:0 0 12px;font-size:14px;color:#e8e0d5b3;">A Member Relations Specialist will follow up with you if anything else is needed before your arrival.</p>
          <p style="margin:0;font-size:13px;color:#e8e0d5b3;line-height:1.5;">By completing this reservation you agree to our <a href="${escapeHtml(cancellationPolicyUrl)}" style="color:#d4af37;text-decoration:underline;">cancellation &amp; refund policy</a>.</p>
        </td></tr>
        <tr><td style="padding:14px 24px;background:#1a120b;border-top:1px solid #d4af3720;">
          <p style="margin:0;font-size:12px;color:#e8e0d560;">Lost Dutchman's Mining Association</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  try {
    const cc =
      input.caretakerCc && input.caretakerCc.length > 0 ? input.caretakerCc : undefined;
    await sgMail.send({
      to: input.to,
      cc,
      bcc: input.notifyMrs !== false ? mrsNotifyBcc() : undefined,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Your ${input.campName} campsite reservation is confirmed`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid public reservation confirmation error:", e);
    return false;
  }
}

function familyLegacyEmailShell(heading: string, bodyHtml: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#1a120b;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:560px;background:#2a1f14;border-radius:8px;border:1px solid #d4af3740;">
        <tr><td style="padding:28px 24px;text-align:center;border-bottom:1px solid #d4af3720;">
          <h1 style="margin:0;font-size:20px;color:#f0d48f;">${escapeHtml(heading)}</h1>
        </td></tr>
        <tr><td style="padding:28px 24px;color:#e8e0d5;font-size:15px;line-height:1.55;">${bodyHtml}</td></tr>
        <tr><td style="padding:14px 24px;background:#1a120b;border-top:1px solid #d4af3720;">
          <p style="margin:0;font-size:12px;color:#e8e0d560;">Lost Dutchman's Mining Association</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();
}

/** Tells the member's Salesforce contact owner a Family Legacy order was paid and the addendum is needed. */
export async function sendFamilyLegacyOwnerNotificationEmail(input: {
  to: string;
  ownerName: string;
  memberName: string;
  memberNumber: string | null;
  memberEmail: string | null;
  description: string;
  salesforceUrl: string | null;
  taskCreated: boolean;
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Family Legacy owner notice to ${input.to}:\n${input.description}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping Family Legacy owner notice");
    return false;
  }
  sgMail.setApiKey(apiKey);

  const greeting = input.ownerName ? `Hi ${input.ownerName.split(" ")[0]},` : "Hi,";
  const taskLine = input.taskCreated
    ? "A Salesforce task has been added to your list on this member's contact record."
    : "The website could not create a Salesforce task for this order, so please track it from this email.";
  const memberLine = `${input.memberName}${input.memberNumber ? ` (#${input.memberNumber})` : ""}${
    input.memberEmail ? ` · ${input.memberEmail}` : ""
  }`;

  const text = `${greeting}

${memberLine} paid for the Complete Family Legacy add-on online. ${taskLine}

${input.description}
${input.salesforceUrl ? `\nOpen in Salesforce: ${input.salesforceUrl}\n` : ""}
Lost Dutchman's Mining Association website`;

  const html = familyLegacyEmailShell(
    "Family Legacy add-on paid: addendum needed",
    `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>
     <p style="margin:0 0 16px;"><strong>${escapeHtml(memberLine)}</strong> paid for the Complete Family Legacy add-on online. ${escapeHtml(taskLine)}</p>
     <pre style="margin:0 0 20px;padding:14px 16px;background:#1a120b;border:1px solid #d4af3725;border-radius:6px;white-space:pre-wrap;font-family:inherit;font-size:14px;color:#e8e0d5;">${escapeHtml(input.description)}</pre>
     ${
       input.salesforceUrl
         ? `<p style="margin:0;"><a href="${escapeHtml(input.salesforceUrl)}" style="display:inline-block;padding:12px 20px;background:#d4af37;color:#1a120b;text-decoration:none;border-radius:6px;font-weight:600;">Open contact in Salesforce</a></p>`
         : ""
     }`
  );

  try {
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Family Legacy add-on paid — send addendum to ${input.memberName}`,
      text,
      html,
    });
    return true;
  } catch (e) {
    console.error("SendGrid Family Legacy owner notice error:", e);
    return false;
  }
}

/** Member confirmation after paying for the Family Legacy add-on online. */
export async function sendFamilyLegacyMemberConfirmationEmail(input: {
  to: string;
  memberName: string;
  amountCents: number;
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Family Legacy confirmation to ${input.to}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping Family Legacy confirmation");
    return false;
  }
  sgMail.setApiKey(apiKey);

  const firstName = input.memberName.split(" ")[0] || "there";
  const amount = `$${(input.amountCents / 100).toFixed(2)}`;
  const addOns = "Transferability, Companion, and Pre-Paid Transfer Fee";

  const text = `Thank you, ${firstName}.

We received your ${amount} payment for the Complete Family Legacy add-on (${addOns}).

What happens next:
1. Member Services will email you the Family Legacy addendum through Adobe Sign.
2. Once you sign it, your add-ons are applied to your membership.

If you haven't chosen a companion or heir yet, that's fine. Member Services will help you with that when they send the addendum.

Questions? Call (888) 465-3717.

Lost Dutchman's Mining Association`;

  const html = familyLegacyEmailShell(
    "Your Family Legacy add-on is paid",
    `<p style="margin:0 0 16px;">Thank you, ${escapeHtml(firstName)}.</p>
     <p style="margin:0 0 16px;">We received your <strong>${escapeHtml(amount)}</strong> payment for the Complete Family Legacy add-on (${escapeHtml(addOns)}).</p>
     <p style="margin:0 0 8px;"><strong style="color:#f0d48f;">What happens next</strong></p>
     <ol style="margin:0 0 16px;padding-left:20px;">
       <li style="margin-bottom:6px;">Member Services will email you the Family Legacy addendum through Adobe Sign.</li>
       <li>Once you sign it, your add-ons are applied to your membership.</li>
     </ol>
     <p style="margin:0 0 16px;">If you haven't chosen a companion or heir yet, that's fine. Member Services will help you with that when they send the addendum.</p>
     <p style="margin:0;font-size:14px;color:#e8e0d5b3;">Questions? Call (888) 465-3717.</p>`
  );

  try {
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: "Your Family Legacy add-on purchase — next steps",
      text,
      html,
    });
    return true;
  } catch (e) {
    console.error("SendGrid Family Legacy confirmation error:", e);
    return false;
  }
}

/** New website lead (Detector Academy interest, membership questions) for Member Services to follow up on. */
export async function sendMemberServicesLeadEmail(input: {
  to: string[];
  heading: string;
  subject: string;
  intro: string;
  summary: string;
  salesforceUrl: string | null;
  taskCreated: boolean;
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] ${input.heading} to ${input.to.join(", ")}:\n${input.summary}`);
      return true;
    }
    console.warn(`SENDGRID_API_KEY not set; skipping lead email: ${input.heading}`);
    return false;
  }
  sgMail.setApiKey(apiKey);

  const intro = input.intro;
  const taskLine = input.taskCreated
    ? "A follow-up task has been added in Salesforce."
    : "The website couldn't create a Salesforce task for this lead, so please track it from this email.";

  const text = `${intro}

${input.summary}

${taskLine}
${input.salesforceUrl ? `\nSalesforce contact: ${input.salesforceUrl}\n` : ""}
Lost Dutchman's Mining Association website`;

  const html = familyLegacyEmailShell(
    input.heading,
    `<p style="margin:0 0 16px;"><strong>${escapeHtml(intro)}</strong></p>
     <pre style="margin:0 0 16px;padding:14px 16px;background:#1a120b;border:1px solid #d4af3725;border-radius:6px;white-space:pre-wrap;font-family:inherit;font-size:14px;color:#e8e0d5;">${escapeHtml(input.summary)}</pre>
     <p style="margin:0 0 20px;">${escapeHtml(taskLine)}</p>
     ${
       input.salesforceUrl
         ? `<p style="margin:0;"><a href="${escapeHtml(input.salesforceUrl)}" style="display:inline-block;padding:12px 20px;background:#d4af37;color:#1a120b;text-decoration:none;border-radius:6px;font-weight:600;">Open contact in Salesforce</a></p>`
         : ""
     }`
  );

  try {
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: input.subject,
      text,
      html,
    });
    return true;
  } catch (e) {
    console.error(`SendGrid lead email error (${input.heading}):`, e);
    return false;
  }
}

/** Asks Member Services (Gen and Nannette) to apply an online dues payment in Salesforce. */
export async function sendMemberDuesStaffNotificationEmail(input: {
  to: string[];
  memberName: string;
  memberNumber: string | null;
  totalLabel: string;
  notice: string;
  onAutoPay: boolean;
  salesforceUrl: string | null;
  stripeUrl: string | null;
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Dues payment notice to ${input.to.join(", ")}:\n${input.notice}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping dues payment notice");
    return false;
  }
  sgMail.setApiKey(apiKey);

  const who = `${input.memberName}${input.memberNumber ? ` (#${input.memberNumber})` : ""}`;
  const intro = `${who} paid ${input.totalLabel} toward their dues on the member website. Please apply it in Salesforce.`;
  const links = [
    input.salesforceUrl ? `Salesforce contact: ${input.salesforceUrl}` : null,
    input.stripeUrl ? `Stripe payment: ${input.stripeUrl}` : null,
  ].filter(Boolean);

  const text = `${intro}

${input.notice}
${links.length ? `\n${links.join("\n")}\n` : ""}
Lost Dutchman's Mining Association website`;

  const button = (href: string, label: string, primary: boolean) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 20px;${
      primary ? "background:#d4af37;color:#1a120b;" : "border:1px solid #d4af37;color:#f0d48f;"
    }text-decoration:none;border-radius:6px;font-weight:600;">${label}</a>`;

  const html = familyLegacyEmailShell(
    "Online dues payment: apply in Salesforce",
    `<p style="margin:0 0 16px;"><strong>${escapeHtml(intro)}</strong></p>
     <pre style="margin:0 0 20px;padding:14px 16px;background:#1a120b;border:1px solid #d4af3725;border-radius:6px;white-space:pre-wrap;font-family:inherit;font-size:14px;color:#e8e0d5;">${escapeHtml(input.notice)}</pre>
     <p style="margin:0;">${input.salesforceUrl ? button(input.salesforceUrl, "Open contact in Salesforce", true) : ""}${
       input.stripeUrl ? button(input.stripeUrl, "View payment in Stripe", false) : ""
     }</p>`
  );

  try {
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `${input.onAutoPay ? "[AutoPay] " : ""}Apply online dues payment: ${who}, ${input.totalLabel}`,
      text,
      html,
    });
    return true;
  } catch (e) {
    console.error("SendGrid dues payment notice error:", e);
    return false;
  }
}

/** Member receipt for an online dues payment. */
export async function sendMemberDuesReceiptEmail(input: {
  to: string;
  memberName: string;
  memberNumber: string | null;
  totalLabel: string;
  lines: { label: string; amount: string }[];
  onAutoPay: boolean;
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Dues receipt to ${input.to}: ${input.totalLabel}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping dues receipt");
    return false;
  }
  sgMail.setApiKey(apiKey);

  const firstName = input.memberName.split(" ")[0] || "there";
  const applyNote =
    "Member Services will apply this payment to your account. Your balance on the member website updates once it's applied.";
  const autoPayNote = input.onAutoPay
    ? "You're on AutoPay, and this payment doesn't change it. If you'd like an upcoming AutoPay charge adjusted, call (888) 465-3717."
    : null;

  const text = `Thank you, ${firstName}.

We received your ${input.totalLabel} dues payment${input.memberNumber ? ` for membership #${input.memberNumber}` : ""}.

${input.lines.map((l) => `${l.label}: ${l.amount}`).join("\n")}

${applyNote}
${autoPayNote ? `\n${autoPayNote}\n` : ""}
Questions? Call (888) 465-3717.

Lost Dutchman's Mining Association`;

  const rows = input.lines
    .map(
      (l) =>
        `<tr><td style="padding:6px 0;color:#e8e0d5;">${escapeHtml(l.label)}</td><td style="padding:6px 0;text-align:right;color:#e8e0d5;">${escapeHtml(l.amount)}</td></tr>`
    )
    .join("");

  const html = familyLegacyEmailShell(
    "Your dues payment was received",
    `<p style="margin:0 0 16px;">Thank you, ${escapeHtml(firstName)}.</p>
     <p style="margin:0 0 16px;">We received your <strong>${escapeHtml(input.totalLabel)}</strong> dues payment${
       input.memberNumber ? ` for membership #${escapeHtml(input.memberNumber)}` : ""
     }.</p>
     <table role="presentation" width="100%" style="margin:0 0 16px;border-top:1px solid #d4af3725;border-bottom:1px solid #d4af3725;">${rows}</table>
     <p style="margin:0 0 16px;">${escapeHtml(applyNote)}</p>
     ${autoPayNote ? `<p style="margin:0 0 16px;">${escapeHtml(autoPayNote)}</p>` : ""}
     <p style="margin:0;font-size:14px;color:#e8e0d5b3;">Questions? Call (888) 465-3717.</p>`
  );

  try {
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Receipt: your LDMA dues payment of ${input.totalLabel}`,
      text,
      html,
    });
    return true;
  } catch (e) {
    console.error("SendGrid dues receipt error:", e);
    return false;
  }
}

const RECEIPT_CC_EMAIL = "gricci@goldprospectors.org";

export type PaymentReceiptLineItem = {
  label: string;
  amountCents: number;
};

export type PaymentReceiptReservationDetails = {
  recipientName: string;
  checkInDate: string;
  checkOutDate: string;
  siteName?: string;
};

/**
 * Send a single payment receipt to the member and CC gricci@goldprospectors.org.
 * Optional reservationDetails: when present (e.g. camp reservation payment), shows name and dates in the email.
 */
export async function sendPaymentReceiptEmail(
  to: string,
  campName: string,
  lineItems: PaymentReceiptLineItem[],
  totalCents: number,
  method: "cash" | "card" | "check" | "credit",
  paymentDate: string,
  reservationDetails?: PaymentReceiptReservationDetails | null,
  options?: { bccMrs?: boolean }
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Payment receipt for ${to}: ${(totalCents / 100).toFixed(2)} ${method}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping payment receipt email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const totalDollars = (totalCents / 100).toFixed(2);
  const methodLabel =
    method === "card" ? "Card" : method === "check" ? "Check" : method === "credit" ? "Camp credit" : "Cash";
  const linesText = lineItems.map((l) => `${l.label}: $${(l.amountCents / 100).toFixed(2)}`).join("\n");

  const reservationBlurb =
    reservationDetails &&
    `Reservation: ${reservationDetails.recipientName}${reservationDetails.siteName ? ` — ${reservationDetails.siteName}` : ""}
${reservationDetails.checkInDate} to ${reservationDetails.checkOutDate}

`;

  const textContent = `Payment receipt — ${campName}

Thank you for your payment.

${reservationBlurb ?? ""}${linesText}
Total: $${totalDollars}
Payment method: ${methodLabel}
Date: ${paymentDate}

Lost Dutchman's Mining Association`;

  const linesHtml = lineItems
    .map(
      (l) =>
        `<tr><td style="padding: 8px 0; color: #e8e0d5;">${escapeHtml(l.label)}</td><td style="text-align: right; padding: 8px 0; color: #e8e0d5;">$${(l.amountCents / 100).toFixed(2)}</td></tr>`
    )
    .join("");

  const reservationHtml =
    reservationDetails &&
    `<p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;"><strong>Reservation</strong><br>${escapeHtml(reservationDetails.recipientName)}${reservationDetails.siteName ? ` — ${escapeHtml(reservationDetails.siteName)}` : ""}<br>${escapeHtml(reservationDetails.checkInDate)} to ${escapeHtml(reservationDetails.checkOutDate)}</p>`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Payment receipt — ${escapeHtml(campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Thank you for your payment.</p>
              ${reservationHtml ?? ""}
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 0 0 16px;">
                ${linesHtml}
              </table>
              <p style="margin: 0 0 8px; font-size: 16px; color: #e8e0d5;"><strong>Total: $${totalDollars}</strong></p>
              <p style="margin: 0 0 4px; font-size: 14px; color: #e8e0d5b3;">Payment method: ${escapeHtml(methodLabel)}</p>
              <p style="margin: 0; font-size: 14px; color: #e8e0d5b3;">Date: ${escapeHtml(paymentDate)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      cc: RECEIPT_CC_EMAIL,
      bcc: options?.bccMrs ? mrsNotifyBcc() : undefined,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Payment receipt — ${campName}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid payment receipt error:", e);
    return false;
  }
}

/**
 * Send email when a reservation is modified (dates changed).
 */
export async function sendReservationModifiedEmail(
  to: string,
  campName: string,
  siteName: string,
  checkInDate: string,
  checkOutDate: string,
  guestOrMemberName: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Reservation modified for ${to}: ${siteName}, ${checkInDate}–${checkOutDate}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping reservation modified email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = guestOrMemberName?.trim() || "there";
  const textContent = `Your reservation at ${campName} has been updated.

Hi ${name},

Your reservation at ${siteName} has been modified. Updated dates:

Check-in:  ${checkInDate}
Check-out: ${checkOutDate}

If you have questions, please contact the camp caretaker.

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Reservation updated — ${escapeHtml(campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Your reservation at <strong>${escapeHtml(siteName)}</strong> has been updated. New dates:</p>
              <p style="margin: 0 0 8px; font-size: 16px; color: #e8e0d5;">Check-in: <strong>${escapeHtml(checkInDate)}</strong></p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5;">Check-out: <strong>${escapeHtml(checkOutDate)}</strong></p>
              <p style="margin: 0; font-size: 14px; color: #e8e0d5b3;">If you have questions, please contact the camp caretaker.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Reservation updated — ${siteName} at ${campName}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid reservation modified email error:", e);
    return false;
  }
}

/**
 * Notify guest/member when a caretaker moves their reservation to a different site.
 */
export async function sendReservationSiteMovedEmail(input: {
  to: string;
  campName: string;
  newSiteLabel: string;
  previousSiteLabel?: string | null;
  checkInDate: string;
  checkOutDate: string;
  guestOrMemberName: string;
  caretakerCc?: string[];
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        `[DEV] Site moved email for ${input.to}: ${input.newSiteLabel}, ${input.checkInDate}–${input.checkOutDate}`
      );
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping site moved email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = input.guestOrMemberName?.trim() || "there";
  const fromLine =
    input.previousSiteLabel && input.previousSiteLabel !== input.newSiteLabel
      ? `from ${input.previousSiteLabel} to ${input.newSiteLabel}`
      : `to ${input.newSiteLabel}`;

  const textContent = `Your campsite assignment at ${input.campName} has been updated.

Hi ${name},

The caretaker at ${input.campName} has moved your reservation ${fromLine}.

Check-in:  ${input.checkInDate}
Check-out: ${input.checkOutDate}

If you have questions, please call ${LDMA_MEMBER_SERVICES_PHONE}.

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Campsite moved — ${escapeHtml(input.campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">The caretaker at <strong>${escapeHtml(input.campName)}</strong> has moved your reservation ${escapeHtml(fromLine)}.</p>
              <p style="margin: 0 0 8px; font-size: 16px; color: #e8e0d5;">Check-in: <strong>${escapeHtml(input.checkInDate)}</strong></p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5;">Check-out: <strong>${escapeHtml(input.checkOutDate)}</strong></p>
              <p style="margin: 0; font-size: 14px; color: #e8e0d5b3;">If you have questions, please call <strong>${LDMA_MEMBER_SERVICES_PHONE}</strong>.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    const cc =
      input.caretakerCc && input.caretakerCc.length > 0 ? input.caretakerCc : undefined;
    await sgMail.send({
      to: input.to,
      cc,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Your ${input.campName} campsite has been moved to ${input.newSiteLabel}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid site moved email error:", e);
    return false;
  }
}

/**
 * Notify guest/member that their reservation was cancelled. Refund lines appear only when a refund was issued.
 */
export async function sendReservationCancelledEmail(input: {
  to: string;
  campName: string;
  siteLabel: string;
  checkInDate: string;
  checkOutDate: string;
  guestOrMemberName: string;
  cardRefundCents?: number;
  cashRefundCents?: number;
  caretakerCc?: string[];
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        `[DEV] Reservation cancelled email for ${input.to}: ${input.siteLabel}, ${input.checkInDate}–${input.checkOutDate}`
      );
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping reservation cancelled email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = input.guestOrMemberName?.trim() || "there";
  const refundLines: string[] = [];
  if (input.cardRefundCents && input.cardRefundCents > 0) {
    refundLines.push(
      `${formatUsd(input.cardRefundCents)} has been refunded to your card. Please allow 5–10 business days for it to appear.`
    );
  }
  if (input.cashRefundCents && input.cashRefundCents > 0) {
    refundLines.push(`${formatUsd(input.cashRefundCents)} will be refunded in cash by the camp caretaker.`);
  }
  const policyUrl = campCancellationPolicyUrl();

  const textContent = `Your reservation at ${input.campName} has been cancelled.

Hi ${name},

Your reservation at ${input.siteLabel} has been cancelled.

Check-in:  ${input.checkInDate}
Check-out: ${input.checkOutDate}
${refundLines.length > 0 ? `\n${refundLines.join("\n")}\n` : ""}
Cancellation policy: ${policyUrl}

If you have questions, please call ${LDMA_MEMBER_SERVICES_PHONE}.

Lost Dutchman's Mining Association`;

  const refundHtml = refundLines
    .map(
      (line) =>
        `<p style="margin: 0 0 12px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">${escapeHtml(line)}</p>`
    )
    .join("");

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Reservation cancelled — ${escapeHtml(input.campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Your reservation at <strong>${escapeHtml(input.siteLabel)}</strong> has been cancelled.</p>
              <p style="margin: 0 0 8px; font-size: 16px; color: #e8e0d5;">Check-in: <strong>${escapeHtml(input.checkInDate)}</strong></p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5;">Check-out: <strong>${escapeHtml(input.checkOutDate)}</strong></p>
              ${refundHtml}
              <p style="margin: 12px 0 12px; font-size: 14px; color: #e8e0d5b3;">View our <a href="${escapeHtml(policyUrl)}" style="color: #f0d48f;">cancellation policy</a>.</p>
              <p style="margin: 0; font-size: 14px; color: #e8e0d5b3;">If you have questions, please call <strong>${LDMA_MEMBER_SERVICES_PHONE}</strong>.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    const cc =
      input.caretakerCc && input.caretakerCc.length > 0 ? input.caretakerCc : undefined;
    await sgMail.send({
      to: input.to,
      cc,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Reservation cancelled — ${input.siteLabel} at ${input.campName}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid reservation cancelled email error:", e);
    return false;
  }
}

export {
  BALANCE_REMINDER_DAYS_BEFORE,
  BALANCE_REMINDER_STAGES,
  type BalanceReminderKind,
  type BalanceReminderStage,
} from "@/lib/balance-reminder-email";

/**
 * Remind guest/member to pay campsite balance before check-in or before a billing period.
 */
export async function sendReservationBalanceReminderEmail(
  input: BalanceReminderEmailInput & { to: string }
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Balance reminder (${input.stage}, ${input.reminderKind ?? "before_arrival"}) for ${input.to}`);
      return true;
    }
    return false;
  }

  sgMail.setApiKey(apiKey);
  const { subject, text, html } = buildBalanceReminderEmail(input);

  try {
    // Branded click tracking uses http://url*.myldma.com (no SSL) and Chrome
    // warns "This site doesn’t support a secure connection" — bad for pay links.
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject,
      text,
      html,
      trackingSettings: {
        clickTracking: { enable: false, enableText: false },
      },
    });
    return true;
  } catch (e) {
    console.error("SendGrid balance reminder error:", e);
    return false;
  }
}

export type MrsDigestNewBooking = {
  campName: string;
  guestLabel: string;
  email: string;
  checkIn: string;
  checkOut: string;
  siteLabel: string;
  balanceDueCents: number;
};

export type MrsDigestBalanceDue = {
  campName: string;
  guestLabel: string;
  email: string;
  checkIn: string;
  checkOut: string;
  balanceDueCents: number;
  daysUntilCheckIn: number;
};

/**
 * Daily digest for Member Relations: new web bookings + balances due soon.
 */
export async function sendMrsReservationDigestEmail(input: {
  to: string;
  newBookings: MrsDigestNewBooking[];
  balancesDue: MrsDigestBalanceDue[];
  adminUrl: string;
}): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] MRS digest to ${input.to}: ${input.newBookings.length} new, ${input.balancesDue.length} due`);
      return true;
    }
    return false;
  }

  if (input.newBookings.length === 0 && input.balancesDue.length === 0) {
    return true;
  }

  sgMail.setApiKey(apiKey);

  const formatUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

  const newLines =
    input.newBookings.length === 0
      ? "None in the last 24 hours."
      : input.newBookings
          .map(
            (b) =>
              `• ${b.campName} — ${b.guestLabel} (${b.email})\n  ${b.checkIn} to ${b.checkOut} · ${b.siteLabel}\n  Balance: ${formatUsd(b.balanceDueCents)}`
          )
          .join("\n\n");

  const dueLines =
    input.balancesDue.length === 0
      ? "None in the next 7 days."
      : input.balancesDue
          .map(
            (b) =>
              `• ${b.campName} — ${b.guestLabel} (${b.email})\n  Check-in ${b.checkIn} (${b.daysUntilCheckIn}d) · Balance ${formatUsd(b.balanceDueCents)}`
          )
          .join("\n\n");

  const textContent = `LDMA campsite reservation digest

New online bookings (last 24 hours):
${newLines}

Balances due (check-in within 7 days):
${dueLines}

Caretaker portal: ${input.adminUrl}

Lost Dutchman's Mining Association`;

  const listHtml = (items: string) =>
    `<pre style="margin:0 0 20px;padding:14px 16px;background:#1a120b;border-radius:6px;border:1px solid #d4af3725;color:#e8e0d5;font-size:13px;line-height:1.5;white-space:pre-wrap;font-family:ui-monospace,Menlo,monospace;">${escapeHtml(items)}</pre>`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#1a120b;">
  <table role="presentation" width="100%" style="background:#1a120b;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:600px;background:#2a1f14;border-radius:8px;border:1px solid #d4af3740;">
        <tr><td style="padding:24px;border-bottom:1px solid #d4af3720;">
          <h1 style="margin:0;font-size:20px;color:#f0d48f;">Campsite reservation digest</h1>
        </td></tr>
        <tr><td style="padding:24px;color:#e8e0d5;">
          <h2 style="margin:0 0 8px;font-size:14px;color:#d4af37;text-transform:uppercase;letter-spacing:.06em;">New online bookings (24h)</h2>
          ${listHtml(newLines)}
          <h2 style="margin:0 0 8px;font-size:14px;color:#d4af37;text-transform:uppercase;letter-spacing:.06em;">Balances due (7 days)</h2>
          ${listHtml(dueLines)}
          <p style="margin:0;"><a href="${escapeHtml(input.adminUrl)}" style="color:#d4af37;">Open caretaker portal</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  try {
    await sgMail.send({
      to: input.to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `LDMA campsite digest — ${input.newBookings.length} new, ${input.balancesDue.length} balances due`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid MRS digest error:", e);
    return false;
  }
}

/**
 * Send thank-you email at end of stay (reservation or check-in).
 * Used by cron job the day after check-out.
 */
export async function sendStayThankYouEmail(
  to: string,
  campName: string,
  recipientName: string,
  checkInDate: string,
  checkOutDate: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Stay thank-you for ${to}: ${campName}, ${checkInDate}–${checkOutDate}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping stay thank-you email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = recipientName?.trim() || "there";
  const textContent = `Thank you for staying at ${campName}

Hi ${name},

Your stay from ${checkInDate} to ${checkOutDate} is complete. We hope you had a great time and we look forward to seeing you again.

Thank you for being part of the LDMA community.

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Thank you for staying at ${escapeHtml(campName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Your stay from <strong>${escapeHtml(checkInDate)}</strong> to <strong>${escapeHtml(checkOutDate)}</strong> is complete. We hope you had a great time and we look forward to seeing you again.</p>
              <p style="margin: 0; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Thank you for being part of the LDMA community.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Thank you for staying at ${campName}`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid stay thank-you email error:", e);
    return false;
  }
}

const EXCLUSIVE_OFFERS_COLLECTION_URL = "/collections/exclusive-offers-for-ldma-members";

export type ExclusiveOfferProduct = { id: string; title: string; handle: string };

export async function sendExclusiveOffersNotificationEmail(
  email: string,
  firstName: string | undefined,
  products: ExclusiveOfferProduct[],
  baseUrl: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Exclusive offers notification for ${email}:`, products.length, "products");
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping exclusive offers email");
    return false;
  }

  sgMail.setApiKey(apiKey);
  const name = firstName || "there";
  const collectionUrl = `${baseUrl}${EXCLUSIVE_OFFERS_COLLECTION_URL}`;

  const itemsHtml = products
    .map(
      (p) => `
    <tr>
      <td style="padding: 12px 24px; border-bottom: 1px solid #d4af3720;">
        <p style="margin: 0 0 4px; font-size: 16px; font-weight: 600; color: #f0d48f;">
          <a href="${baseUrl}/products/${encodeURIComponent(p.handle)}" style="color: #f0d48f; text-decoration: none;">${escapeHtml(p.title)}</a>
        </p>
        <p style="margin: 0;">
          <a href="${baseUrl}/products/${encodeURIComponent(p.handle)}" style="color: #d4af37; font-size: 14px; text-decoration: underline;">View offer →</a>
        </p>
      </td>
    </tr>
  `
    )
    .join("");

  const count = products.length;
  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">New exclusive member offers</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 24px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">We've added <strong>${count}</strong> new ${count === 1 ? "offer" : "offers"} to Exclusive Offers for LDMA Members.</p>
            </td>
          </tr>
          ${itemsHtml}
          <tr>
            <td style="padding: 16px 24px;">
              <p style="margin: 0 0 8px;">
                <a href="${collectionUrl}" style="display: inline-block; padding: 14px 24px; background-color: #d4af37; color: #1a120b; font-weight: 600; text-decoration: none; border-radius: 8px;">View all exclusive offers</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">You're receiving this because you opted in on the exclusive offers page. You can change this in your <a href="${baseUrl}/members/profile" style="color: #d4af37;">profile</a> or on the <a href="${baseUrl}${EXCLUSIVE_OFFERS_COLLECTION_URL}" style="color: #d4af37;">exclusive offers</a> page.</p>
              <p style="margin: 8px 0 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  const textLines = products.map(
    (p) => `${p.title}\n${baseUrl}/products/${p.handle}`
  );
  const textContent = `Hi ${name},

We've added ${count} new ${count === 1 ? "offer" : "offers"} to Exclusive Offers for LDMA Members.

${textLines.join("\n\n")}

View all exclusive offers: ${collectionUrl}

You're receiving this because you opted in to exclusive offer notifications.`;

  try {
    await sgMail.send({
      to: email,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: count === 1
        ? `New LDMA exclusive offer: ${products[0].title}`
        : `${count} new LDMA exclusive member offers`,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid exclusive offers notification error:", e);
    return false;
  }
}

import type { LegacyOfferType } from "@/lib/legacy-offer";
import { getLegacyOfferConfig } from "@/lib/legacy-offer";

export type { LegacyOfferType };

export async function sendLegacyOfferEmail(
  email: string,
  firstName: string | undefined,
  offerType: LegacyOfferType,
  baseUrl: string
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(`[DEV] Legacy offer email for ${email}, type: ${offerType}`);
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping legacy offer email");
    return false;
  }

  sgMail.setApiKey(apiKey);
  const name = firstName || "there";
  const config = getLegacyOfferConfig(offerType);
  const membersUrl = `${baseUrl}/members`;
  const phone = "(888) 465-3717";

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 520px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">Build Your Family Legacy</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 20px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Thanks for requesting your personalized offer. Based on your membership, here's what we're offering:</p>
              <div style="padding: 20px; background: #1a120b; border-radius: 8px; border-left: 4px solid #d4af37; margin-bottom: 24px;">
                <p style="margin: 0 0 8px; font-size: 18px; font-weight: 600; color: #f0d48f;">${escapeHtml(config.headline)}</p>
                <p style="margin: 0 0 16px; font-size: 15px; color: #e8e0d5; line-height: 1.5;">${escapeHtml(config.body)}</p>
                <p style="margin: 0; font-size: 20px; font-weight: 700; color: #d4af37;">${config.price} <span style="font-size: 14px; font-weight: 400; color: #e8e0d5b3; text-decoration: line-through;">${config.regularPrice}</span></p>
              </div>
              <p style="margin: 0 0 20px; font-size: 15px; color: #e8e0d5; line-height: 1.5;">To take advantage of this offer, call us or log in to your member profile on our website.</p>
              <p style="margin: 0 0 8px;">
                <a href="tel:8884653717" style="display: inline-block; padding: 14px 24px; background-color: #d4af37; color: #1a120b; font-weight: 600; text-decoration: none; border-radius: 8px;">Call ${phone}</a>
              </p>
              <p style="margin: 0 0 8px; font-size: 14px; color: #e8e0d5b3;">or</p>
              <p style="margin: 0;">
                <a href="${membersUrl}" style="display: inline-block; padding: 14px 24px; border: 2px solid #d4af37; color: #d4af37; font-weight: 600; text-decoration: none; border-radius: 8px;">Log in to Member Profile</a>
              </p>
              <p style="margin: 24px 0 0; font-size: 13px; color: #e8e0d5b3;">Questions? Call us at ${phone} — we're happy to help.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  const textContent = `Hi ${name},

Thanks for requesting your personalized offer. Based on your membership, here's what we're offering:

${config.headline}
${config.body}

Price: ${config.price} (regularly ${config.regularPrice})

To take advantage:
- Call ${phone}
- Or log in to your member profile: ${membersUrl}

Questions? Call us at ${phone}.`;

  try {
    await sgMail.send({
      to: email,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: `Your LDMA Family Legacy Offer — ${config.headline}`,
      text: textContent,
      html: htmlContent,
      trackingSettings: {
        clickTracking: { enable: false },
      },
    });
    return true;
  } catch (e) {
    console.error("SendGrid legacy offer error:", e);
    return false;
  }
}

const CHAT_TRANSCRIPT_BCC_DEFAULT =
  "gmiller@goldprospectors.org,gricci@goldprospectors.org";

function escapeHtmlChat(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Send LDMA Assistant chat transcript to the visitor; BCC team addresses. */
export async function sendChatTranscriptEmail(
  to: string,
  messages: Array<{ role: string; content: string }>
): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY;
  const bccRaw =
    process.env.CHAT_TRANSCRIPT_BCC || CHAT_TRANSCRIPT_BCC_DEFAULT;
  const bcc = bccRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log("[DEV] Chat transcript to", to, messages.length, "messages");
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping chat transcript email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const textLines = messages.map((m) => {
    const label = m.role === "user" ? "You" : "LDMA Assistant";
    return `${label}:\n${m.content}\n`;
  });
  const textContent = `Your LDMA Assistant conversation\n\n${textLines.join("\n---\n\n")}\n\n—\nLost Dutchman's Mining Association • myldma.com`;

  const htmlBody = messages
    .map((m) => {
      const label = m.role === "user" ? "You" : "LDMA Assistant";
      const bg = m.role === "user" ? "#2a1f14" : "#1a120b";
      return `<div style="margin-bottom:16px;padding:12px 14px;border-radius:8px;background:${bg};border:1px solid #d4af3730;"><div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#d4af37;margin-bottom:8px;">${label}</div><div style="color:#e8e0d5;font-size:15px;line-height:1.5;white-space:pre-wrap;">${escapeHtmlChat(m.content)}</div></div>`;
    })
    .join("");

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#1a120b;padding:24px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:560px;background:#2a1f14;border-radius:12px;border:1px solid #d4af3740;overflow:hidden;">
        <tr><td style="padding:20px 20px 8px;text-align:center;border-bottom:1px solid #d4af3720;">
          <p style="margin:0;font-size:18px;font-weight:600;color:#f0d48f;">Your LDMA Assistant conversation</p>
          <p style="margin:8px 0 0;font-size:13px;color:#e8e0d580;">Lost Dutchman's Mining Association</p>
        </td></tr>
        <tr><td style="padding:20px;">${htmlBody}</td></tr>
        <tr><td style="padding:16px 20px;background:#1a120b;border-top:1px solid #d4af3720;">
          <p style="margin:0;font-size:12px;color:#e8e0d560;">myldma.com &bull; 888-465-3717</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  try {
    await sgMail.send({
      to,
      bcc: bcc.length > 0 ? bcc : undefined,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: "Your LDMA Assistant conversation",
      text: textContent,
      html: htmlContent,
      trackingSettings: {
        clickTracking: { enable: false },
        openTracking: { enable: false },
      },
    });
    return true;
  } catch (e) {
    console.error("SendGrid chat transcript error:", e);
    return false;
  }
}

export type StantonDetectorTrainingEmailKind = "confirmed" | "waitlist" | "promoted";

/**
 * Transactional status email for Stanton detector training (seat confirmed, waitlist, or promoted).
 */
export async function sendStantonDetectorTrainingStatusEmail(input: {
  to: string;
  memberName: string;
  kind: StantonDetectorTrainingEmailKind;
  sessionLabel: string;
  trainerName: string;
  locationLabel: string;
  manageUrl: string;
  waitlistPosition?: number | null;
}): Promise<boolean> {
  const to = input.to.trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return false;

  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        `[DEV] Detector training ${input.kind} email → ${to} (${input.sessionLabel}, pos ${input.waitlistPosition ?? "—"})`
      );
      return true;
    }
    console.warn("SENDGRID_API_KEY not set; skipping detector training email");
    return false;
  }

  sgMail.setApiKey(apiKey);

  const name = input.memberName?.trim() || "there";
  const position =
    typeof input.waitlistPosition === "number" && input.waitlistPosition > 0
      ? input.waitlistPosition
      : null;

  let subject: string;
  let headline: string;
  let bodyLead: string;
  let statusLine: string;

  if (input.kind === "waitlist") {
    subject = `You're on the waitlist — detector training ${input.sessionLabel}`;
    headline = "You're on the waitlist";
    statusLine = position
      ? `You're waitlist #${position} for Kevin Hoagland's detector training on ${input.sessionLabel}.`
      : `You're on the waitlist for Kevin Hoagland's detector training on ${input.sessionLabel}.`;
    bodyLead =
      "We'll email you right away if a seat opens. Training itself is free; you still need a Stanton stay covering both nights and to be checked in both days.";
  } else if (input.kind === "promoted") {
    subject = `A seat opened — you're confirmed for detector training ${input.sessionLabel}`;
    headline = "You're confirmed";
    statusLine = `Good news — a seat opened and you're now registered for Kevin Hoagland's detector training on ${input.sessionLabel}.`;
    bodyLead =
      "Please plan to be checked in at Stanton both training nights. Bring your detector, headphones, digging tools, and clothing for the desert.";
  } else {
    subject = `You're confirmed — detector training ${input.sessionLabel}`;
    headline = "You're confirmed";
    statusLine = `You're registered for Kevin Hoagland's detector training on ${input.sessionLabel}.`;
    bodyLead =
      "Training itself is free. Be checked in at Stanton both nights. Bring your detector, headphones, digging tools, and clothing for the desert.";
  }

  const textContent = `${headline}

Hi ${name},

${statusLine}

${bodyLead}

Location: ${input.locationLabel}
Trainer: ${input.trainerName}

Can't make it? Please free your seat (or leave the waitlist) so someone else can go:
${input.manageUrl}

Questions: ${LDMA_MEMBER_SERVICES_PHONE}

Lost Dutchman's Mining Association`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #1a120b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #1a120b; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; background-color: #2a1f14; border-radius: 8px; border: 1px solid #d4af3740; overflow: hidden;">
          <tr>
            <td style="padding: 32px 24px; text-align: center; border-bottom: 1px solid #d4af3720;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 600; color: #f0d48f; letter-spacing: 0.05em;">LDMA</h1>
              <p style="margin: 8px 0 0; font-size: 14px; color: #e8e0d5b3;">${escapeHtml(headline)} — detector training</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 24px;">
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">Hi ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 16px; color: #e8e0d5; line-height: 1.5;">${escapeHtml(statusLine)}</p>
              <p style="margin: 0 0 20px; font-size: 15px; color: #e8e0d5b3; line-height: 1.5;">${escapeHtml(bodyLead)}</p>
              <p style="margin: 0 0 8px; font-size: 14px; color: #e8e0d5; line-height: 1.5;"><strong style="color:#f0d48f;">When:</strong> ${escapeHtml(input.sessionLabel)}</p>
              <p style="margin: 0 0 8px; font-size: 14px; color: #e8e0d5; line-height: 1.5;"><strong style="color:#f0d48f;">Where:</strong> ${escapeHtml(input.locationLabel)}</p>
              <p style="margin: 0 0 24px; font-size: 14px; color: #e8e0d5; line-height: 1.5;"><strong style="color:#f0d48f;">Trainer:</strong> ${escapeHtml(input.trainerName)}</p>
              <p style="margin: 0 0 12px; font-size: 14px; color: #e8e0d5b3; line-height: 1.5;">Can't make it? Please free your seat (or leave the waitlist) so someone else can go:</p>
              <p style="margin: 0 0 20px; text-align: center;">
                <a href="${escapeHtml(input.manageUrl)}" style="display:inline-block; padding:12px 22px; background-color:#d4af37; color:#1a120b; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">Manage my signup</a>
              </p>
              <p style="margin: 0; font-size: 13px; color: #e8e0d580; line-height: 1.5;">Questions: ${escapeHtml(LDMA_MEMBER_SERVICES_PHONE)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px; background-color: #1a120b; border-top: 1px solid #d4af3720;">
              <p style="margin: 0; font-size: 12px; color: #e8e0d560;">Lost Dutchman's Mining Association &bull; 1976–2026</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  try {
    await sgMail.send({
      to,
      from: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject,
      text: textContent,
      html: htmlContent,
    });
    return true;
  } catch (e) {
    console.error("SendGrid detector training email error:", e);
    return false;
  }
}
