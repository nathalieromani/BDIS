-- DEMO DATA. Run in Supabase SQL Editor AFTER you have signed up in the app.
-- It fills your most recently created company with sample products, 12 months of history and manager work.
do $$
declare
  cid uuid;
  pid uuid;
  r record;
  m int;
  units numeric;
begin
  select id into cid from public.companies order by created_at desc limit 1;
  if cid is null then raise exception 'Sign up in the app first'; end if;

  delete from public.product_history where company_id = cid;
  delete from public.products where company_id = cid;
  delete from public.manager_work where company_id = cid;

  for r in
    select * from (values
      ('Alpha Suite',   'Software', 1000, 0.07::numeric, 80::numeric, 0.35::numeric),
      ('Beta Cloud',    'Software',  800, 0.02::numeric, 60::numeric, 0.55::numeric),
      ('Gamma Basic',   'Hardware', 1500, -0.06::numeric, 40::numeric, 0.78::numeric),
      ('Delta Pro',     'Hardware',  600, 0.00::numeric, 120::numeric, 0.85::numeric),
      ('Epsilon Care',  'Services',  400, 0.09::numeric, 90::numeric, 0.40::numeric),
      ('Zeta Legacy',   'Hardware',  900, -0.08::numeric, 55::numeric, 0.70::numeric)
    ) as t(name, category, base, growth, price, costratio)
  loop
    insert into public.products (company_id, name, category, status, launched_on)
    values (cid, r.name, r.category, 'active', current_date - interval '2 years')
    returning id into pid;

    for m in 0..11 loop
      units := round(r.base * power(1 + r.growth, m));
      insert into public.product_history (company_id, product_id, period, units_sold, revenue, cost)
      values (
        cid, pid,
        (date_trunc('month', current_date) - ((11 - m) || ' months')::interval)::date,
        units, round(units * r.price), round(units * r.price * r.costratio)
      );
    end loop;
  end loop;

  insert into public.manager_work (company_id, manager_name, title, kind, status, start_date, due_date, completed_on, outcome) values
    (cid, 'Sara',  'Launch Epsilon Care in new region', 'project',  'done', current_date - 120, current_date - 60, current_date - 62, 'Launched on time, +9% growth'),
    (cid, 'Sara',  'Renegotiate supplier contract',     'task',     'done', current_date - 90,  current_date - 50, current_date - 49, 'Saved 4% on costs'),
    (cid, 'Sara',  'Q4 marketing plan',                 'project',  'open', current_date - 20,  current_date + 15, null, null),
    (cid, 'Omar',  'Migrate customers to Beta Cloud',   'project',  'open', current_date - 60,  current_date - 20, null, null),
    (cid, 'Omar',  'Fix Gamma Basic quality issues',    'task',     'open', current_date - 45,  current_date - 10, null, null),
    (cid, 'Omar',  'Hire support team',                 'project',  'open', current_date - 30,  current_date + 5,  null, null),
    (cid, 'Omar',  'Update pricing page',               'task',     'open', current_date - 15,  current_date - 3,  null, null),
    (cid, 'Omar',  'Customer survey',                   'task',     'open', current_date - 10,  current_date + 20, null, null),
    (cid, 'Omar',  'Warehouse audit',                   'project',  'done', current_date - 150, current_date - 100, current_date - 85, 'Finished 15 days late'),
    (cid, 'Lina',  'Evaluate retiring Zeta Legacy',     'decision', 'open', current_date - 14,  current_date + 10, null, null),
    (cid, 'Lina',  'Partner program',                   'project',  'done', current_date - 130, current_date - 70, current_date - 75, 'Signed 3 partners'),
    (cid, 'Lina',  'Annual budget',                     'task',     'done', current_date - 100, current_date - 60, current_date - 61, 'Approved by board');
end $$;
