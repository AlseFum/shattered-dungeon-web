# Derived nine-patch crops

These PNGs are cropped from the pinned upstream assets
`public/assets/interfaces/chrome.png`, `toolbar.png` and `menu_button.png` (Shattered Pixel Dungeon, pinned at
`57a4e06a4caf162446d1c28caa7983f0493fecf0`) so the UI can use the exact
sub-rects that upstream `Chrome.get(...)` selects. The three `toolbar-slot-*`
caps are fixed-size toolbar art, so they are used edge-to-edge as 2x
backgrounds (40/36/38x48) instead of nine-patches.

| File | Upstream rect | Chrome.Type | Slice |
|---|---|---|---|
| `window.png` | `(0, 0, 20, 20)` | `WINDOW` | 6 |
| `window-silver.png` | `(86, 0, 22, 22)` | `WINDOW_SILVER` | 7 |
| `tab-set.png` | `(64, 0, 20, 20)` | `TAB_SET` | 6 |
| `button-grey.png` | `(38, 6, 6, 6)` | `GREY_BUTTON` | 2 |
| `button-red.png` | `(38, 0, 6, 6)` | `RED_BUTTON` | 2 |
| `toast.png` | `(20, 0, 9, 9)` | `TOAST` | 4 |
| `toast-tr.png` | `(20, 9, 9, 9)` | `TOAST_TR` (`GREY_BUTTON_TR`) | 4 |
| `tab-selected.png` | `(65, 22, 8, 13)` | `TAB_SELECTED` | 3 7 3 5 |
| `tab-unselected.png` | `(75, 22, 8, 13)` | `TAB_UNSELECTED` | 3 7 3 5 |
| `scroll.png` | `(32, 32, 32, 32)` | `SCROLL` | 5 11 5 11 |
| `toolbar-tool.png` | `toolbar.png (0, 0, 24, 26)` | `Toolbar.Tool` (inventory frame) | 3 |
| `toolbar-slot.png` | `toolbar.png (64, 0, 22, 24)` | `Toolbar.QuickslotTool` frame | 3 |
| `toolbar-slot-first.png` | `toolbar.png (86, 0, 20, 24)` | joined `QuickslotTool` left cap | none (fixed pixel) |
| `toolbar-slot-mid.png` | `toolbar.png (88, 0, 18, 24)` | joined `QuickslotTool` middle | none (fixed pixel) |
| `toolbar-slot-last.png` | `toolbar.png (106, 0, 19, 24)` | joined `QuickslotTool` right cap | none (fixed pixel) |
| `menu-button.png` | `menu_button.png (17, 2, 12, 11)` | `MenuPane.MenuButton` icon | none (fixed pixel) |

Slice values are the `NinePatch` left/top/right/bottom numbers from
`Chrome.java`, not CSS order guesses. A tabbed window body uses `tab-set.png`
with its tab row hung off the bottom frame (`WndTabbed.layoutTabs`).

They are derived, unmodified pixel copies, not new artwork. Pixel Dungeon ©
2012–2015 Oleg Dolya; Shattered Pixel Dungeon © 2014–2026 Evan Debenham;
GPL-3.0-or-later. The original `chrome.png` remains the audited source asset.