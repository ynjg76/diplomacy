-- Daily copies of every world, kept for 14 days in the same private schema. They undo a bad deploy,
-- a bug or a mistaken delete. They don't survive losing the whole project: for that,
-- .github/workflows/backup.yml keeps an encrypted copy of the newest one outside Supabase.
create table oathbound.backups (
  id bigint generated always as identity primary key,
  world_id text not null,
  taken_at timestamptz not null default now(),
  reason text not null default 'daily',
  world jsonb not null,
  players jsonb not null,
  messages jsonb not null,
  day_reports jsonb not null
);
create index backups_world_idx on oathbound.backups (world_id, taken_at desc);
alter table oathbound.backups enable row level security;
revoke all on oathbound.backups from public, anon, authenticated;

create function oathbound.take_backup(why text default 'daily') returns void
language sql set search_path = '' as $$
  insert into oathbound.backups (world_id, reason, world, players, messages, day_reports)
  select w.id, why, to_jsonb(w),
    coalesce((select jsonb_agg(to_jsonb(p)) from oathbound.players p where p.world_id = w.id), '[]'),
    coalesce((select jsonb_agg(to_jsonb(m)) from oathbound.messages m where m.world_id = w.id), '[]'),
    coalesce((select jsonb_agg(to_jsonb(r)) from oathbound.day_reports r where r.world_id = w.id), '[]')
  from oathbound.worlds w;
  delete from oathbound.backups where taken_at < now() - interval '14 days';
$$;

-- Puts one world back to a backup, after saving how it is now. Run it by hand:
--   select id, world_id, taken_at, reason from oathbound.backups order by taken_at desc;
--   select oathbound.restore_backup(<id>);
-- Accounts deleted since the backup stay deleted: their ids (state.gone) are carried over, and the
-- game erases anyone on that list the next time it runs.
create function oathbound.restore_backup(backup bigint) returns text
language plpgsql set search_path = '' as $$
declare
  b oathbound.backups;
  gone jsonb;
begin
  select * into b from oathbound.backups where id = backup;
  if not found then raise exception 'No backup %', backup; end if;
  perform pg_advisory_xact_lock(hashtext('oathbound:' || b.world_id)); -- the lock every game write takes
  select state->'gone' into gone from oathbound.worlds where id = b.world_id;
  perform oathbound.take_backup('before restoring ' || backup);
  delete from oathbound.worlds where id = b.world_id; -- players, messages and reports go with it
  insert into oathbound.worlds select * from jsonb_populate_record(null::oathbound.worlds, b.world);
  update oathbound.worlds
    set state = jsonb_set(state, '{gone}', coalesce(state->'gone', '{}') || coalesce(gone, '{}')) where id = b.world_id;
  insert into oathbound.players
    select (jsonb_populate_record(null::oathbound.players,
      p || jsonb_build_object('auth_user_id', (select u.id from auth.users u where u.id = (p->>'auth_user_id')::uuid)))).*
    from jsonb_array_elements(b.players) p;
  insert into oathbound.messages select (jsonb_populate_record(null::oathbound.messages, m)).* from jsonb_array_elements(b.messages) m;
  insert into oathbound.day_reports select (jsonb_populate_record(null::oathbound.day_reports, r)).* from jsonb_array_elements(b.day_reports) r;
  return b.world_id || ' is back to ' || b.taken_at;
end $$;
revoke all on function oathbound.take_backup(text), oathbound.restore_backup(bigint) from public, anon, authenticated;

-- 08:15 UTC, well away from the daily turn at 20:00
select cron.schedule('oathbound-backup', '15 8 * * *', $$ select oathbound.take_backup() $$);
select oathbound.take_backup('first');
