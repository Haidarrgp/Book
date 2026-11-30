-- شغّل هذا الملف في Supabase SQL Editor مرة واحدة.
-- فعّل أيضًا: Authentication → Providers → "Allow anonymous sign-ins".

do $$
declare t text;
begin
  foreach t in array array['kb_books','kb_notes','kb_bookmarks','kb_sessions'] loop
    execute format($f$
      create table if not exists public.%I (
        id text not null,
        user_id uuid not null default auth.uid(),
        data jsonb not null,
        updated_at bigint not null,
        primary key (user_id, id)
      )$f$, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format($f$
      create policy "own rows" on public.%I
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id)$f$, t);
  end loop;
end $$;
