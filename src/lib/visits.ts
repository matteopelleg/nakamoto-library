import { createServerFn } from "@tanstack/react-start";

export const readVisits = createServerFn({ method: "GET" }).handler(async () => {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{ total: number }>`select total from site_visits where id = 1`;
  return { total: Number(rows[0]?.total ?? 0) };
});

export const recordVisit = createServerFn({ method: "POST" }).handler(async () => {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{ total: number }>`
    update site_visits set total = total + 1 where id = 1 returning total
  `;
  return { total: Number(rows[0]?.total ?? 0) };
});
