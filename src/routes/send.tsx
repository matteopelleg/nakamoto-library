import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Page } from "@/components/page";
import { books } from "@/data/books";
import { bookSlug } from "@/data/slugs";

export const Route = createFileRoute("/send")({
  validateSearch: (search: Record<string, unknown>) => ({
    open: search.open === true || search.open === "true" || search.open === "1" || search.open === 1,
  }),
  head: () => ({
    meta: [
      { title: "Send a Book — The Nakamoto Library" },
      {
        name: "description",
        content: "Mail a copy of a book already listed in the Nakamoto Library.",
      },
    ],
  }),
  component: SendPage,
});

function SendPage() {
  const { open } = Route.useSearch();
  const navigate = useNavigate();
  const [zoomed, setZoomed] = useState(false);
  const received = books.filter((book) => book.shelf).sort((a, b) => a.date.localeCompare(b.date));

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoomed(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [zoomed]);

  useEffect(() => {
    document.title = "Send a Book — The Nakamoto Library";
  }, []);

  return (
    <Page title="Send a Book">
      <p>We're building a physical collection of every book listed in the Nakamoto Library.</p>
      <p>
        If you're an author, publisher, or reader, you can help by mailing us a copy of a book already listed on our
        website.
      </p>
      <div>
        <p>Mailing address:</p>
        <address className="mt-4 not-italic">
          Nakamoto Library
          <br />
          520 Broadway, Suite 200
          <br />
          Santa Monica, CA 90401
          <br />
          USA
        </address>
      </div>
      <p>
        Please only send books that are already listed in the library. If a book is missing, you can first suggest it
        for inclusion at{" "}
        <a href="mailto:hello@nakamotolibrary.org" className="page-link">
          hello@nakamotolibrary.org
        </a>
        .
      </p>
      <p>Thank you for helping us preserve the history of Bitcoin literature.</p>
      <div>
        <div
          className="h-[2px] w-full max-w-xs bg-white/20"
          role="progressbar"
          aria-valuenow={received.length}
          aria-valuemin={0}
          aria-valuemax={books.length}
          aria-label={`${received.length} of ${books.length} books in the physical library`}
        >
          <div className="h-[2px] bg-orange" style={{ width: `${(received.length / books.length) * 100}%` }} />
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() =>
            navigate({
              to: "/send",
              search: { open: !open },
              replace: true,
              resetScroll: false,
            })
          }
          className="mt-2 text-left underline decoration-line underline-offset-2"
        >
          {received.length} of {books.length} ({Math.round((received.length / books.length) * 100)}%) in the physical library
        </button>
        {open ? (
          <>
            <ul className="mt-4">
              {received.map((book) => (
                <li key={book.id} className="mt-2">
                  <Link to="/$slug" params={{ slug: bookSlug(book) }} resetScroll={false} className="page-link">
                    {book.title}
                  </Link>
                  {book.year ? ` (${book.year})` : null}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setZoomed(true)}
              aria-label="Expand the photo of the physical library"
              className="mt-6 block w-full cursor-zoom-in p-0"
            >
              <img src="/physical-library.jpg" alt="The books in the physical library" className="w-full" />
            </button>
            {zoomed ? (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="The physical library, full size"
                onClick={() => setZoomed(false)}
                className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/85 p-3"
              >
                <button
                  type="button"
                  autoFocus
                  onClick={() => setZoomed(false)}
                  aria-label="Close"
                  className="absolute right-3 top-3 px-3 py-1 text-3xl leading-none text-white"
                >
                  ×
                </button>
                <img
                  src="/physical-library.jpg"
                  alt="The books in the physical library"
                  onClick={(e) => e.stopPropagation()}
                  className="max-h-full max-w-full cursor-default object-contain"
                />
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Page>
  );
}
