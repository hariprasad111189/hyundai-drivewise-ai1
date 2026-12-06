-- 006_seed.sql
-- Seed exactly four Hyundai catalog vehicles (slug + body_style only; no specs/prices).

INSERT INTO public.vehicles (brand, model, slug, body_style)
VALUES
  ('Hyundai', 'Alcazar', 'alcazar', 'SUV'),
  ('Hyundai', 'Creta', 'creta', 'SUV'),
  ('Hyundai', 'i20', 'i20', 'Hatchback'),
  ('Hyundai', 'Aura', 'aura', 'Sedan')
ON CONFLICT (slug) DO NOTHING;
