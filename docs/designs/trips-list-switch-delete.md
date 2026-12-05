# Your trips: switching, sections, delete, leave, hand-over, photo safety

Reviewed 2026-12-05 with /plan-ceo-review (HOLD SCOPE). Prototypes were confirmed in the chat. Built and tested locally 5 Dec; migration 0008 not yet applied live.

## Problems
1. Inside a trip, the only way back to "Your trips" is a button at the bottom of 更多 (More).
2. There's no way to delete a wrong or duplicate trip, or to leave someone else's trip.
3. Photos taken with OneTRIP's 📷 are not saved to the phone's album. The app holds the only copy, so deleting a trip would lose them.

## Decisions
| # | Decision | Choice |
|---|----------|--------|
| D1 | Switching trips | Tap the trip name at the top of Today to open a switcher sheet (recent trips with ✓ on the current one, then "所有行程" and "＋ 新增行程") |
| D3 | Photo safety | "📲 存入手機" after each photo saves (Share sheet; download on desktop) + "⬇️ 下載全部相片" (zip) on the delete screen and in 回憶 |
| D5 | Trips list | One page with automatic sections and a ⋯ menu per card |
| — | Foldable headings (user's revision) | 🟢 進行中 is always first and open (shown only when a trip is on). 🧳 待出發, ✅ 已完成 and 📚 所有行程 fold open on tap and show counts. With no trip on now, 待出發 opens by default. The open/closed state is remembered per device (localStorage). |
| D6 | Card picture | The trip's first photo, falling back to the trip emoji |
| D7 | Leaving with money owed | Settle up first. Leaving is a **soft leave**: the member row stays with `left_at` set, so their name, expenses and payments stay visible. Left members can't be picked as payer or split in new expenses, the trip leaves their list, and they lose access. Rejoining by invite code clears `left_at`. |
| D8 | Creator wants out | **交俾家人 (hand-over)**: the owner picks an active member to become owner, the old owner becomes a traveller, then they may leave |
| — | Delete | Owner only, from the ⋯ menu or Trip settings. Shows what will be lost and the photo count with "download all first", and needs the trip name typed exactly. Removes all files, then the trip. |

## Sections on Your trips
```
你的行程
🟢 進行中 (1)  ●            ← always open, big green card, only if a trip is on today
🧳 待出發 (2)  ›            ← soonest first; opens by default when nothing is on now
✅ 已完成 (4)  ›            ← newest first
📚 所有行程 (7) ›           ← every trip: on now, upcoming, done
          ＋ 新增行程
```
"On now" means start_date ≤ today ≤ end_date, "upcoming" means start_date > today (or no date), and "done" means end_date < today, all in the trip's own day (same rule as `currentDay`). Left trips aren't listed.

## ⋯ menu
- Everyone: 開啟 (open) and 邀請家人 (invite family: copies the invite link).
- Owner: 👑 交俾家人 (hand over) and 🗑 刪除行程 (delete trip).
- Others: 🚪 離開行程 (leave trip).

## Delete flow (owner)
```
⋯ → 刪除行程 → screen: what goes for everyone, "N 張相會永久刪除", [⬇️ 先下載全部相片]
     → type trip name exactly → [永久刪除]
server action deleteTrip(tripId, typedName):
  1 check signed in, role = owner, typedName == trip.name      → else error on screen
  2 list every file under <tripId>/ in receipts, documents and photos (recursive)
  3 remove the files in batches of 100                           → on failure: stop, keep the trip, show "未能刪除檔案，請再試" (couldn't delete files, try again)
  4 delete the trip row (all tables cascade)                     → on failure: show error; the files may already be gone, so the user was told to download first
  5 redirect to /trips with "已刪除「name」"
```
Files go first, because the storage delete rule checks that you own the trip, and that check fails once the trip row is gone.

## Leave flow (non-owner)
```
⋯ → 離開行程 → if my balance ≠ 0: "你仍欠 Mary HK$120 — 先結數再離開" + [💰 結數] (Leave disabled)
               else: explanation + [離開行程]
server action leaveTrip: check member, not owner, balance = 0 (recomputed on the server) → set left_at = now()
```

## Hand-over flow (owner)
```
⋯ → 交俾家人 → pick an active member → confirm → rpc transfer_ownership(trip, new_owner)
  (security definer: caller must be owner, and the target an active member; in one transaction new→owner, old→traveller)
→ the old owner can now Leave
```

## Database change (migration 0008, run live only with the user's OK)
- `trip_members.left_at timestamptz null`.
- Member checks ignore left members: `is_trip_member`, `trip_role`, `can_edit` and `can_manage` add `and left_at is null`.
- Profiles of left members stay readable to active members of the same trip, so names still show.
- Storage policy "owner deletes trip files": delete on storage.objects in receipts, documents and photos where `trip_role(folder[1]) = 'owner'`.
- `transfer_ownership(p_trip uuid, p_new uuid)` security definer function.
- Join by invite code: if a row exists with `left_at`, clear it instead of inserting.
- New expense or settlement: payer and split must be active members (checked in the server action and in the picker lists).

## Error and failure map
| Path | What can go wrong | What the user sees | Logged |
|---|---|---|---|
| deleteTrip | not owner / wrong name | "只有建立者可以刪除" / "名稱唔啱" | no |
| deleteTrip | file list or remove fails | trip kept, "未能刪除檔案，請再試" | activity_log not written; console.error with tripId |
| deleteTrip | trip row delete fails | "刪除失敗" + retry; files may be gone | console.error |
| leaveTrip | balance ≠ 0 (stale page) | server refuses: "仍有未結數" | no |
| leaveTrip | owner tries to leave | "請先交俾家人" | no |
| transfer_ownership | target left or not a member | "呢位家人已離開行程" | no |
| zip download | photo URL expired or one file fails | the zip skips that file and says "N 張下載失敗" | no |
| Save to phone | Share not supported (desktop) | falls back to a normal download | no |

## NOT in scope
- Archiving or hiding per person (replaced by automatic sections)
- Undo after delete (it's permanent; download first instead)
- Removing other members (managers already can, elsewhere)

## Implementation tasks
- [x] T1 (P1) Migration 0008 (left_at, member checks, storage delete policy, transfer_ownership, rejoin). Test locally, then apply live with the user's OK.
- [x] T2 (P1) Your trips page: foldable sections, counts, remembered state, first-photo covers, ⋯ menu.
- [x] T3 (P1) Trip switcher sheet from the trip name on Today.
- [x] T4 (P1) deleteTrip action + delete screen (photo count, zip download, type-name check).
- [x] T5 (P1) leaveTrip action + leave screen (settle-first) + hide left members from new expense and settlement pickers.
- [x] T6 (P1) Hand-over screen + rpc.
- [x] T7 (P2) "📲 存入手機" after photo saves; "⬇️ 下載全部相片" in 回憶.
- [x] T8 (P2) Tests: section grouping by date, leave blocked with a balance, owner can't leave, delete needs the exact name. Plus tsc, eslint, vitest and browser checks in EN and 繁中.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | — | — |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | prototypes confirmed in chat |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **UNRESOLVED:** 0
- **VERDICT:** CEO CLEARED. The live database change needs the user's OK before it runs.
