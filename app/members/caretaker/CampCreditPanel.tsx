"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { parseCaretakerLookupInput } from "@/lib/member-contact-search";
import { formatCentsAsCurrency } from "@/lib/reservation-pricing";
import {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  STANTON_CAMP_SLUG,
} from "@/lib/camp-credit-shared";

type LookupResult = {
  contactId: string;
  memberNumber: string;
  displayName: string;
  email: string | null;
};

type LookupMatch = {
  contactId: string;
  memberNumber: string | null;
  displayName: string;
  email: string | null;
  phone: string | null;
};

type LedgerEntry = {
  id: string;
  entryType: string;
  amountCents: number;
  source: string;
  note: string | null;
  createdAt: string;
};

const CAMP_LABEL = "Stanton, Arizona";

export function CampCreditPanel() {
  const [memberQuery, setMemberQuery] = useState("");
  const [memberLookup, setMemberLookup] = useState<LookupResult | null>(null);
  const [memberMatches, setMemberMatches] = useState<LookupMatch[]>([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [balanceCents, setBalanceCents] = useState<number | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [amountDollars, setAmountDollars] = useState((ACADEMY_DEPOSIT_CREDIT_CENTS / 100).toFixed(2));
  const [note, setNote] = useState("Detector Academy $100 deposit (staff / Salesforce)");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadCredit(contactId: string) {
    const res = await fetch(
      `/api/members/caretaker/admin/camp-credit?contactId=${encodeURIComponent(contactId)}&campSlug=${encodeURIComponent(STANTON_CAMP_SLUG)}`,
      { cache: "no-store" }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? "Could not load credit");
    }
    setBalanceCents(typeof data.balanceCents === "number" ? data.balanceCents : 0);
    setLedger(Array.isArray(data.ledger) ? data.ledger : []);
  }

  async function runMemberLookup(body: Record<string, string>) {
    setMemberLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/members/caretaker/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Lookup failed");
        setMemberLookup(null);
        setMemberMatches([]);
        setBalanceCents(null);
        setLedger([]);
        return;
      }
      if (data.multiple && Array.isArray(data.matches)) {
        setMemberMatches(data.matches);
        setMemberLookup(null);
        setBalanceCents(null);
        setLedger([]);
        return;
      }
      if (!data.contactId || !data.memberNumber) {
        setError("No member on file");
        return;
      }
      const lookup: LookupResult = {
        contactId: data.contactId,
        memberNumber: data.memberNumber,
        displayName: data.displayName,
        email: data.email ?? null,
      };
      setMemberLookup(lookup);
      setMemberMatches([]);
      setMemberQuery(data.memberNumber);
      await loadCredit(lookup.contactId);
    } catch {
      setError("Lookup failed");
    } finally {
      setMemberLoading(false);
    }
  }

  async function issueCredit() {
    if (!memberLookup) {
      setError("Look up a member first");
      return;
    }
    const amountCents = Math.round((parseFloat(amountDollars) || 0) * 100);
    if (amountCents < 1) {
      setError("Enter a positive amount");
      return;
    }
    const confirmed = window.confirm(
      `Issue ${formatCentsAsCurrency(amountCents)} Stanton camp credit to ${memberLookup.displayName} (#${memberLookup.memberNumber})?`
    );
    if (!confirmed) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/members/caretaker/admin/camp-credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: memberLookup.contactId,
          memberNumber: memberLookup.memberNumber,
          memberDisplayName: memberLookup.displayName,
          campSlug: STANTON_CAMP_SLUG,
          amountCents,
          source: CAMP_CREDIT_SOURCES.academyDepositStaff,
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not issue credit");
        return;
      }
      setBalanceCents(typeof data.balanceCents === "number" ? data.balanceCents : amountCents);
      setLedger(Array.isArray(data.ledger) ? data.ledger : []);
      setSuccess(
        `Issued ${formatCentsAsCurrency(amountCents)}. Balance now ${formatCentsAsCurrency(
          typeof data.balanceCents === "number" ? data.balanceCents : 0
        )}.`
      );
    } catch {
      setError("Could not issue credit");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-lg border border-[#d4af37]/25 bg-[#0f0a06]/40 p-4 space-y-4">
      <div>
        <h2 className="text-sm font-medium text-[#f0d48f]">Stanton camp credit</h2>
        <p className="text-xs text-[#e8e0d5]/55 mt-1">
          Issue Detector Academy deposit credit for members who paid Gen in Salesforce (or over the
          phone). Shopify self-serve deposits will issue automatically later. Credit applies to{" "}
          {CAMP_LABEL} site fees; leftover stays on the member for the next stay.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 items-end">
        <div className="min-w-[220px] flex-1">
          <label className="text-[#e8e0d5]/80 text-xs block mb-1">Member #, name, email, or phone</label>
          <input
            type="text"
            value={memberQuery}
            onChange={(e) => setMemberQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const parsed = parseCaretakerLookupInput(memberQuery);
                if (parsed) void runMemberLookup(parsed);
              }
            }}
            placeholder="e.g. 2950793"
            className="w-full px-3 py-2 bg-[#0f0a06] border border-[#d4af37]/30 rounded text-[#e8e0d5] text-sm"
          />
        </div>
        <button
          type="button"
          disabled={memberLoading || !memberQuery.trim()}
          onClick={() => {
            const parsed = parseCaretakerLookupInput(memberQuery);
            if (!parsed) {
              setError("Enter a member number, name, email, or phone");
              return;
            }
            void runMemberLookup(parsed);
          }}
          className="px-4 py-2 bg-[#2a1f14] border border-[#d4af37]/50 text-[#f0d48f] font-semibold rounded-lg text-sm disabled:opacity-50 flex items-center gap-1"
        >
          {memberLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Look up
        </button>
      </div>

      {memberMatches.length > 0 && (
        <ul className="space-y-1 text-sm">
          {memberMatches.map((m) => (
            <li key={m.contactId}>
              <button
                type="button"
                className="text-[#d4af37] hover:underline text-left"
                onClick={() =>
                  void runMemberLookup({ contactId: m.contactId })
                }
              >
                {m.displayName}
                {m.memberNumber ? ` · #${m.memberNumber}` : ""}
                {m.email ? ` · ${m.email}` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}

      {memberLookup && (
        <div className="rounded-md border border-[#d4af37]/20 bg-[#1a120b]/50 p-3 space-y-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <div>
              <p className="text-[#f0d48f] font-medium">{memberLookup.displayName}</p>
              <p className="text-[#e8e0d5]/70 text-xs">
                #{memberLookup.memberNumber}
                {memberLookup.email ? ` · ${memberLookup.email}` : ""}
              </p>
            </div>
            <p className="text-sm text-[#e8e0d5]">
              Balance:{" "}
              <strong className="text-[#6dd472]">
                {balanceCents == null ? "…" : formatCentsAsCurrency(balanceCents)}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <label className="text-[#e8e0d5]/80 text-xs block mb-1">Amount $</label>
              <input
                type="number"
                min={0.01}
                step={0.01}
                value={amountDollars}
                onChange={(e) => setAmountDollars(e.target.value)}
                className="w-28 px-3 py-2 bg-[#0f0a06] border border-[#d4af37]/30 rounded text-[#e8e0d5] text-sm"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="text-[#e8e0d5]/80 text-xs block mb-1">Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 bg-[#0f0a06] border border-[#d4af37]/30 rounded text-[#e8e0d5] text-sm"
              />
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void issueCredit()}
              className="px-4 py-2 bg-[#d4af37] text-[#1a120b] font-semibold rounded-lg text-sm disabled:opacity-50 flex items-center gap-1"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Issue credit
            </button>
          </div>

          {ledger.length > 0 && (
            <div>
              <p className="text-xs text-[#e8e0d5]/60 mb-1">Recent activity</p>
              <ul className="space-y-1 max-h-40 overflow-y-auto text-xs text-[#e8e0d5]/80">
                {ledger.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span>
                      {e.entryType} · {e.source}
                      {e.note ? ` — ${e.note}` : ""}
                    </span>
                    <span className={e.amountCents > 0 ? "text-[#6dd472]" : "text-amber-300"}>
                      {e.amountCents > 0 ? "+" : ""}
                      {formatCentsAsCurrency(e.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-red-400 text-xs">{error}</p>}
      {success && <p className="text-[#6dd472] text-xs">{success}</p>}
    </section>
  );
}
