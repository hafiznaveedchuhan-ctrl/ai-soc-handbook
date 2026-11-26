Fixtures for the mocked assistant e2e tests (Feature 07). NOT recorded from a live run (that would be a
paid call); shaped exactly from the gateway source, read-only:
../soc-worker/backend/services/api-gateway/src/api_gateway/app.py (/me, /ask SSE events status/final/done,
/triage, /notes/{id}/decision) and soc_shared/models/{answer,note}.py (AskAnswer, TriageNote, WebSource).

Added 2026-11-26 (lab alerts follow-up): alerts-live.json (GET /alerts 200 body, shape from api_gateway/app.py
`alerts` + the soc-worker session 6 handoff; ids are Wazuh-style) and me-user.json (role "user", ADR-0013).
