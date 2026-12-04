# Nakamoto Library

A chronological catalog of Bitcoin books, with a page for each book and a list of copies already received for the physical library.

The site is a React application. It uses [TanStack Start](https://tanstack.com/start) for routing and server rendering, [Vite](https://vite.dev) to build and serve it, and [Tailwind CSS](https://tailwindcss.com) for styling.

## Requirements

- Node.js 22 or newer
- npm

## Install

```bash
npm install
```

## Run locally

```bash
npm run dev
```

Then open [http://localhost:8080](http://localhost:8080).

## Build for production

```bash
npm run build
npm run preview
```

`npm run build` writes the production output. `npm run preview` serves that build.

## Where the catalog lives

| What | Where |
| --- | --- |
| Books | `src/data/books.ts` |
| Amazon links | `src/data/amazon.ts` |
| Author pages and X handles | `src/data/authors.ts` |
| Covers, fonts, and other public images | `public/` |

A book with `"shelf": true` is one already received for the physical collection. Those titles appear on the Send a Book page.
