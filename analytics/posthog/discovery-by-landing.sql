-- PostHog SQL insight. Use a date range after the discovery fields shipped.
-- Sessions without an ID are counted separately as unattributed pageviews.
SELECT
    coalesce(nullIf(toString(properties.first_landing_path), ''), 'unknown') AS first_landing,
    coalesce(nullIf(toString(properties.first_touch_channel), ''), 'unknown') AS channel,
    uniqExactIf(properties.$session_id, event = '$pageview' AND notEmpty(toString(properties.$session_id))) AS visits,
    countIf(event = '$pageview' AND empty(coalesce(toString(properties.$session_id), ''))) AS pageviews_without_session,
    uniqExactIf(person_id, event = 'signup_completed') AS signed_up_people
FROM events
WHERE timestamp >= now() - INTERVAL 28 DAY
  AND event IN ('$pageview', 'signup_completed')
  AND coalesce(toString(properties.is_internal), 'false') != 'true'
GROUP BY first_landing, channel
ORDER BY signed_up_people DESC, visits DESC
