-- The trends job calls Perplexity six times a day. That account has had no
-- credit since at least 2026-11-12 and the last article was stored on
-- 2026-07-26. Paused, not deleted: set active := true to bring it back.
SELECT cron.alter_job(job_id := jobid, active := false)
FROM cron.job
WHERE jobname = 'analyze-trends-every-4-hours';
