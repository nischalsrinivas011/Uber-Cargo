# Demo guide

See the README's 5-minute script. Extra tips:

- **Three tabs:** use *New tab ↗* in the top bar. Each tab signs in separately.
- **Offer timing:** offers last 30 simulated seconds, per the PRD. Pause the clock from the top bar while switching tabs; offers can't expire while paused.
- **Moving the story along:** Operations → Demo controls → +30 s / +5 min / +30 min, *Advance route progress*, *Advance to next scheduled dispatch*, or speed 2×–10×.
- **Recoverable exceptions:** run *No eligible supply*, then bring Dana online in Operations → Operators (reason required) and press *Retry matching* on the shipment. Run *Pickup mismatch* to see an operator-raised issue in the exception queue.
- **Money:** every completed job shows a balanced ledger (debits = credits) in the ops shipment view; refunds post separate reversing entries and keep the original invoice.
- **Reset:** Operations → Demo controls → Reset demo → type RESET.
