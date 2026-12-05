# 旅程短片 (trip film) on 回憶

Reviewed 2026-12-05 with /plan-ceo-review. Prototype `web/public/prototypes/trip-film.html` was confirmed in the chat after two rounds (themes, then music).

## Problem
The 回憶 page ended with a greyed-out "建立旅程故事 · 旅程完結後" button. 回憶 already shows the summary, highlights and album, so a "story" that repeats them adds nothing. Families want something to watch together and send to relatives, like a Google Photos movie.

## Decisions
| # | Decision | Choice |
|---|----------|--------|
| 1 | Format | Short films that play themselves: photos with slow zoom/pan, cross-fades, titles and music. No story cards. |
| 2 | How many | Four themed films from the same trip, shown as a swipeable shelf of posters at the bottom of 回憶: 🐨 完整旅程, 📍 景點之旅, 🍽️ 食在當地, ⭐ 難忘時刻. |
| 3 | Captions | Come from the trip itself (trip name, day theme, place/activity names, meal names, times). No AI writing, no AI cost. |
| 4 | Too few photos | A theme with fewer than 6 photo scenes shows its poster greyed with "相未夠 (n/6)". |
| 5 | During the trip | Films exist from the first photos, marked "暫時版 · 第 N 日", and include days up to today. |
| 6 | Music | Like Google Photos: automatic pick per theme with the reason shown; five moods (溫馨, 電影感, 木結他, Lo-fi, 活力) each with an 8-second preview; or no music. Photos change on the beat (each scene is a whole number of beats; title and ending are whole bars). Fade in 1.5 s, fade out over the last 3 s. |
| 7 | Edit | ✏️ 改: film title, music, switch scenes off; ⭐ film: pick extra moments from the trip's photos. Saved for the whole family; shows who changed it last. "還原自動版本" clears it. |
| 8 | Length | Aim 30 s – 2 min; the full film shortens each scene. |

## Where the scenes come from
| Theme | Scenes |
|---|---|
| 🐨 完整旅程 | title → for each day: chapter (day banner + day theme) → activities → meals → moments → ending with counts |
| 📍 景點之旅 | title → every activity with a photo (day + time + name) → ending |
| 🍽️ 食在當地 | title → every meal (早餐/午餐/晚餐 by time, + name) → ending |
| ⭐ 難忘時刻 | title → photos saved to a day's album without an activity (隨手影), free-day / event items, and items the family picked → ending |

A scene needs a picture: the activity's cover photo (family photo first, then the place photo). Items without one are skipped. Transport and stays are left out.

## Data
New table `trip_films` (migration 0009), one row per trip and theme, only when someone edited:
`trip_id, theme, title, music ('auto' | track | 'none'), hidden text[] (scene ids switched off), picked text[] (item ids added as moments; used by the ⭐ film and the moments part of 🐨), updated_by, updated_at`.
Members read; owner/admin/traveller write (same rule as notes). Scene ids are stable: `s:<itemId>`, `m:<itemId>`, `x:<itemId>`, `p:<photoId>`, `c:<day>`.

## Not in this version (follow-ups)
- **Public share link** for relatives without OneTRIP. Needs a token route that serves photos without sign-in; security review first. Version 1 shares the in-app link (members only).
- **Save as MP4.** Browser recording is unreliable on iPhone Safari; do it after the player is proven.
- **Licensed music.** The built-in tracks are synthesised in the browser (Web Audio). Swap for a licensed library with BPM tags; the beat-cut logic already takes a BPM.
- **Using songs from the phone.**

## Tasks
- [x] T1 Scene builder (pure, tested): `web/src/lib/film/scenes.ts`
- [x] T2 Music engine: `web/src/lib/film/music.ts`
- [x] T3 Shelf, player, edit sheet: `web/src/components/TripFilm.tsx`
- [x] T4 Migration 0009 + save action
- [x] T5 Replace the disabled button on 回憶; EN + 繁中 text
