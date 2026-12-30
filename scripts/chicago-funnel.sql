-- Bound the report to the original pilot even when the final check runs late.
WITH window AS (
  SELECT unixepoch('2026-12-28T17:56:06Z')*1000 AS launch,
    min(unixepoch('now')*1000+999,unixepoch('2026-12-29T17:56:06Z')*1000) AS cutoff
), cohort AS (
  SELECT visited, signed_in, started, created, published, proposed, cutoff
  FROM chicago_funnel CROSS JOIN window WHERE visited >= launch AND visited < cutoff
)
SELECT count(*) AS engaged_browsers,
  count(*) FILTER (WHERE signed_in < cutoff) AS signed_in_browsers,
  count(*) FILTER (WHERE started < cutoff) AS started_browsers,
  count(*) FILTER (WHERE created < cutoff) AS creating_browsers,
  count(*) FILTER (WHERE published < cutoff) AS publishing_creators,
  count(*) FILTER (WHERE proposed < cutoff) AS proposing_browsers,
  round(100.0 * count(*) FILTER (WHERE created < cutoff) / nullif(count(*),0),1) AS creation_pct,
  count(*) FILTER (WHERE visited >= cutoff-3600000) AS new_visitors_last_hour,
  count(*) FILTER (WHERE created >= cutoff-3600000 AND created < cutoff) AS new_creators_last_hour
FROM cohort;
