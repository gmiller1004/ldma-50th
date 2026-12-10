/**
 * One-off: copy Stripe/billing address onto Shopify shipping for a membership
 * Stripe order that was created before we set shipping_address on drafts.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/backfill-membership-stripe-shipping.ts 20166
 *   npx tsx --env-file=.env.local scripts/backfill-membership-stripe-shipping.ts 20166 --dry-run
 */

import Stripe from "stripe";
import {
  getShopifyAdminAccessToken,
  getShopifyShopDomain,
  SHOPIFY_ADMIN_REST_API_VERSION,
} from "../lib/shopify-admin-auth";

type ShopifyAddress = {
  first_name?: string | null;
  last_name?: string | null;
  name?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  province?: string | null;
  province_code?: string | null;
  zip?: string | null;
  country?: string | null;
  country_code?: string | null;
  phone?: string | null;
};

type ShopifyOrder = {
  id: number;
  name: string;
  email: string | null;
  note: string | null;
  tags: string;
  billing_address: ShopifyAddress | null;
  shipping_address: ShopifyAddress | null;
};

function hasStreet(addr: ShopifyAddress | null | undefined): boolean {
  return Boolean(addr?.address1?.trim() || addr?.city?.trim() || addr?.zip?.trim());
}

function compactAddress(addr: ShopifyAddress | null): Record<string, string> | null {
  if (!addr) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(addr)) {
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return Object.keys(out).length ? out : null;
}

function sessionIdFromNote(note: string | null): string | null {
  if (!note) return null;
  const m = note.match(/Stripe Checkout Session:\s*(cs_[A-Za-z0-9_]+)/);
  return m?.[1] ?? null;
}

async function fetchOrderByName(
  shop: string,
  token: string,
  orderName: string
): Promise<ShopifyOrder | null> {
  const name = orderName.startsWith("#") ? orderName : `#${orderName}`;
  const url = `https://${shop}/admin/api/${SHOPIFY_ADMIN_REST_API_VERSION}/orders.json?name=${encodeURIComponent(name)}&status=any`;
  const res = await fetch(url, {
    headers: { "X-Shopify-Access-Token": token },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Shopify orders lookup HTTP ${res.status}: ${text.slice(0, 400)}`);
  const parsed = JSON.parse(text) as { orders?: ShopifyOrder[] };
  const orders = parsed.orders ?? [];
  return (
    orders.find((o) => o.name === name || o.name === orderName || o.name.replace(/^#/, "") === orderName.replace(/^#/, "")) ??
    orders[0] ??
    null
  );
}

async function addressFromStripeSession(sessionId: string): Promise<{
  name: string | null;
  phone: string | null;
  email: string | null;
  address: ShopifyAddress | null;
}> {
  const secret = process.env.STRIPE_RESTRICTED_KEY || process.env.STRIPE_SECRET_KEY;
  if (!secret) throw new Error("Missing STRIPE_RESTRICTED_KEY / STRIPE_SECRET_KEY");
  const stripe = new Stripe(secret);
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const details = session.customer_details;
  const addr = details?.address;
  if (!addr || (!addr.line1 && !addr.city && !addr.postal_code && !addr.country)) {
    return {
      name: details?.name ?? null,
      phone: details?.phone ?? null,
      email: details?.email ?? session.customer_email ?? null,
      address: null,
    };
  }
  const fullName = (details?.name || "").trim();
  const parts = fullName ? fullName.split(/\s+/) : [];
  const address: ShopifyAddress = {
    first_name: parts[0] || null,
    last_name: parts.length > 1 ? parts.slice(1).join(" ") : null,
    name: fullName || null,
    address1: addr.line1,
    address2: addr.line2,
    city: addr.city,
    province_code: addr.state && /^[A-Za-z]{2}$/.test(addr.state) ? addr.state.toUpperCase() : null,
    province: addr.state && !/^[A-Za-z]{2}$/.test(addr.state) ? addr.state : null,
    zip: addr.postal_code,
    country_code: addr.country && /^[A-Za-z]{2}$/.test(addr.country) ? addr.country.toUpperCase() : null,
    country: addr.country && !/^[A-Za-z]{2}$/.test(addr.country) ? addr.country : null,
    phone: details?.phone ?? null,
  };
  return {
    name: details?.name ?? null,
    phone: details?.phone ?? null,
    email: details?.email ?? session.customer_email ?? null,
    address,
  };
}

async function updateShipping(
  shop: string,
  token: string,
  orderId: number,
  shipping: Record<string, string>,
  alsoBilling: boolean,
  billing: Record<string, string> | null
): Promise<void> {
  const order: Record<string, unknown> = {
    id: orderId,
    shipping_address: shipping,
  };
  if (alsoBilling && billing) order.billing_address = billing;
  const url = `https://${shop}/admin/api/${SHOPIFY_ADMIN_REST_API_VERSION}/orders/${orderId}.json`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": token,
    },
    body: JSON.stringify({ order }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Shopify order update HTTP ${res.status}: ${text.slice(0, 500)}`);
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--dry-run");
  const dryRun = process.argv.includes("--dry-run");
  const orderName = args[0];
  if (!orderName) {
    console.error("Usage: tsx scripts/backfill-membership-stripe-shipping.ts <orderNumber> [--dry-run]");
    process.exit(1);
  }

  const shop = getShopifyShopDomain();
  const token = await getShopifyAdminAccessToken();
  if (!shop || !token) {
    throw new Error("Shopify Admin auth missing (shop domain + token / client credentials)");
  }

  const order = await fetchOrderByName(shop, token, orderName);
  if (!order) {
    throw new Error(`Order ${orderName} not found`);
  }

  console.log(`Found ${order.name} (id ${order.id})`);
  console.log(`  email: ${order.email ?? "(none)"}`);
  console.log(`  tags: ${order.tags || "(none)"}`);
  console.log(`  billing street: ${hasStreet(order.billing_address) ? "yes" : "no"}`);
  console.log(`  shipping street: ${hasStreet(order.shipping_address) ? "yes" : "no"}`);
  if (order.billing_address) {
    console.log(`  billing raw: ${JSON.stringify(order.billing_address)}`);
  }
  if (order.shipping_address) {
    console.log(`  shipping raw: ${JSON.stringify(order.shipping_address)}`);
  }

  const billingMissingRegion =
    !order.billing_address?.country_code &&
    !order.billing_address?.country &&
    !order.billing_address?.province_code &&
    !order.billing_address?.province;

  if (hasStreet(order.shipping_address) && !billingMissingRegion) {
    console.log("Shipping already has a street address — nothing to do.");
    return;
  }

  if (hasStreet(order.shipping_address) && billingMissingRegion) {
    console.log("Shipping is set; repairing incomplete billing from Stripe…");
  }

  let source = "billing";
  let shipping = compactAddress(order.shipping_address) ?? compactAddress(order.billing_address);
  let alsoBilling = false;
  let billingPatch: Record<string, string> | null = null;

  // Prefer Stripe when billing is incomplete (country/state often null on these drafts).
  if (!shipping || !hasStreet(shipping as ShopifyAddress) || billingMissingRegion) {
    const sessionId = sessionIdFromNote(order.note);
    if (!sessionId) {
      if (!shipping || !hasStreet(shipping as ShopifyAddress)) {
        throw new Error("No usable billing address on order and no Stripe session id in note");
      }
      if (!shipping.country_code && !shipping.country) {
        shipping.country_code = "US";
        console.log("  billing had no country — defaulting shipping country_code to US");
      }
    } else {
      console.log(`  pulling address from Stripe session ${sessionId}`);
      const fromStripe = await addressFromStripeSession(sessionId);
      if (!fromStripe.address || !hasStreet(fromStripe.address)) {
        if (!shipping || !hasStreet(shipping as ShopifyAddress)) {
          throw new Error(`Stripe session ${sessionId} has no customer address either`);
        }
        if (!shipping.country_code && !shipping.country) {
          shipping.country_code = "US";
          console.log("  Stripe had no address; defaulting shipping country_code to US");
        }
      } else {
        shipping = compactAddress(fromStripe.address);
        source = "stripe";
        alsoBilling = true;
        billingPatch = shipping;
      }
    }
  }

  if (!shipping) throw new Error("Resolved empty shipping address");

  console.log(`  will set shipping from ${source}:`);
  console.log(
    `    ${[shipping.name || `${shipping.first_name || ""} ${shipping.last_name || ""}`.trim(), shipping.address1, shipping.city, shipping.province_code || shipping.province, shipping.zip, shipping.country_code || shipping.country].filter(Boolean).join(", ")}`
  );
  if (alsoBilling) console.log("  (also filling empty billing_address)");

  if (dryRun) {
    console.log("Dry run — not updating Shopify.");
    return;
  }

  await updateShipping(shop, token, order.id, shipping, alsoBilling, billingPatch);
  console.log(`Updated ${order.name} shipping_address.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
