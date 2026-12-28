# Reel pop-up for signed-out visitors

A vertical card with the "Founders' Compass" reel and a Join Today button. Rules: `src/lib/reelPopup.ts`. Watcher and card: `src/components/reel-popup/`.

Desktop: in the middle, with the page dimmed. Phone: a small card at the bottom that opens to the centred reel on tap.

## When it shows
- 30 seconds with the page in view, plus half a page scrolled or a second page opened.
- Not while someone types (or for 15 seconds after), with a dialog or another signup invitation on screen, or once the homepage shows a free result.
- Only on the pages listed in `PAGES` and `SECTIONS`. New pages are left out until added. `/demo` is left out because it has its own signup bar.
- Phones: after the cookie question is answered. Desktop: above the cookie strip.
- Never for signed-in members.

## Looking at it
Open `/about?reel=preview`. It shows at once, signed in or not, and nothing is counted or remembered.

## How often
Once per visit, at most twice in 30 days. Closing it or choosing Join Today hides it for 30 days on that device (`ct_reel_popup_v1`, listed on the legal pages).

## The test
`REEL_POPUP_SHARE = 0.5`: half of eligible visitors see it (`group: popup`), half do not (`group: none`). Set it to 1 for everyone or 0 to switch it off. Without analytics consent the half is kept for the visit only, so a returning visitor from the `none` half can later see it. Compare by the first `reel_popup_eligible` of each person.

## Events (PostHog)
| Event | When | Main properties |
|---|---|---|
| `reel_popup_eligible` | Both halves, at the moment it would show | `group`, `device`, `page`, `seconds`, `scroll`, `pages` |
| `reel_popup_shown` | It appears | the same, plus `showing` (1 or 2) |
| `reel_popup_played` | Play tapped | `seconds_visible` |
| `reel_popup_completed` | Reel watched to the end | `seconds_visible` |
| `reel_popup_dismissed` | X, Escape or a click outside | `method`, `seconds_visible` |
| `reel_popup_cta_clicked` | Join Today | `placement`: `button` or `video` |
| `signup_completed` | New account | `reel_popup`: `shown` or `clicked`, within a day on the same device |

It also sends the shared `signup_prompt_shown` (placement `reel_popup`) and `conversion_cta_clicked`.

Main question: funnel `reel_popup_eligible` → `signup_started` → `signup_completed`, split by `group`.
