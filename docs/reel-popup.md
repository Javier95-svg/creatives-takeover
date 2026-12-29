# Reel pop-up for signed-out visitors

A vertical card with the "Founders' Compass" reel and a Join Today button. Rules: `src/lib/reelPopup.ts`. Watcher and card: `src/components/reel-popup/`.

Desktop: in the middle, with the page dimmed. Phone: a small card at the bottom that opens to the centred reel on tap.

## When it shows
- On the homepage only, 10 seconds in with the page in view. No scrolling needed.
- To every signed-out visitor. Never to signed-in members.
- Not while someone types (or for 15 seconds after), with a dialog open, or once a free result is on screen.
- It sits above the cookie strip.

## Looking at it
Open `/?reel=preview`. It shows at once, signed in or not, and nothing is counted or remembered.

## Sound
It plays with sound. Browsers refuse that until the visitor has clicked, tapped or pressed a key on the page; then it starts muted and the first click or key press turns the sound on.

## How often
At most once a day per device. Join Today hides it for 30 days (`ct_reel_popup_v2`, listed on the legal pages).

## Measuring it
Changed 28 Dec 2026: before, a 50/50 test on about 30 pages. Now everyone sees it, so compare homepage signups before and after, and follow the people who saw it. `REEL_POPUP_SHARE` below 1 holds some visitors back again (`group: none`); 0 switches it off.

## Events (PostHog)
| Event | When | Main properties |
|---|---|---|
| `reel_popup_eligible` | The moment it would show | `group`, `device`, `page`, `seconds` |
| `reel_popup_shown` | It appears | the same, plus `showing` (times in 30 days) |
| `reel_popup_played` | Play tapped | `seconds_visible` |
| `reel_popup_completed` | Reel watched to the end | `seconds_visible` |
| `reel_popup_dismissed` | X, Escape or a click outside | `method`, `seconds_visible` |
| `reel_popup_cta_clicked` | Join Today | `placement`: `button` or `video` |
| `signup_completed` | New account | `reel_popup`: `shown` or `clicked`, within a day on the same device |

It also sends the shared `signup_prompt_shown` (placement `reel_popup`) and `conversion_cta_clicked`.

Main question: funnel `reel_popup_shown` → `signup_started` → `signup_completed`.
