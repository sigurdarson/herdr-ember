# Ember

A quiet, near-black layout for the [Herdr](https://herdr.dev) app, with a warm peach accent. Your workspaces and their agents sit in a list on the left, the terminal fills the middle, and the files and git changes for the current folder sit on the right.

![Ember](preview.png)

## What you get

**Left sidebar**
- A short menu at the top: **New workspace**, **New agent**, **Search** and **Commands**, each with its shortcut.
- **Workspaces:** every space with a coloured letter tile, and its tabs listed underneath. Each tab shows its agent's live status: a spinner while working, a **Needs you** badge when it's waiting on you, a green dot when done, a grey dot when idle. Beside it is how long it has been working, or when it last changed.
- Under the selected tab: its git branch, commits ahead and behind, and how many files have changed.
- A **N need you** button jumps to the next agent waiting on you. `cmd-[` and `cmd-]` visit waiting agents first.
- Hover a workspace to add a tab to it or fold it. Right-click a workspace or tab for Herdr's menus, double-click to rename, middle-click a tab to close it. The view button opens a menu to sort workspaces by manual order or recent activity, show or hide idle tabs, settled tabs and git details, and collapse or expand every workspace. A small dot on the button means the view differs from the default, and **Reset view** puts it back.
- Footer: open a folder as a new workspace, create a git worktree, pick a machine, help and settings.

**Centre**
- A title row with the sidebar toggle, the tab's name, its workspace, the git branch and a `···` menu. On the right: open the folder in Finder, a **Commit** button (shown when there are changes) that opens the Changes panel, and a button to bring the right panel back when it's hidden.
- A thin row of rounded tabs with status marks, a **+** for new tabs and agents, and split right / split down buttons. Scroll over it to switch tabs.
- A status row along the bottom: the machine, the branch (with ahead/behind and changed files), how many agents are running and working, and how many need you. The focused program and its folder sit on the right. Every item is clickable.

**Right panel**
- **Files** and **Changes** tabs.
- Changes shows `branch → main`, an **All changes +N −M** summary with a refresh button, and each changed file with its additions and deletions. Click a file to see its diff. When there's something to commit, a commit box appears (it stages everything and commits). A collapsible **Commits** list at the bottom shows the last 25 commits.

**Menus and search**
- Search (`cmd-p`) and the command palette (`cmd-shift-p`) open as compact popups: 8px padding and a 32px search field.
- Right-click menus, the new-tab menu and the machines list are drawn so Herdr's rounded popup border shows cleanly at every corner.

The footers of the sidebar, the centre and the right panel are all 36px, so they line up across the window.

## Install

Tested on Herdr 0.1.20 on macOS. Copy the files into your Herdr home, then switch to the layout:

```sh
git clone https://github.com/sigurdarson/herdr-ember && cd herdr-ember
cp layouts/ember.json layouts/ember.svg ~/.config/herdr-app/layouts/
cp themes/ember.json ~/.config/herdr-app/themes/
cp -R mods/ember* ~/.config/herdr-app/mods/
herdr-app do layout.switch '{"name":"ember"}'
```

Then add Ember's two shortcuts to `~/.config/herdr-app/keys.json` (they only apply while Ember is showing):

```json
"layout:ember": {
  "cmd-p": "mod.open:ember-picker",
  "cmd-shift-p": "mod.open:ember-palette"
}
```

Ember also appears in **Settings → Look**. `ctrl-shift-l` switches back to your previous layout, and deleting the copied files removes it. Your keys and settings aren't touched.

### What it runs

- `ember` runs `git status --porcelain=v2 --branch --untracked-files=all` in your workspaces' folders (every 10 seconds while the window is visible) to show branches and changed files. The folder button runs `open` (`xdg-open` on Linux).
- `ember-changes` reads with `git status`, `git diff`, `git branch`, `git rev-parse` and `git log`, and only writes when you press Commit (`git add -A`, then `git commit`).
- Nothing makes network requests or reads files outside your workspaces' folders.

## Customise

- **Colours:** edit `themes/ember.json`. Panels take their colours from `colors`, terminals from `ansi`.
- **Sizes:** the sidebar (272px), right panel (380px) and the bar heights are in `layouts/ember.json`. Drag the dividers to resize; Herdr remembers it.
- **Fonts:** the layout sets Geist for the interface and Geist Mono 13.5 for terminals, both shipped with Herdr. Change `ui_font`, `font` and `font_size` at the top of the layout.
- **Workspace colours:** right-click a workspace and choose a colour in Herdr's menu; Ember uses the same setting.

## More

[`RECIPE.md`](RECIPE.md) describes the layout region by region, how it behaves and how it's built, so an agent can rebuild it from scratch.

## License

[Apache-2.0](LICENSE), the same as Herdr. These mods are modified copies of ones shipped with [Herdr](https://github.com/herdrdev/herdr-app), and the top of each `main.js` says what changed: `ember-changes` (from `changes`), `ember-menu` (`menu`), `ember-new-menu` (`new-menu`), `ember-picker` (`picker`), `ember-machines` (`sheet-side`) and `ember-palette` (the built-in command palette). `mods/ember` is new; it reuses a few of Herdr's shipped icons from `mods/workspace-chrome/` and the shipped `worktree` and `sheet-pane` mods, which every Herdr install has.
