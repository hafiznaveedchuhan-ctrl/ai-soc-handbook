# Feature 07 — SOC Analyst Assistant — VERIFY (draft, 2026-11-18)

## Results (offline, mocked API — no paid call)
- `npm run test:unit` — 11/11 pass (SSE parser, errors, citations, alert ids, request bodies).
- `npm run test:assistant` — 16/16 pass: lazy panel, Auth0 round trip (audience + PKCE, returns to same page),
  Ask (stream, citation link, unverified web source, follow-up keeps conversation_id), verbatim decline,
  Triage note + Approve/Change/Escalate, errors 401/402/403/429/5xx/network, keyboard, mobile, light/dark.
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

## Still to do
- Real Auth0 login + /me check with Naveed (free); real /ask /triage only after "haan" (T9).
- Push + PR (on Naveed's "push").
