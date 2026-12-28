# Provider usage controls · 2026-12-27

Migration 016. 42 backend tests, production build, synthetic restore and
both Chrome passes succeeded. Live public VIN decoding worked twice.
Model recalls returned unavailable and then 24 campaigns. Paid AI and
market responses were simulated only.

| Control | Evidence | Result |
| --- | --- | --- |
| Settings, usage and refresh | Owner both widths | Pass |
| AI and market limits | Above maximum invalid, save zero, refresh retains zero | Pass |
| Quota enforcement | Replayed save, above-platform setting and disabled price call rejected | Pass |

The limits count requests. They do not establish provider costs, prepaid
credits or invoice balances. Limit changes affect subsequent requests.
