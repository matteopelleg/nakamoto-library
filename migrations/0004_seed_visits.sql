-- Carry the visitor count over from the previous host (last seen: 4,407).
-- The page adds 1 on a new session before showing the total, so 4,406 makes
-- the next visit show 4,407. Only raises the count, never lowers it.
insert into site_visits (id, total)
values (1, 4406)
on conflict (id) do update set total = 4406 where site_visits.total < 4406;
