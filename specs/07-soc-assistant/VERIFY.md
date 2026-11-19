# Feature 07 — SOC Analyst Assistant — VERIFY (updated 2026-11-19, session 6)

## Results (offline, mocked API — no paid call)
- `npm run test:unit` — 11/11 pass (SSE parser, errors, citations, alert ids, request bodies).
- `npm run test:assistant` — 25 pass / 1 skipped (2026-11-19; was 16 on 2026-11-18): lazy panel, Auth0 round trip (audience + PKCE, returns to same page),
  Ask (stream, citation link, unverified web source, follow-up keeps conversation_id), verbatim decline,
  Triage note + Approve/Change/Escalate, errors 401/402/403/429/5xx/network, keyboard, mobile, light/dark;
  sign-up (screen_hint=signup), sign-out (id_token_hint), and the session-6 auth fixes: sign-in started twice
  in one tab still completes, double click = one flow, access_denied message + Sign in again, "Account created"
  notice once (Create account, navbar Create account, first_login claim), no notice on an ordinary sign-in.
- `npm run build` + existing smoke 22/22 pass (T3).
- Lighthouse mobile (median of 3, with the launcher): home **93**, event-4625 **79** (variance 74–88).
- Screenshots: `screens/01…05-*.png`.

## How to run locally
1. Put the public values in the handbook `.env`: NEXT_PUBLIC_KSOR_SSO_URL, NEXT_PUBLIC_KSOR_OAUTH_CLIENT_ID,
   NEXT_PUBLIC_KSOR_OAUTH_REDIRECT_URI=http://localhost:3000/auth/callback/, NEXT_PUBLIC_KSOR_OAUTH_AUDIENCE,
   NEXT_PUBLIC_SOC_API_URL=http://127.0.0.1:8000
2. Start soc-worker gateway (its repo), then `npm run dev` here → http://localhost:3000

## Owner actions
- soc-worker `CORS_ORIGINS`: add **http://localhost:3000**.
- Auth0 SPA app: callback `http://localhost:3000/auth/callback/` (+ Vercel URL), logout + web origins
  `http://localhost:3000` (+ Vercel), authorize for API `https://soc-worker-api`, roles Action.

## Real Auth0 (live, with Naveed, 2026-11-19)
- Google + email sign-up and sign-in work against tenant `dev-78jlhsubimuljjjn`; token `aud` includes
  `https://soc-worker-api`, roles claim `https://soc-worker/roles` = ["admin"] for Naveed.
- "Sign-in could not be verified" reproduced once (state mismatch) + `access_denied` (consent not accepted);
  fixed in PR #30. Not seen again in 3 instrumented live runs after that.
- Auth0 Action `add-soc-roles` also sets id_token claim `https://soc-worker/first_login` (logins_count === 1);
  tenant Friendly Name "SOC Triage Handbook" + logo. Sign-up page checked: "Sign Up to SOC Triage Handbook".

## Still to do (blocked on soc-worker running — Naveed's project)
- Naveed: live sign-up with a NEW email → "Account created" notice (TODO-VERIFY first_login on a real sign-up).
- /me role badge in the widget against the real gateway (free).
- T9: one real /ask (+ /triage) only after Naveed's "haan".
- Production: 5 NEXT_PUBLIC_* values in Vercel (redirect URI = https://ai-soc-handbook.vercel.app/auth/callback/,
  API URL = a PUBLIC gateway, not deployed yet) → redeploy. Live site is still the pre-Feature-07 build.
