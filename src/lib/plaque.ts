import { createServerFn } from "@tanstack/react-start";

const LIGHTNING = "nakamotolibrary@cluborange.org";
const OPENING_SATS = 21_000;

type Leader = { name: string; sats: number } | null;

type LnurlPay = {
  callback?: string;
  minSendable?: number;
  maxSendable?: number;
  commentAllowed?: number;
};

function cleanName(value: unknown) {
  const name = String(value ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 1 || name.length > 40) return null;
  return name;
}

function cleanSats(value: unknown) {
  const sats = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, ""));
  if (!Number.isInteger(sats) || sats < 1) return null;
  return sats;
}

async function payRequest() {
  const [user, domain] = LIGHTNING.split("@");
  const res = await fetch(`https://${domain}/.well-known/lnurlp/${user}`, {
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error("Lightning address is unavailable.");
  const data = (await res.json()) as LnurlPay;
  if (!data.callback) throw new Error("Lightning address is unavailable.");
  return data;
}

async function leaderOf(sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>) {
  const rows = await sql<{ name: string; sats: number }>`
    select name, sats from plaque_bids
    where settled = true
    order by sats desc, settled_at asc
    limit 1
  `;
  return rows[0] ? { name: rows[0].name, sats: Number(rows[0].sats) } : null;
}

export const readPlaque = createServerFn({ method: "GET" }).handler(async () => {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const leader = await leaderOf(sql);
  return {
    opening: OPENING_SATS,
    minimum: leader ? leader.sats + 1 : OPENING_SATS,
    leader,
  };
});

export const placePlaqueBid = createServerFn({ method: "POST" })
  .validator((input: { name?: string; sats?: number }) => {
    const name = cleanName(input?.name);
    const sats = cleanSats(input?.sats);
    if (!name) throw new Error("Enter a name, up to 40 characters.");
    if (!sats) throw new Error("Enter a whole number of sats.");
    return { name, sats };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const leader = await leaderOf(sql);
    const minimum = leader ? leader.sats + 1 : OPENING_SATS;
    if (data.sats < minimum) {
      throw new Error(`Bid at least ${minimum.toLocaleString("en-US")} sats.`);
    }

    const pay = await payRequest();
    const maxSats = Math.floor((pay.maxSendable ?? 0) / 1000);
    const minSats = Math.ceil((pay.minSendable ?? 1000) / 1000);
    if (data.sats < minSats || (maxSats > 0 && data.sats > maxSats)) {
      throw new Error(`Bids must be between ${minSats.toLocaleString("en-US")} and ${maxSats.toLocaleString("en-US")} sats.`);
    }

    const url = new URL(pay.callback!);
    url.searchParams.set("amount", String(data.sats * 1000));
    const comment = `Plaque: ${data.name}`.slice(0, pay.commentAllowed ?? 0);
    if (comment) url.searchParams.set("comment", comment);
    const invoiceRes = await fetch(url, { headers: { accept: "application/json" } });
    if (!invoiceRes.ok) throw new Error("Could not create the invoice.");
    const invoice = (await invoiceRes.json()) as { pr?: string; verify?: string };
    if (!invoice.pr || !invoice.verify) throw new Error("Could not create the invoice.");
    const verify = new URL(invoice.verify);
    if (verify.protocol !== "https:" || !verify.hostname.endsWith("cluborange.org")) {
      throw new Error("Could not create the invoice.");
    }

    const id = crypto.randomUUID();
    await sql`
      insert into plaque_bids (id, name, sats, verify_url, invoice)
      values (${id}, ${data.name}, ${data.sats}, ${invoice.verify}, ${invoice.pr})
    `;
    return { id, invoice: invoice.pr, name: data.name, sats: data.sats };
  });

export const checkPlaqueBid = createServerFn({ method: "POST" })
  .validator((input: { id?: string }) => {
    const id = String(input?.id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Unknown bid.");
    return { id };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ name: string; sats: number; verify_url: string; settled: boolean }>`
      select name, sats, verify_url, settled from plaque_bids where id = ${data.id}
    `;
    const bid = rows[0];
    if (!bid) throw new Error("Unknown bid.");

    let settled = bid.settled;
    if (!settled) {
      const verify = new URL(bid.verify_url);
      if (verify.protocol !== "https:" || !verify.hostname.endsWith("cluborange.org")) {
        throw new Error("Could not check the payment.");
      }
      const res = await fetch(verify, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error("Could not check the payment.");
      const status = (await res.json()) as { settled?: boolean };
      if (status.settled) {
        await sql`
          update plaque_bids set settled = true, settled_at = now()
          where id = ${data.id} and settled = false
        `;
        settled = true;
      }
    }

    const leader = await leaderOf(sql);
    const holding =
      settled && leader?.name === bid.name && leader.sats === Number(bid.sats);
    return {
      settled,
      holding,
      leader,
      minimum: leader ? leader.sats + 1 : OPENING_SATS,
    };
  });

export type PlaqueLeader = Leader;
