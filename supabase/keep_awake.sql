-- Keeps the free Render API server from falling asleep: the database asks it for one small answer every 10 minutes.
-- Render's free servers sleep after 15 minutes without a request, and its robot check then blocks the web app's own
-- requests, so the site cannot wake the server by itself (D-034 in docs/decisions.md).
-- Safe to run again. To stop it:  select cron.unschedule('keep-render-awake');
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'keep-render-awake',
  '*/10 * * * *',
  $$ select net.http_get(url := 'https://samaritan-api.onrender.com/rules', timeout_milliseconds := 30000) $$
);

-- cron writes a row for every run; keep only the last week.
select cron.schedule(
  'trim-cron-history',
  '20 4 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$
);
