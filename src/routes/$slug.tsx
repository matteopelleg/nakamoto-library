import { createFileRoute } from "@tanstack/react-router";
import { bookBySlug } from "@/data/slugs";

export const Route = createFileRoute("/$slug")({
  head: ({ params }) => {
    const book = bookBySlug(params.slug);
    if (!book) return { meta: [{ title: "The Nakamoto Library" }] };
    return {
      meta: [
        { title: `${book.title} — The Nakamoto Library` },
        {
          name: "description",
          content: book.blurb || `${book.title}, by ${book.author}.`,
        },
      ],
    };
  },
  component: BookRoute,
});

function BookRoute() {
  return null;
}
