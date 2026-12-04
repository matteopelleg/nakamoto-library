import { books, type Book } from "@/data/books";

function baseSlug(title: string) {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const slugById = new Map<string, string>();
const bookBySlugMap = new Map<string, Book>();

for (const book of books) {
  let slug = baseSlug(book.title) || book.id;
  if (bookBySlugMap.has(slug)) slug = `${slug}-${book.year}`;
  if (bookBySlugMap.has(slug)) slug = `${slug}-${book.id}`;
  slugById.set(book.id, slug);
  bookBySlugMap.set(slug, book);
}

export function bookSlug(book: Book) {
  return slugById.get(book.id) ?? book.id;
}

export function bookBySlug(slug: string) {
  return bookBySlugMap.get(slug) ?? null;
}
