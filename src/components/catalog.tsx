import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { books, type Book } from "@/data/books";
import { amazonAsin } from "@/data/amazon";
import { allAuthors, authorSegments, splitAuthorNames } from "@/data/authors";
import { authorFacts } from "@/data/author-facts";
import { bookBySlug, bookSlug } from "@/data/slugs";
import { readVisits, recordVisit } from "@/lib/visits";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type SortKey = "date" | "title" | "price";

function money(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function amazonUrl(book: Book) {
  if (book.buy) return book.buy;
  const asin = amazonAsin[book.id];
  return asin ? `https://www.amazon.com/dp/${asin}` : null;
}

function prettyDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const ASK_STOP = new Set([
  "a", "an", "the", "of", "to", "and", "or", "in", "on", "for", "is", "it", "its",
  "what", "who", "how", "why", "when", "which", "where", "book", "books", "about",
  "tell", "me", "do", "does", "did", "are", "was", "were", "with", "from", "that",
  "this", "these", "those", "you", "we", "can", "could", "would", "should", "library",
  "bitcoin", "any", "there", "have", "has", "been", "into", "than", "then", "them",
  "written", "wrote", "published", "publication", "during", "price", "prices", "cost",
  "worth", "dollars", "dollar", "usd", "cheap", "cheaper", "expensive", "around", "near",
  "female", "women", "woman", "male", "men", "european", "europe", "author", "authors",
]);

const AMOUNT = String.raw`\$?\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$?\d+(?:\.\d+)?\s?[km]?`;

function readAmount(raw: string) {
  const t = raw.toLowerCase().replace(/[\s$,]/g, "");
  const m = t.match(/^(\d+(?:\.\d+)?)([km])?$/);
  if (!m) return null;
  let n = Number(m[1]);
  if (m[2] === "k") n *= 1000;
  if (m[2] === "m") n *= 1_000_000;
  return Number.isFinite(n) ? n : null;
}

function askLibrary(q: string) {
  let rest = q.toLowerCase();
  let priceMin: number | null = null;
  let priceMax: number | null = null;
  let priceMinInclusive = true;
  let priceMaxInclusive = true;
  let yearMin: number | null = null;
  let yearMax: number | null = null;

  const yearBetween = rest.match(/\bbetween\s+((?:19|20)\d{2})\s+and\s+((?:19|20)\d{2})\b/);
  if (yearBetween) {
    yearMin = Math.min(Number(yearBetween[1]), Number(yearBetween[2]));
    yearMax = Math.max(Number(yearBetween[1]), Number(yearBetween[2]));
    rest = rest.replace(yearBetween[0], " ");
  }
  const yearBefore = rest.match(/\b(?:before|prior to|earlier than|until)\s+((?:19|20)\d{2})\b/);
  if (yearBefore) {
    yearMax = Number(yearBefore[1]) - 1;
    rest = rest.replace(yearBefore[0], " ");
  }
  const yearAfter = rest.match(/\b(?:after|since|from)\s+((?:19|20)\d{2})\b/);
  if (yearAfter) {
    yearMin = Number(yearAfter[1]) + (/\bafter\b/.test(yearAfter[0]) ? 1 : 0);
    rest = rest.replace(yearAfter[0], " ");
  }
  const yearIn = rest.match(/\b(?:in|during)\s+((?:19|20)\d{2})\b/);
  if (yearIn) {
    yearMin = Number(yearIn[1]);
    yearMax = Number(yearIn[1]);
    rest = rest.replace(yearIn[0], " ");
  }

  const priceBetween = rest.match(new RegExp(String.raw`\bbetween\s+(${AMOUNT})\s+and\s+(${AMOUNT})\b`));
  if (priceBetween) {
    const a = readAmount(priceBetween[1]);
    const b = readAmount(priceBetween[2]);
    if (a != null && b != null) {
      priceMin = Math.min(a, b);
      priceMax = Math.max(a, b);
      priceMinInclusive = true;
      priceMaxInclusive = true;
      rest = rest.replace(priceBetween[0], " ");
    }
  }
  const priceMaxMatch = rest.match(
    new RegExp(String.raw`\b(?:below|under|less than|cheaper than|beneath|at most|no more than)\s+(${AMOUNT})(?:\s+dollars?)?\b`),
  );
  if (priceMaxMatch) {
    const n = readAmount(priceMaxMatch[1]);
    if (n != null) {
      priceMax = n;
      priceMaxInclusive = /\bat most|no more than/.test(priceMaxMatch[0]);
    }
    rest = rest.replace(priceMaxMatch[0], " ");
  }
  const priceMinMatch = rest.match(
    new RegExp(String.raw`\b(?:above|over|more than|greater than|higher than|at least)\s+(${AMOUNT})(?:\s+dollars?)?\b`),
  );
  if (priceMinMatch) {
    const n = readAmount(priceMinMatch[1]);
    if (n != null) {
      priceMin = n;
      priceMinInclusive = /\bat least/.test(priceMinMatch[0]);
    }
    rest = rest.replace(priceMinMatch[0], " ");
  }
  const priceExact = rest.match(
    new RegExp(String.raw`\b(?:exactly|precisely|equal to)\s+(${AMOUNT})(?:\s+dollars?)?\b`),
  );
  if (priceExact) {
    const n = readAmount(priceExact[1]);
    if (n != null) {
      priceMin = n;
      priceMax = n;
      priceMinInclusive = true;
      priceMaxInclusive = true;
    }
    rest = rest.replace(priceExact[0], " ");
  }

  const words = rest
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !ASK_STOP.has(w) && !/^\d+$/.test(w));
  const wantsFemale = /\b(female|women|woman)\b/.test(q.toLowerCase());
  const wantsMale = /\b(male|men)\b/.test(q.toLowerCase()) && !wantsFemale;
  const wantsEurope = /\beurope(?:an)?\b/.test(q.toLowerCase());
  const constrained =
    priceMin != null || priceMax != null || yearMin != null || yearMax != null || wantsFemale || wantsMale || wantsEurope;
  if (!constrained && !words.length) return { list: [] as Book[], ranked: false, constrained };

  const rows = books
    .map((book) => {
      if (priceMin != null && (priceMinInclusive ? book.btcPrice < priceMin : book.btcPrice <= priceMin)) return null;
      if (priceMax != null && (priceMaxInclusive ? book.btcPrice > priceMax : book.btcPrice >= priceMax)) return null;
      if (yearMin != null && book.year < yearMin) return null;
      if (yearMax != null && book.year > yearMax) return null;
      if (wantsFemale || wantsMale || wantsEurope) {
        const names = splitAuthorNames(book.author);
        if (wantsFemale && !names.some((name) => authorFacts[name]?.female)) return null;
        if (wantsMale && !names.some((name) => authorFacts[name]?.male)) return null;
        if (wantsEurope && !names.some((name) => authorFacts[name]?.europe)) return null;
      }
      if (!words.length) return { book, score: 0 };
      const title = book.title.toLowerCase();
      const author = book.author.toLowerCase();
      const subtitle = book.subtitle.toLowerCase();
      const blurb = book.blurb.toLowerCase();
      let score = 0;
      for (const w of words) {
        if (title.includes(w)) score += 5;
        if (author.includes(w)) score += 4;
        if (subtitle.includes(w)) score += 3;
        if (blurb.includes(w)) score += 2;
      }
      return score > 0 ? { book, score } : null;
    })
    .filter((row): row is { book: Book; score: number } => row != null);

  if (words.length) {
    rows.sort((a, b) => b.score - a.score || a.book.date.localeCompare(b.book.date));
    return { list: rows.map((row) => row.book), ranked: true, constrained };
  }
  return { list: rows.map((row) => row.book), ranked: false, constrained };
}

const authorCount = new Set(books.flatMap((book) => splitAuthorNames(book.author))).size;

function isPriceQuery(q: string) {
  if (/\$\s?\d|\b\d[\d,]*(?:\.\d+)?\s?[km]\b|\b(?:price|prices|cheaper)\b/i.test(q)) return true;
  const amounts = q.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  const hasPrice = amounts.some((raw) => {
    const n = Number(raw.replace(/,/g, ""));
    return n < 2008 || n > 2035;
  });
  return hasPrice && /\b(?:below|under|above|over|between|less|more)\b/i.test(q);
}

const COUNTRIES: Record<string, string> = {
  italian: "italy",
  italy: "italy",
  dutch: "netherlands",
  netherlands: "netherlands",
  german: "germany",
  germany: "germany",
  spanish: "spain",
  spain: "spain",
  british: "uk",
  britain: "uk",
  "great britain": "uk",
  "united kingdom": "uk",
  uk: "uk",
  english: "uk",
  croatian: "croatia",
  croatia: "croatia",
  swedish: "sweden",
  sweden: "sweden",
  american: "us",
  america: "us",
  usa: "us",
  "united states": "us",
  canadian: "canada",
  canada: "canada",
  australian: "australia",
  australia: "australia",
  austrian: "austria",
  austria: "austria",
  czech: "czechia",
  czechia: "czechia",
  swiss: "switzerland",
  switzerland: "switzerland",
  finnish: "finland",
  finland: "finland",
  lebanese: "lebanon",
  lebanon: "lebanon",
  filipino: "philippines",
  philippine: "philippines",
  philippines: "philippines",
  nigerian: "nigeria",
  nigeria: "nigeria",
  mexican: "mexico",
  mexico: "mexico",
  azerbaijani: "azerbaijan",
  azerbaijan: "azerbaijan",
  venezuelan: "venezuela",
  venezuela: "venezuela",
  argentine: "argentina",
  argentinian: "argentina",
  argentina: "argentina",
  indian: "india",
  india: "india",
  israeli: "israel",
  israel: "israel",
  "south african": "south-africa",
  "south africa": "south-africa",
  japanese: "japan",
  japan: "japan",
};

function countryQuery(q: string) {
  const text = q.toLowerCase();
  const phrases = Object.keys(COUNTRIES)
    .filter((key) => key.includes(" "))
    .sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    if (text.includes(phrase)) return COUNTRIES[phrase];
  }
  const words = text.split(/[^a-z]+/);
  for (const word of words) {
    if (COUNTRIES[word]) return COUNTRIES[word];
  }
  return null;
}

function mostBooksQuery(q: string) {
  const text = q.toLowerCase();
  if (isPriceQuery(q) || /\b(expensive|cheap|cheapest|popular|recent|oldest|newest)\b/.test(text)) return false;
  return (
    /\b(most|prolific)\b/.test(text) &&
    /\b(books?|titles?|written|wrote)\b/.test(text) &&
    /\b(author|authors|wrote|written|who|which)\b/.test(text)
  );
}

function booksByMostAuthors() {
  const counts = new Map<string, number>();
  for (const book of books) {
    for (const name of splitAuthorNames(book.author)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const ranked = allAuthors()
    .map((author) => ({ ...author, count: counts.get(author.name) ?? 0 }))
    .filter((author) => author.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const max = ranked[0]?.count ?? 0;
  return ranked.filter((author) => author.count === max);
}

function raceQuery(q: string) {
  const text = q.toLowerCase();
  if (/\b(authors?|writers?|people|novelists?)\s+of\s+colou?r\b/.test(text)) return true;
  if (/\b(people of colou?r|african[- ]american|bipoc)\b/.test(text) && /\b(authors?|writers?|books?|people|novelists?)\b/.test(text)) {
    return true;
  }
  return (
    /\b(black|white|asian|hispanic|latinx|latina|latino|indigenous|caucasian|biracial|multiracial|racial)\b/.test(text) &&
    /\b(authors?|writers?|people|person|men|women|novelists?)\b/.test(text)
  );
}

function Jacket({ book, large }: { book: Book; large?: boolean }) {
  if (book.cover) {
    return (
      <img
        src={book.cover}
        alt={`${book.title} cover`}
        className={large ? "absolute inset-0 h-full w-full object-cover" : "h-full w-full object-cover"}
      />
    );
  }
  return (
    <div className="flex h-full w-full flex-col justify-between bg-ink p-3 text-paper">
      <p className={`font-display leading-tight ${large ? "text-[32px]" : "text-[20px]"}`}>{book.title}</p>
      <p className="text-[14px] text-muted">{book.author}</p>
    </div>
  );
}

function ArrowUpRight({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={className}>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.5 8.5 8.5 3.5M4.5 3.5h4v4"
      />
    </svg>
  );
}

function AuthorLine({ author, className, by }: { author: string; className?: string; by?: boolean }) {
  return (
    <p className={`font-[300] ${className ?? ""}`}>
      {by ? "by " : null}
      {authorSegments(author).map((part, i) =>
        part.page ? (
          <Link
            key={i}
            to="/author/$slug"
            params={{ slug: part.page }}
            className="underline decoration-line underline-offset-2 hover:text-paper"
          >
            {part.text}
          </Link>
        ) : part.href ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noreferrer"
            className={by ? "inline-flex items-baseline gap-1 hover:text-paper" : "underline decoration-line underline-offset-2 hover:text-paper"}
          >
            {by ? (
              <>
                <span className="underline decoration-line underline-offset-2">{part.text}</span>
                <ArrowUpRight className="size-3" />
              </>
            ) : (
              part.text
            )}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  );
}

function VisitLine() {
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    const host = window.location.hostname;
    const live = host === "nakamotolibrary.org" || host === "www.nakamotolibrary.org" || host === "btcbooks.org" || host === "www.btcbooks.org";
    let ignore = false;
    const load = async (attempt: number): Promise<void> => {
      try {
        if (live && !sessionStorage.getItem("btcbooks-counted")) {
          const row = await recordVisit();
          sessionStorage.setItem("btcbooks-counted", "1");
          if (!ignore) setTotal(row.total);
          return;
        }
        const row = await readVisits();
        if (!ignore) setTotal(row.total);
      } catch {
        // A failed call used to hide the counter for the rest of the visit.
        if (!ignore && attempt < 3) setTimeout(() => void load(attempt + 1), 1500 * (attempt + 1));
      }
    };
    void load(0);
    return () => {
      ignore = true;
    };
  }, []);

  if (total == null) return null;
  const label = total === 1 ? "visit" : "visits";
  return (
    <span className="whitespace-nowrap">
      {total.toLocaleString("en-US")} {label}
    </span>
  );
}

export function Catalog() {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("date");
  const [readIds, setReadIds] = useState<Set<string> | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const navigate = useNavigate();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const slug = pathname === "/" ? "" : decodeURIComponent(pathname.replace(/^\//, ""));
  const open = slug && !slug.includes("/") ? bookBySlug(slug) : null;
  const missing = Boolean(slug && !slug.includes("/") && !open);

  function close() {
    if (router.history.canGoBack()) {
      router.history.back();
      return;
    }
    navigate({ to: "/", resetScroll: false });
  }

  useEffect(() => {
    if (pathname === "/manifesto" || pathname === "/send" || pathname === "/donate" || pathname === "/rules" || pathname === "/authors" || pathname === "/auction" || pathname.startsWith("/author/")) return;
    document.title = open ? `${open.title} — The Nakamoto Library` : "The Nakamoto Library";
  }, [open, pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("nakamoto-read");
      const parsed = raw ? JSON.parse(raw) : [];
      setReadIds(new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []));
    } catch {
      setReadIds(new Set());
    }
  }, []);

  useEffect(() => {
    if (!readIds) return;
    localStorage.setItem("nakamoto-read", JSON.stringify([...readIds]));
    if (readIds.size === 0) setReadOnly(false);
  }, [readIds]);

  function toggleRead(id: string) {
    setReadIds((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const priceQuestion = isPriceQuery(query);
  const country = countryQuery(query);
  const race = raceQuery(query);
  const authorRanks = mostBooksQuery(query.trim()) ? booksByMostAuthors() : null;

  const shown = useMemo(() => {
    const sortBooks = (list: Book[]) =>
      [...list].sort((a, b) => {
        if (sort === "title") return a.title.localeCompare(b.title);
        if (sort === "price") return a.btcPrice - b.btcPrice || a.date.localeCompare(b.date);
        return a.date.localeCompare(b.date);
      });
    const q = query.trim();
    if (!q) return sortBooks(books);
    if (race) return [];
    if (mostBooksQuery(q)) return [];
    if (country) {
      return sortBooks(
        books.filter((book) => splitAuthorNames(book.author).some((name) => authorFacts[name]?.country === country)),
      );
    }
    // Search by publication year: "2026", or mixed like "mining 2023" (all terms must match).
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.some((t) => /^\d{4}$/.test(t))) {
      return sortBooks(
        books.filter((book) => {
          const text = `${book.title} ${book.subtitle ?? ""} ${book.author}`.toLowerCase();
          return terms.every((t) => (/^\d{4}$/.test(t) ? String(book.year) === t : text.includes(t)));
        }),
      );
    }
    if (priceQuestion) {
      const asked = askLibrary(q);
      if (asked.constrained) return asked.ranked ? asked.list : sortBooks(asked.list);
    }
    const asked = askLibrary(q);
    if (asked.constrained) return asked.ranked ? asked.list : sortBooks(asked.list);
    const needle = q.toLowerCase();
    const fold = (value: string) => value.toLowerCase().replace(/!/g, "i").replace(/[^a-z0-9]/g, "");
    const folded = fold(needle);
    const squash = (value: string) =>
      value
        .toLowerCase()
        .replace(/!/g, "i")
        .split(/[^a-z0-9]+/)
        .filter((part) => part.length > 1)
        .join("");
    const phrase = books.filter((book) => {
      const title = book.title.toLowerCase();
      const author = book.author.toLowerCase();
      if (title.includes(needle) || author.includes(needle)) return true;
      if (folded.length < 3) return false;
      return (
        fold(title).includes(folded) ||
        fold(author).includes(folded) ||
        squash(title).includes(folded) ||
        squash(author).includes(folded)
      );
    });
    if (phrase.length) return sortBooks(phrase);
    return [];
  }, [query, sort, priceQuestion, country, race]);
  const visible = readOnly ? shown.filter((book) => readIds?.has(book.id)) : shown;
  const showPrice = sort === "price" || isPriceQuery(query);

  const openBuy = open ? amazonUrl(open) : null;

  const groups =
    sort === "date" && !query.trim()
      ? Array.from(
          visible.reduce((map, book) => {
            const rows = map.get(book.year) ?? [];
            rows.push(book);
            map.set(book.year, rows);
            return map;
          }, new Map<number, Book[]>()),
        )
      : [[0, visible] as [number, Book[]]];

  if (pathname === "/manifesto" || pathname === "/send" || pathname === "/donate" || pathname === "/rules" || pathname === "/authors" || pathname === "/auction" || pathname.startsWith("/author/")) return null;

  return (
    <div>
      <header className="hero relative h-[42vh] w-full overflow-hidden sm:h-[50vh] lg:h-[64vh]">
        <img
          src="/og.jpg"
          alt="Nakamoto Library"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="hero-frame">
          <p className="hero-count">
            <i />
            {books.length} BOOKS. {authorCount} AUTHORS.
            <i />
          </p>
        </div>
        <h1 className="sr-only">Nakamoto Library</h1>
      </header>

      <div className="mx-auto max-w-6xl px-5 sm:px-8">

      <div className="sticky top-0 z-20 -mx-5 mt-8 bg-black/95 px-5 py-3 backdrop-blur-sm sm:-mx-8 sm:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search books</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className={`h-11 w-full border-b border-line bg-transparent text-paper outline-none placeholder:text-muted focus:border-paper ${query ? "pr-8" : ""}`}
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute top-0 right-0 grid h-11 w-8 place-items-center text-muted hover:text-paper"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
          <div className="flex gap-1">
            {(
              [
                ["date", "Date"],
                ["title", "A–Z"],
                ["price", "BTC"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSort(key)}
                className={`h-11 px-3 text-[16px] first:pl-0 sm:first:pl-3 ${sort === key ? "text-paper" : "text-muted"}`}
              >
                {label}
              </button>
            ))}
            {readIds && readIds.size > 0 ? (
              <button
                type="button"
                onClick={() => setReadOnly((on) => !on)}
                className={`h-11 px-3 text-[16px] ${readOnly ? "text-paper" : "text-muted"}`}
              >
                Read ({readIds.size})
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {missing ? <p className="pt-6 text-[16px] text-muted">That book isn't in the library.</p> : null}

      {race ? (
        <p className="py-16 text-[16px] text-muted">The library doesn't sort authors by race.</p>
      ) : authorRanks ? (
        <ul className="mt-10 list-none p-0">
          {authorRanks.map((author) => (
            <li key={author.name} className="text-[16px] leading-[1.65] text-[#e8e8e8]">
              <RankedAuthor author={author} />
              <span className="text-muted"> {author.count}</span>
            </li>
          ))}
        </ul>
      ) : visible.length === 0 ? (
        <p className="py-16 text-[16px] text-muted">{readOnly ? "No books marked as read." : "No books match."}</p>
      ) : (
        groups.map(([year, list]) => (
          <section key={year || "flat"} className="mt-10">
            {year ? (
              <h2 className="mb-6 flex items-baseline gap-3 font-display text-[62px] leading-none text-paper sm:text-[98px]">
                {year}
                <span className="text-[32px] text-muted sm:text-[50px]">({list.length})</span>
              </h2>
            ) : query.trim() ? (
              <p className="mb-6 text-[16px] text-muted">
                {list.length.toLocaleString("en-US")} {list.length === 1 ? "book" : "books"}
              </p>
            ) : null}
            <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((book) => {
                const buy = amazonUrl(book);
                const slug = bookSlug(book);
                return (
                  <li key={book.id}>
                    <article className="flex h-full flex-col">
                      <Link
                        to="/$slug"
                        params={{ slug }}
                        resetScroll={false}
                        className="cover-frame w-full overflow-hidden bg-ink-2 text-left"
                      >
                        <Jacket book={book} />
                      </Link>
                      <div className="min-w-0 pt-3">
                        <Link to="/$slug" params={{ slug }} resetScroll={false} className="block w-full text-left">
                          <h3 className="truncate text-[16px] text-paper">{book.title}</h3>
                        </Link>
                        <AuthorLine author={book.author} className="truncate text-[16px] text-muted" />
                        <Link to="/$slug" params={{ slug }} resetScroll={false} className="mt-1 block w-full text-left text-[14px] text-muted">
                          {prettyDate(book.date)}
                          {showPrice ? ` · ${money(book.btcPrice)}` : ""}
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleRead(book.id)}
                          className={`mt-1 text-left text-[14px] ${readIds?.has(book.id) ? "text-orange" : "text-muted"}`}
                        >
                          {readIds?.has(book.id) ? "Read" : "Mark as read"}
                        </button>
                      </div>
                      {buy ? (
                        <a
                          href={buy}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex h-11 items-center justify-center bg-orange text-[16px] font-medium text-stamp"
                        >
                          Buy
                        </a>
                      ) : null}
                      {book.download ? (
                        <a
                          href={book.download}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex h-11 items-center justify-center bg-orange text-[16px] font-medium text-stamp"
                        >
                          Download
                        </a>
                      ) : null}
                    </article>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {open ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-ink/80 p-0 sm:items-center sm:p-6"
          onClick={close}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="book-title"
            className="grid h-[92vh] w-full max-w-6xl grid-rows-[minmax(0,1.4fr)_auto] overflow-hidden bg-ink-2 sm:grid-cols-2 sm:grid-rows-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-full min-h-0 overflow-hidden bg-ink">
              <Jacket book={open} large />
            </div>
            <div className="relative min-h-0 overflow-auto px-7 py-8 sm:px-9">
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="absolute top-3 right-3 grid size-11 place-items-center text-paper"
              >
                <X className="size-5" />
              </button>
              <p className="text-[12px] tracking-[0.16em] text-muted uppercase">{prettyDate(open.date)}</p>
              <button
                type="button"
                onClick={() => toggleRead(open.id)}
                className={`mt-3 text-left text-[16px] ${readIds?.has(open.id) ? "text-orange" : "text-muted"}`}
              >
                {readIds?.has(open.id) ? "Read" : "Mark as read"}
              </button>
              <h2 id="book-title" className="mt-4 pr-10 text-[32px] leading-[1.12] font-[640] tracking-tight text-paper sm:text-[36px]">
                {open.title}
              </h2>
              {open.subtitle ? <p className="mt-3 text-[17px] leading-snug font-[380] text-muted">{open.subtitle}</p> : null}
              <AuthorLine author={open.author} by className="mt-4 text-[16px] text-muted" />
              <div className="mt-6 border-t border-line" />
              {open.blurb ? <p className="mt-6 text-[17px] leading-[1.55] font-[380] text-paper">{open.blurb}</p> : null}
              <p className="mt-5 text-[15px] font-[380] text-muted">BTC on publication date: {money(open.btcPrice)}</p>
              {openBuy ? (
                <a
                  className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-orange px-5 text-[16px] font-[640] text-stamp"
                  href={openBuy}
                  target="_blank"
                  rel="noreferrer"
                >
                  {open.buy ? "Buy" : "Buy on Amazon"}
                  <ArrowUpRight className="size-3.5" />
                </a>
              ) : null}
              {open.download ? (
                <a
                  className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-orange px-5 text-[16px] font-[640] text-stamp"
                  href={open.download}
                  target="_blank"
                  rel="noreferrer"
                >
                  Download
                  <ArrowUpRight className="size-3.5" />
                </a>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      </div>
    </div>
  );
}

function RankedAuthor({ author }: { author: ReturnType<typeof booksByMostAuthors>[number] }) {
  const className = "underline decoration-line underline-offset-2 hover:text-paper";
  if (author.page) {
    return (
      <Link to="/author/$slug" params={{ slug: author.page }} className={className}>
        {author.name}
      </Link>
    );
  }
  const href = author.x ?? author.wiki ?? author.site;
  if (!href) return <span>{author.name}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {author.name}
    </a>
  );
}

function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const address = email.trim();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid || status === "sending") return;
    setStatus("sending");
    try {
      const body = new URLSearchParams();
      body.set("email", address);
      body.set("message", address);
      body.set("_subject", `Nakamoto Library signup: ${address}`);
      const res = await fetch("https://shipmyform.com/f/frm_KxNDTS67MxfM8WzYya4q", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (data.ok) {
        setEmail("");
        setStatus("done");
        return;
      }
      setStatus("error");
    } catch {
      setStatus("error");
    }
  }

  if (status === "done") {
    return <p className="text-[16px] text-paper">You're on the list.</p>;
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="flex max-w-md items-center gap-3">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Email</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (status === "error") setStatus("idle");
            }}
            placeholder="Email"
            disabled={status === "sending"}
            className="h-11 w-full border-b border-line bg-transparent text-[16px] text-paper outline-none placeholder:text-muted"
          />
        </label>
        <button
          type="submit"
          disabled={!valid || status === "sending"}
          className="h-11 shrink-0 text-[16px] text-paper disabled:text-muted"
        >
          {status === "sending" ? "Sending" : "Join"}
        </button>
      </form>
      {status === "error" ? <p className="mt-2 text-[14px] text-muted">Try again.</p> : null}
    </div>
  );
}

export function SiteFooter() {
  const [atFooter, setAtFooter] = useState(false);
  const footerRef = useRef<HTMLElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setAtFooter(entry.isIntersecting), { threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
      <button
        type="button"
        aria-label={atFooter ? "Back to top" : "Footer"}
        onClick={() => {
          if (atFooter) {
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
          }
          footerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        className="fixed bottom-6 right-5 z-30 flex size-11 items-center justify-center rounded-full border border-line bg-ink/90 text-muted backdrop-blur-sm hover:text-paper"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            d={atFooter ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"}
          />
        </svg>
      </button>
      <footer
        id="library-footer"
        ref={footerRef}
        className="mt-16 scroll-mt-24 flex min-w-0 flex-col gap-6 border-t border-line pt-8 text-[14px] text-muted"
      >
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <p className="flex min-w-0 flex-wrap items-center">
          {(
            [
              ["/", "Library"],
              ["/manifesto", "Manifesto"],
              ["/rules", "Rules"],
              ["/send", "Send a book"],
              ["/donate", "Donate"],
              ["/auction", "Auction"],
              ["/authors", "Authors"],
            ] as const
          ).map(([to, label], i) => (
            <span key={to} className="whitespace-nowrap">
              <Link to={to} className="page-link">
                {label}
              </Link>
              {i < 6 ? <span className="mx-2 text-line">·</span> : null}
            </span>
          ))}
        </p>
        <div className="flex items-center gap-3">
          <VisitLine />
          <a
            href="https://x.com/nakamotolibrary"
            target="_blank"
            rel="noreferrer"
            aria-label="The Nakamoto Library on X"
            className="text-paper hover:text-orange"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
              <path
                fill="currentColor"
                d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z"
              />
            </svg>
          </a>
        </div>
        </div>
        <NewsletterForm />
      </footer>
    </div>
  );
}
