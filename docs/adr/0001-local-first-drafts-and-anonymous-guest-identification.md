---
status: accepted
---

# Local-first device drafts and separate consent for anonymous guest identification

We store every captured photo and observation note as a local-first `Device Draft` in IndexedDB before any network call, allow immediate plant identification via an anonymous `Guest Session` only after explicit transmission and no-people consent, and gate `Public Publication` behind a second explicit consent step after the user sees identification candidates.

## Consequences

- Network timeouts, offline field conditions, or provider quota errors (`Unavailable`) never cause loss of photos or notes.
- Identification speed telemetry and UI state transitions must keep local saving, external identification transmission, and public storage strictly decoupled and recoverable independently.
- Re-opening a saved `Device Draft` or re-observing an `Individual Specimen` must continue to work offline and stay compatible with prior IndexedDB schemas and JSON backup restores.
