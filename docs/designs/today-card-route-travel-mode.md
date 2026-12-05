# Today card: 路線 and 旅行模式 (design plan)

Reviewed 2026-12-05 with /plan-design-review. Nothing built yet.

## Problem
- 路線 (route) only opens the Map tab. It never gives directions, so the label promises more than it does.
- 旅行模式 (travel mode) repeats the Today card: Now, Next, After, a money line, and four shortcuts that are already in the + menu and bottom bar.
- On a finished trip (screenshot: 聖誕節假, 已完成) the card says 無其他安排 (nothing else planned) and still shows both buttons.
- Bugs in 旅行模式: the money line is always in English, and after the trip it keeps saying 空閒時間 (free time).

## Decisions
| # | Decision | Choice |
|---|----------|--------|
| D1 | Scope | Both buttons and the 旅行模式 screen |
| D2 | 旅行模式 | **Merge into Today and remove the page.** Text size covers big-text needs. |
| D3 | Card states | **All seven states** (table below) |
| D4 | Own balance line | **Add to Today's money section**, bilingual, links to Money → balances |
| D5 | Old links | **/travel opens Today.** More drops the row. Full-day Today shows 🧭 導航去下一站 in place of 旅行模式. |

## Hero card states (one main button per state)
| State | Top line | Body | Main button | Extra |
|-------|----------|------|-------------|-------|
| Before the trip | 仲有 N 日出發 | Day 1's first stop and time | 📋 睇行程 → /plan | — |
| Trip day, something on now | 而家 · {current} row | 下一站 {time}: photo, title, place, minutes away | 🧭 導航去下一站 (Google Maps) | — |
| Trip day, free time | 空閒中 · 下一站 {time} | Next stop | 🧭 導航去下一站 | — |
| Next stop's place has no pin | (as above) | (as above) | 🧭 still shown: `navUrl` searches the name or address near the city | — |
| Next stop has no place | (as above) | (as above) | No 🧭 button | Small "📍 加地點" link → the activity page |
| Trip day, all done | 今日安排完成 🎉 | Tomorrow's first stop and time (hidden on the last day) | 📸 睇今日相片 → /memories (the 📷 button already sits above the card) | — |
| After the trip | 行程完成 · N 日 · N 張相 | Trip name | 📸 睇回憶 → /memories | 💰 結數 → /money?tab=balances, only if anyone still owes money |

## Today money section: new line
- "你欠 {name} {amount}" / "{name} 欠你 {amount}". Join several with " · ".
- If you owe nothing and nobody owes you: show "已結清" (settled up) only while expenses exist. Otherwise hide the line.
- Tap → /money?tab=balances. Uses `netBalances` + `plan`, the same as travel/page.tsx today, but goes through `t()` for both languages.

## Layout and accessibility
- The main button is full width, at least 48px tall, with the `btn-sun` style on `card-hero`. Any second button uses the existing translucent `bg-white/15` style and sits beside it, never as an equal twin.
- The 🧭 link opens in a new tab (`target="_blank" rel="noopener noreferrer"`) with aria-label "導航去 {place}(開 Google 地圖)" / "Navigate to {place} (opens Google Maps)".
- All new text sizes use rem, so the 字體大小 (text size) setting scales them.
- No new components. Reuse `card-hero`, `btn`, `btn-sun`, `Pill`, `navUrl`, `nowSlots`, and the `SNAP_INPUT` label.

## Files
- `web/src/app/t/[tripId]/page.tsx`: hero card states, main button, and the balance line in the money section
- `web/src/app/t/[tripId]/today/page.tsx`: replace the 旅行模式 header button with 🧭 導航去下一站 (hidden when there's no next stop)
- `web/src/app/t/[tripId]/travel/page.tsx`: replace with `redirect(`/t/${tripId}`)`
- `web/src/app/t/[tripId]/more/page.tsx`: remove the 🧭 旅行模式 row
- `web/src/components/AppShell.tsx`: the `/travel` active-tab check can stay (harmless) or go
- `web/src/lib/i18n/dictionaries.ts`: about 12 new EN and 繁中 strings; remove the unused `travel.*` and `home.directions` / `home.travelMode` keys

## NOT in scope
- A separate outdoor "street card" with a taxi-driver hotel address (option D2-B, not chosen)
- Turn-by-turn directions inside the app (Google Maps does this)
- Offline maps

## Implementation tasks
- [ ] **T1 (P1, human ~3h / CC ~15 min)**: Today hero card with seven states and a single main button. Verify on the demo trip by changing the demo clock: before, during, done today, after.
- [ ] **T2 (P1, human ~1h / CC ~5 min)**: Bilingual balance line on Today. Verify in EN and 繁中 with a seeded expense.
- [ ] **T3 (P1, human ~30 min / CC ~3 min)**: /travel redirects to Today, More drops the row, and full-day Today gets 🧭. Verify that the old /travel URL lands on Today.
- [ ] **T4 (P2, human ~20 min / CC ~3 min)**: dictionary clean-up, then `tsc`, `eslint` and `vitest`.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | — | — |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | CLEAR | score: 4/10 → 9/10, 5 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **UNRESOLVED:** 0
- **VERDICT:** DESIGN CLEARED. The eng review is the formal gate, but this is a small UI change that uses existing helpers.
