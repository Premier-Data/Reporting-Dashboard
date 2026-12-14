-- Persist the accuracy card (e.g. 'passing', 'defensive') a check is scoped
-- to. Stats outside the card are ignored whenever the check is graded or
-- regraded, so stray coded stats cannot affect its overall %.
-- Nullable: existing checks stay NULL and keep being graded on all stats.
--
-- Run this in the Supabase SQL editor BEFORE deploying the matching UI.
alter table public.accuracy_checks
    add column if not exists accuracy_card text;
