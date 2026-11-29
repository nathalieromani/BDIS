-- Run this ONCE in Supabase SQL Editor (after schema.sql).
alter table public.manager_work add column if not exists manager_name text;
