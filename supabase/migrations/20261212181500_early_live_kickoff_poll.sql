-- Add a one-minute trigger for the central shared live-fixture poller.
-- Requested fixtures are checked once per minute during the first ten minutes
-- after kickoff. Once live is established, normal five-minute polling resumes.

DO $migration$
DECLARE
  existing_job_id bigint;
BEGIN
  SELECT jobid INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'hamza-live-kickoff-fast-poll';

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;

  PERFORM cron.schedule(
    'hamza-live-kickoff-fast-poll',
    '* * * * *',
    $job$
      SELECT net.http_get(
        url := 'https://www.didhamzaplay.com/api/football-scheduler',
        headers := jsonb_build_object(
          'Authorization',
          'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'football_refresh_token')
        ),
        timeout_milliseconds := 30000
      )
      WHERE (
        EXISTS (
          SELECT 1
          FROM public.shared_live_fixtures AS s
          WHERE s.lifecycle_state = 'requested'
            AND s.kickoff_at BETWEEN now() - interval '10 minutes' AND now()
            AND (s.checked_at IS NULL OR s.checked_at <= now() - interval '55 seconds')
        )
        OR EXISTS (
          SELECT 1
          FROM public.shared_live_fixtures AS s
          WHERE s.lifecycle_state IN ('live', 'awaiting_final')
            AND s.kickoff_at BETWEEN now() - interval '6 hours' AND now() + interval '6 hours'
            AND (s.checked_at IS NULL OR s.checked_at <= now() - interval '4 minutes 30 seconds')
        )
      );
    $job$
  );
END
$migration$;
