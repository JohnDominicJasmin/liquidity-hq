# Owner pictures, 25 Dec 2026 (QA)

BEFORE = dev at fe8557f42 (runner build, before #3588 and #3591). AFTER = dev plus #3588 (570fa3427) plus #3591 (622dee56e), commit 753e3cb61.
Dark theme, signed in as the Pro test account on a throwaway runner database. The candles are synthetic; the open-interest figures are one fixed stubbed series (rising 0.002 % a minute), so the numbers are for comparing the label and the window, not real market values. The yellow "E2E fixture" line is a test alert.

- x1-oi-4h-*: Arena, BTC, 4h. Before: the label says "Open Interest" and the figure is the 1 hour change. After: "Open Interest (4h)" (phone: "OI (4h)") and the figure is the 4 hour change.
- t16-rsi-hover-*: the hover text of an RSI reversal marker. Before: "Trend reversal - RSI divergence detected" / "Potential bottom - RSI divergence detected". After: "Possible reversal down (RSI divergence)" / "Possible reversal up (RSI divergence)".
- t16-rsi-hover-390-BEFORE-*: on a phone the old text is cut off at the left edge of the screen (the box runs from -118 to 186 of 390). The matching AFTER picture on a phone is still to come: the new, shorter wording found no marker in view on the synthetic candles in the run.
