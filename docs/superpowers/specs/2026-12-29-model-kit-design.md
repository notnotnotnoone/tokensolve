# model-kit: a folder other projects can copy

Approved 2026-12-29.

**Why:** the user's other projects need the same model list, scores and plan figures.

**What:** `model-kit/` holds `core/` (T3 list, scores, chart, plans, usage, report), `ui/` (plans panel, model table), `scripts/` and a README. Nothing in it imports from Math Harness, and a test says so. Job-to-model picks and Auto stay in `backend/models.ts`.

**Approaches:** a folder to copy (picked: simplest, but copies drift apart) or a shared package (one copy, more setup).

**Not doing:** publishing, a CLI, or changing how Math Harness behaves or looks.
