# Ember

A quiet, near-black window for Herdr with a warm peach accent (#e8a77a). A 272px sidebar lists workspaces with their tabs nested under them and live agent status on each tab. The centre column has a title row, a thin row of pill tabs, the terminal, and a status row. A 380px right panel switches between Files and a flat Changes view. The three bottom rows (sidebar footer, status row, Commits row) are all 36px and line up.

![Ember](preview.png)

## What you see

Left to right, on a `chrome` (#141414) window with 1px `border` (#242424) dividers between the three columns:

- **Sidebar, 272px (200 to 420), `chrome`.** Top to bottom:
  - Top block, 160px, `window_drag`. An empty 40px row leaves room for the macOS traffic lights. Then four 28px nav rows (13px text, 15px icons in `muted`, shortcut on the right in 11px `dim`): New workspace (`space.new`), New agent (opens `new-menu`), Search (`mod.open picker`), Commands (`app.palette`).
  - Workspaces list, with a 1px top hairline. A 34px heading: "Workspaces" in 12px `dim`, an optional "N need(s) you" pill (`blocked` on `blocked`+1f, 10.5px semibold), a view button (opens a 210px popup: sort by manual order or recent activity; show idle tabs, settled tabs, git details; collapse all, expand all; reset view; a 5px accent dot on the button when the view differs from the default) and a `+` (new workspace).
  - Each workspace: a 32px row with a 16px rounded letter tile in one of six strong colours (#c8653a, #7461e0, #3f74d9, #2f8f55, #c24f84, #1b8a7e; the colour chosen in Herdr's space menu wins, else one is picked from the space id), the name in 13px medium (`foreground` when active, `muted` otherwise), the machine name if remote, a count when folded. On hover: `+` (new tab here) and a fold chevron.
  - Each tab under it: a row with 8px padding, 7px radius, `selected` (#262626) background when it's the shown tab. A 14px status slot, the tab label in 13px, then on the right the age (11px `dim`) or a "Needs you" badge. The selected tab gets a second line: branch icon, branch name, ↑ahead ↓behind, and "N changed" in `blocked`. It only shows when the branch isn't main/master or there's something to report.
  - Footer, 36px, top hairline: 26px ghost buttons for open folder as workspace, new worktree, machines; help and settings on the right (settings has a 5px accent dot when an update is ready).
- **Centre column, `background` (#121212).** Top to bottom:
  - Title row, 40px, `window_drag`, bottom hairline: tab label (13px `foreground`), workspace name (13px `dim`), branch (11.5px `dim` with icon), a 22px `···` button. It starts with a 26px sidebar toggle (12px from the column edge; when the sidebar is hidden on macOS, its icon starts `(2 × traffic_lights[0] + 50) / zoom` from the window edge, so the gap after the green button equals the gap before the red one). On the right: a folder button (Finder), an outlined 26px "Commit" button with the changed count (only when something has changed), and a panel button when the right panel is hidden.
  - Tab strip, 36px, bottom hairline: 26px pills, 6px radius, max 220px. Active pill is `selected` with `foreground` text; others `muted` with `hover` background. Each starts with a status mark (or the program's icon when idle) and shows a close × when active or hovered. A `+` follows; split right and split down buttons sit on the right.
  - Terminal area: the active tab's panes, 1px gaps on a `border` background, a 1px `input` focus line, pane headers (shipped `sheet-pane`, 30px) only when split, veil 0.2. `terminal_padding` [8, 20].
  - Status row, 36px, top hairline, 12px `muted`: machine, branch (+ahead/behind, changed), "N agents" with "N working" in `working`, "N need(s) you" in `blocked`, separated by `dim` dots; the focused program and the folder (with `~` for home) on the right in `dim`.
- **Right panel, 380px (280 to 900), `chrome`.** A 40px header (`window_drag`, bottom hairline) with Files and Changes buttons (26px, 6px radius; the active one has `selected` fill and an `input` outline) and a hide-panel button on the right. Below it a stack of the shipped `files` mod (bare) and `ember-changes`.
  - `ember-changes`: a 34px row with branch icon, branch, → and the base branch (from `origin/HEAD`); a 30px "All changes +N −M · N files ⟳" row (only when there are changes; otherwise just "No uncommitted changes"); 30px file rows with a type icon tinted by status, file name, folder in 11px `dim`, `+N −N`, and a status square (plus/dot/minus); the picked file's diff in the terminal font; a commit box when there are changes; a 35px "› Commits" toggle (plus its 1px top border makes 36) that opens the last 25 commits (hash in `accent`, subject, age).

Colours (theme `ember`): background #121212, foreground #e6e6e6, chrome/canvas #141414, surface #181818, popover #1c1c1c, raised #232323, hover #1f1f1f, selected #262626, border #242424, input #333333, muted #a3a3a3, dim #737373, accent #e8a77a, solid #ececec. Status: working #e8a77a, blocked #e8c17a, done #7cc48a, idle #5c5c5c. ANSI: #2a2a2a #e5726f #7cc48a #e8c17a #7aa5e6 #b48ee6 #6cc4c4 #d4d4d4, brights #6b6b6b #ef8a87 #95d6a1 #f0d08f #95b9ef #c6a6ef #88d4d4 #f2f2f2.

Icon buttons are always square: 26×26 with a 15px icon (6px radius) in bars, headings and footers, and 22×22 with a 13px icon (5px radius) inside list rows and the Changes panel. They are `dim` and turn `foreground` on a `hover` fill. `common.js` exports the one helper, `iconButton`.

## How it behaves

- **Working:** a spinning ring (`working`) on the tab in the sidebar and the tab strip, with time since it started working. **Blocked:** a "Needs you" badge on the sidebar row, a `blocked` dot in the strip, counts in the heading pill and the status row. **Done:** a green dot. **Idle:** a grey dot, label in `muted`.
- Agent navigation order (`setAgentOrder`) is: agents that need you first, then sidebar order.
- **Sidebar:** click a workspace to show it, double-click to fold. Click a tab to show it (switching space if needed), double-click to rename, middle-click to close, right-click for the shipped `menu` (tab or space). Folds and view options live in shared state `ember.view` (`{sort, settled, idle, git, folded}`), so the sidebar and its view menu stay in sync and survive restarts. The tab being shown always stays visible, whatever the filters.
- **Tab strip:** click selects, double-click renames, middle-click closes, right-click opens the tab menu, the wheel steps through tabs.
- **Panels:** Files/Changes run `layout.select {stack: "panel-body"}` and `layout.show {id: "panel"}`; hide runs `layout.hide`. Commit and the branch item in the status row open Changes.
- Git status refreshes every 10 s in the sidebar and every 5 s for the title and status rows, only while the window is visible, through one cache shared by all copies.

## Built from

- Layout `ember`, root row: `theme` ember, `ui_font` Geist, `font` Geist Mono 13.5, `titlebar` none, `traffic_lights` [14, 14], `background` chrome, divider 1px `border` (hover `input`, active `accent`).
  - `sidebar` column 272px: `side-top` 160px, `side-list`, `side-foot` 36px — all `ember` with props `{part: "side-top" | "side-list" | "side-foot"}`.
  - `work` column (not resizable): `title` 40px, `tabs` 36px, `main` (`{tab: "active", pane: {...}}`), `status` 36px — `ember` with parts `title`, `tabs`, `status`.
  - `panel` column 380px: `panel-head` 40px (`ember`, part `panel-head`), `panel-body` stack of `files` (`{bare: true}`) and `changes` (`ember-changes`).
- Mod `ember`: `main.js` picks a part; `side.js` (sidebar parts), `bar.js` (title, tabs, status, panel head), `view.js` (view options and the view menu), `common.js` (labels, dates, status marks, letter tiles, shortcuts, shared git cache), `icons/` (stroke icons, 24px grid, 1.5 stroke).
- Mod `ember-changes`: a modified copy of the shipped `changes` mod.
- Popups: `ember-menu` (tab, space and terminal right-click; the layout's `terminal_menu`), `ember-new-menu`, `ember-machines` (machines list) and `ember-picker` / `ember-palette` (search and commands, bound in `keys.json` under `layout:ember`). All are copies of shipped mods whose root no longer paints `.bg(t.popover)`: Herdr's popup frame already fills with `popover`, and a square fill on top hides the frame's rounded border at the corners. The picker and palette also use 8px padding, a 6px gap and a 32px search field.
- Herdr functions: `spaces`, `agents`, `panes`, `focused`, `layout`, `theme`, `keys`, `window`, `updates`, `shared`, `home`, `exec`, `pickFolder`, `openOverlay`, `setAgentOrder`, `run` with `space.*`, `tab.*`, `pane.*`, `layout.*`, `agent.next`, `mod.open`, `app.palette`, `app.settings`, `app.help`.
- Shipped things it relies on: mods `worktree`, `sheet-pane` (pane headers), `files`; icons in `mods/workspace-chrome/`.

## Watch out

- A popup mod must not paint its own square background: it covers the rounded corners of Herdr's popup frame.
- There's no group-hover in gpui-kit here: hover buttons on workspace rows use `on_hover` state.
- `on_click` handlers that open overlays from a `window_drag` block must stop the mouse-down (`on_mouse_down("left", cx => cx.stop_propagation())`), or the press drags the window.
- New, untracked files show `+0 −0` in the list until you open one (that's when its lines are counted), as in Herdr's shipped Changes panel.
- The commit box commits everything (`git add -A`); there's no staging.
- The Changes panel follows the focused pane's folder, not the selected sidebar row.
- If a mod name clashes with yours, rename the folder, the layout's `mod` references and the `mods/<name>/` asset paths inside.

## Done when

- `herdr-app check mods/ember` and `herdr-app check mods/ember-changes` pass, and `herdr-app status` lists no errors after `layout.switch {name: "ember"}`.
- The sidebar shows the four nav rows, workspaces with letter tiles and their tabs, and a working agent's tab spins.
- The sidebar footer, status row and Commits row are level at the bottom of the window.
- In a git repo with changes, the title row shows the branch and a Commit count, the status row shows "N changed", and Changes lists the files with counts; clicking one shows its diff.
- Files and Changes switch the right panel; the hide button hides it and the title row's panel button brings it back.
