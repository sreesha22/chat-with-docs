# Where the AI was wrong (and how I caught it)

Fill this in AS IT HAPPENS. Pick the best real one for the README.

| Date/time | Tool | What the AI said/wrote | What was wrong | How I caught it | Fix |
|---|---|---|---|---|---|
| 2026-12-10 | AI coding assistant | The first chat implementation returned retrieved sources even when the answer was the not-found fallback. | That could make an unsupported answer look grounded. | Manual chat test with “What is the current price of gold on Mars?” returned the fallback text with non-empty sources. | Added result normalization so the exact fallback always returns `sources: []` and `model: null`; added a regression test. |
