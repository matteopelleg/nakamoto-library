import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { amazonAsin } from "@/data/amazon";
import { authorBySlug, authorSegments } from "@/data/authors";
import type { Book } from "@/data/books";
import { bookSlug } from "@/data/slugs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const Route = createFileRoute("/author/$slug")({
  head: ({ params }) => {
    const author = authorBySlug(params.slug);
    return {
      meta: [{ title: author ? `${author.name} — The Nakamoto Library` : "The Nakamoto Library" }],
    };
  },
  component: AuthorPage,
});

function prettyDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function AuthorPage() {
  const { slug } = Route.useParams();
  const author = authorBySlug(slug);

  useEffect(() => {
    document.title = author ? `${author.name} — The Nakamoto Library` : "The Nakamoto Library";
  }, [author]);

  if (!author) {
    return (
      <main className="mx-auto max-w-6xl px-5 py-16 text-[16px] text-muted sm:px-8">
        That author isn't in the library.
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-5 pb-8 pt-10 sm:px-8 sm:pt-14">
      <h1 className="font-display text-[clamp(40px,6vw,72px)] leading-none text-paper">{author.name}</h1>
      <p className="mt-4 text-[16px] text-muted">
        {author.books.length} {author.books.length === 1 ? "book" : "books"}
      </p>
      {author.x || author.wiki ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 text-[16px] text-muted">
          {author.x ? <ExternalLink href={author.x} label="X" /> : null}
          {author.x && author.wiki ? <span className="text-line">·</span> : null}
          {author.wiki ? <ExternalLink href={author.wiki} label="Wikipedia" /> : null}
        </p>
      ) : null}
      <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
        {author.books.map((book) => (
          <li key={book.id}>
            <BookCard book={book} />
          </li>
        ))}
      </ul>
    </main>
  );
}

function ExternalLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-baseline gap-1 underline decoration-line underline-offset-2 hover:text-paper"
    >
      {label}
      <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.5 8.5 8.5 3.5M4.5 3.5h4v4"
        />
      </svg>
    </a>
  );
}

function BookCard({ book }: { book: Book }) {
  const slug = bookSlug(book);
  const asin = amazonAsin[book.id];
  return (
    <article className="flex h-full flex-col">
      <Link to="/$slug" params={{ slug }} resetScroll={false} className="cover-frame w-full overflow-hidden bg-ink-2">
        {book.cover ? (
          <img src={book.cover} alt={`${book.title} cover`} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-end p-3 text-[14px] text-muted">{book.title}</span>
        )}
      </Link>
      <div className="min-w-0 pt-3">
        <Link to="/$slug" params={{ slug }} resetScroll={false} className="block">
          <h2 className="truncate text-[16px] text-paper">{book.title}</h2>
        </Link>
        <p className="truncate text-[16px] font-[300] text-muted">
          {authorSegments(book.author).map((part, i) =>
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
                className="underline decoration-line underline-offset-2 hover:text-paper"
              >
                {part.text}
              </a>
            ) : (
              <span key={i}>{part.text}</span>
            ),
          )}
        </p>
        <p className="mt-1 text-[14px] text-muted">{prettyDate(book.date)}</p>
      </div>
      {asin ? (
        <a
          href={`https://www.amazon.com/dp/${asin}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex h-11 items-center justify-center bg-orange text-[16px] font-medium text-stamp"
        >
          Buy
        </a>
      ) : book.download ? (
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
  );
}
