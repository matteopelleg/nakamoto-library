import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { allAuthors } from "@/data/authors";
import { Page } from "@/components/page";

export const Route = createFileRoute("/authors")({
  head: () => ({
    meta: [
      { title: "Authors — The Nakamoto Library" },
      { name: "description", content: "Every author in the Nakamoto Library." },
    ],
  }),
  component: AuthorsPage,
});

function AuthorsPage() {
  const authors = allAuthors();

  useEffect(() => {
    document.title = "Authors — The Nakamoto Library";
  }, []);

  return (
    <Page title="Authors">
      <ul className="list-none p-0">
        {authors.map((author) => (
          <li key={author.name} className="text-[16px] leading-[1.65]">
            <AuthorName author={author} />
          </li>
        ))}
      </ul>
    </Page>
  );
}

function AuthorName({ author }: { author: ReturnType<typeof allAuthors>[number] }) {
  if (author.page) {
    return (
      <Link
        to="/author/$slug"
        params={{ slug: author.page }}
        className="underline decoration-line underline-offset-2 hover:text-paper"
      >
        {author.name}
      </Link>
    );
  }
  const href = author.x ?? author.wiki ?? author.site;
  if (!href) return <span>{author.name}</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-paper">
      {author.name}
    </a>
  );
}
