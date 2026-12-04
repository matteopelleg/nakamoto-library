import { createServerFn } from "@tanstack/react-start";
import { authorFacts } from "@/data/author-facts";
import { books } from "@/data/books";

const cache = new Map<string, string[]>();

function catalogPrompt() {
  const female: string[] = [];
  const europe: string[] = [];
  for (const [name, fact] of Object.entries(authorFacts)) {
    if (fact.female) female.push(name);
    if (fact.europe) europe.push(name);
  }
  const rows = books.map((book) => {
    const note = (book.blurb || book.subtitle || "").replace(/\s+/g, " ").slice(0, 160);
    return `${book.id}\t${book.date}\t${book.btcPrice}\t${book.title}\t${book.author}\t${note}`;
  });
  return [
    `FEMALE AUTHORS: ${female.join("; ")}`,
    `EUROPEAN AUTHORS: ${europe.join("; ")}`,
    "BOOKS. Columns are id, publication date, bitcoin price in USD that day, title, author, note:",
    rows.join("\n"),
  ].join("\n");
}

let catalog: string | null = null;

export const askGrokLibrary = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => {
    const query = String(input?.query ?? "").trim().slice(0, 240);
    if (!query) throw new Error("empty");
    return { query };
  })
  .handler(async ({ data }) => {
    const key = data.query.toLowerCase();
    if (
      /\b(black|white|asian|hispanic|latinx|latina|latino|indigenous|caucasian|biracial|multiracial|racial)\b/.test(key) &&
      /\b(authors?|writers?|people|person|men|women|novelists?)\b/.test(key)
    ) {
      return { ok: true as const, ids: [] as string[] };
    }
    if (/\b(authors?|writers?|people|novelists?)\s+of\s+colou?r\b/.test(key)) {
      return { ok: true as const, ids: [] as string[] };
    }
    const cached = cache.get(key);
    if (cached) return { ok: true as const, ids: cached };

    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false as const, error: "unavailable" as const };

    catalog ??= catalogPrompt();
    const known = new Set(books.map((book) => book.id));
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.20-0309-non-reasoning",
        temperature: 0,
        max_tokens: 1200,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You search the Nakamoto Library. Reply with JSON only: {\"ids\":[\"...\"]}. " +
              "Use only ids from the catalog, most relevant first. Return none if nothing matches. " +
              "btc_usd is the price of bitcoin on the publication date. " +
              "The FEMALE AUTHORS and EUROPEAN AUTHORS lists are authoritative. " +
              "A book matches female or male if at least one of its authors does. " +
              "Male means a publicly known man who is not on the female list. " +
              "Do not guess the gender or country of someone you are unsure about. " +
              "Pen names and collectives are not male or female unless the list says so.",
          },
          { role: "user", content: `${catalog}\n\nQUESTION: ${data.query}` },
        ],
      }),
    });
    if (!res.ok) return { ok: false as const, error: "unavailable" as const };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content ?? "";
    let ids: string[] = [];
    try {
      const parsed = JSON.parse(text) as { ids?: unknown };
      if (Array.isArray(parsed.ids)) {
        ids = parsed.ids.filter((id): id is string => typeof id === "string" && known.has(id));
      }
    } catch {
      ids = [];
    }
    cache.set(key, ids);
    return { ok: true as const, ids };
  });
