-- Add code and description to product_brands (follow-up to 20261204000000).

alter table public.product_brands
  add column if not exists code text,
  add column if not exists description text;
