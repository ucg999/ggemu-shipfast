# Cloudflare cost controls

The user chose to keep the current plan and protect against abnormal usage.
This is not an account-wide monthly spending cap and does not change subscriptions.

## Main Worker protections

- CPU budget: the existing Workers Free platform limit. Do not configure a
  custom CPU limit or upgrade the account to enable one.
- Subrequest budget: retain the Workers Free platform default of 50 per
  invocation. Do not submit a custom `limits` object on the Free plan.
- Dynamic API burst ceiling: 1,200 requests per minute per connecting IP and
  Cloudflare location. This deliberately leaves room for shared networks.
- Logged-in session: 120 API reads and 720 API writes per minute. Session tokens
  are hashed before being passed to the rate limiter. The write allowance leaves
  room for existing rapid coin insertion and account updates.
- Login/register/recovery POSTs: 30 per minute per connecting IP, before the
  existing database-based authentication attempt checks.
- Scan probes such as `.env`, `.git`, WordPress administration paths and PHP
  endpoints return a small 404 without rendering the application.
- API payloads: 64 KiB, except FC cloud saves, which allow 1 MiB to preserve the
  existing 750,000-byte save feature. Unknown-length bodies are checked with a
  bounded stream read; rejected requests do not reach database handlers.
- Static images, ROMs, static bundles and ordinary HTML pages are not included
  in these API throttles. The image proxy shares the generous IP ceiling but is
  excluded from the smaller per-session allowance to preserve library loading.
- Rejections return 429 with Retry-After: 60, or 413 for oversized payloads.

Native rate counters are approximate and local to a Cloudflare location, not
strict worldwide per-user quotas. Changing a cookie does not bypass the broad
per-IP ceiling. There is no extra D1/KV request for counting.

## Audit evidence (2026-10-26)

The account API reported the Standard Worker usage model and the ucg999.com zone
reported Free Website. Those are separate products; the zone plan alone does not
establish the account's Workers subscription. A deployment validation explicitly
confirmed that the Worker is on the Free plan (error 100328 when a custom CPU
limit was proposed). That failed upload did not deploy; its package version was
restored before retrying without the unsupported CPU setting. No plan upgrade
was performed. Around 52,333 main-Worker requests
were reported for the prior 24 hours, with no reported invocation errors.

The current OAuth connection could not read billing subscriptions or WAF
rulesets. No billing limit, paid upgrade, WAF rule or notification was created.
These protections execute inside the Worker: rejected invocations can still
count as Worker requests. Do not describe them as a hard bill cap or as a WAF
rule that runs before the Worker.

Official references:
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/workers/wrangler/configuration/#limits
