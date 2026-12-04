# Ember

A quiet, near-black layout for the [Herdr](https://herdr.dev) app, with a warm peach accent. Your workspaces and their agents sit in a list on the left, the terminal fills the middle, and the files and git changes for the current folder sit on the right.

![Ember](preview.png)

## How you work in it

- **Projects.** Each git repo is a project in the sidebar. Press **New project** (`cmd-n`, or the `+` next to Workspaces) to clone a GitHub repo — paste a URL or pick one of your recent repos, including your organisations' — into `~/Documents/Development` (or anywhere you choose), open a local folder, or start in your home folder.
- **Worktrees.** Press `+` on a project to start a new task: pick an agent, and Ember creates a git worktree with a city name and its own branch (`<your-github-login>/lisbon`), opens it as a workspace under the project, and starts the agent there. Every task gets its own checkout, so agents never step on each other. Worktrees go where Herdr keeps them (`~/.herdr/worktrees/<repo>/<branch>`, or `worktrees.directory` in Herdr's `settings.json`).
- **Review.** When a branch has commits its base doesn't, or an open pull request, the Git panel shows a **Review** button. It opens a new tab with a fresh agent whose first message is the review request plus the full guidelines from [`mods/ember-review/guidelines.md`](mods/ember-review/guidelines.md) — edit that file to change how reviews are done. It asks which agent to use (and the model for Claude Code) and remembers your pick. It isn't offered while you're looking at a Review tab.
- **Tabs.** Inside a worktree, `+` in the tab strip adds another agent or terminal tab in the same checkout.

## What you get

**Left sidebar**
- A short menu at the top: **New project**, **New agent**, **Search** and **Commands**, each with its shortcut.
- **Workspaces**, grouped as project › worktrees: each repo with a coloured letter tile and a tree line down to its main checkout and worktrees (branch or city name). Folders that aren't git repos are a single row. Tabs live in the tab strip; instead of listing them, every row shows up to two small tab icons (the ones that need you or are working first, then "+N") with their status (a pulsing dot while working, yellow when it needs you, green when done). Click an icon to jump straight to that tab, even in another worktree. Each tab shows its agent's live status: a spinner while working, a **Needs you** badge when it's waiting on you, a green dot when done, a grey dot when idle. Beside it is how long it has been working, or when it last changed.
- A **N need you** button jumps to the next agent waiting on you. `cmd-[` and `cmd-]` visit waiting agents first.
- Click a project to expand or collapse it, and hover it for `+` (new worktree). Right-click a workspace or tab for Herdr's menus, double-click to rename, middle-click a tab to close it. The view button opens a menu to sort workspaces by manual order or recent activity, show or hide idle tabs and settled tabs, and collapse or expand every workspace. A small dot on the button means the view differs from the default, and **Reset view** puts it back.
- Footer: open a folder as a new workspace, create a git worktree, pick a machine, help and settings.

**Centre**
- A title row with the sidebar toggle, the tab's name, its workspace, the git branch and a `···` menu. On the right: open the folder in Finder, and a button to bring the right panel back when it's hidden.
- A thin row of rounded tabs with status marks, a **+** for new tabs and agents, and split right / split down buttons. Scroll over it to switch tabs.
- A status row along the bottom: the machine, the branch (with ahead/behind and changed files), how many agents are running and working, and how many need you. The focused program and its folder sit on the right. Every item is clickable.

**Right panel**
- **Files** and **Git** tabs. The Git tab carries a coloured dot with the branch's state.
- Git opens with a status bar coloured like the branch's state, with what you can do about it:
  - **Ember** — work that's only on your machine: "Uncommitted changes" with **Commit & push**, or "Not pushed" / "N to push" with **Push**.
  - **Grey** — "Pushed" with **Create PR**; or a draft, or a PR waiting for review.
  - **Blue** — the pull request's checks are running.
  - **Green** — "Ready to merge".
  - **Red** — checks failing (**Fix checks**), merge conflicts (**Resolve conflicts**), or changes requested (**Address review**).
  - **Purple** — "Merged", with **Archive** for a worktree (removes the checkout and its workspace through Herdr's worktree dialog).
  - With a pull request, `#N ↗` opens it on GitHub. **Review** sits here too whenever there's something to review.
  - **Commit & push**, **Push**, **Create PR**, **Fix checks**, **Resolve conflicts** and **Address review** don't run git themselves: they ask the agent working in that worktree. Each request tells it to follow the repository's own rules (CONTRIBUTING.md, AGENTS.md or CLAUDE.md, the style of recent commits and PRs, commitlint or pre-commit hooks — never `--no-verify`) and to run the checks CI runs before pushing, so strict CI passes. Create PR asks for `gh pr create` from the terminal using the repo's PR template and title style, never the browser form. Fix checks points the agent at the failed runs (`gh pr checks`, `gh run view --log-failed`) and asks it to fix the cause rather than skip a check; Address review points it at the review comments and asks what it changed for each. If no agent is running there, one is started with the request. The wording lives at the top of `mods/ember-changes/main.js` (`ASKS`) if you want to change it.
- Below it: `branch → main`, an **All changes +N −M** summary with a refresh button, and each changed file with its additions and deletions. Click a file to see its diff. When there's something to commit, a commit box appears (it stages everything and commits). A collapsible **Commits** list at the bottom shows the last 25 commits.
- Pull-request states need the GitHub CLI (`gh`) signed in; without it, the bar still shows local state (uncommitted, not pushed, pushed).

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
  "cmd-shift-p": "mod.open:ember-palette",
  "cmd-n": "mod.open:ember-new"
}
```

Ember also appears in **Settings → Look**. `ctrl-shift-l` switches back to your previous layout, and deleting the copied files removes it. Your keys and settings aren't touched.

### What it runs

- `ember` runs `git status --porcelain=v2 --branch --untracked-files=all` in your workspaces' folders (every 10 seconds while the window is visible) to show branches and changed files. The folder button runs `open` (`xdg-open` on Linux).
- `ember-new` lists your repos with `gh api user/repos` (GitHub CLI; a network request to GitHub) and clones with `gh repo clone` or `git clone`. `ember-worktree` asks `gh api user` once for your login (for branch names) and lists branches with `git for-each-ref`; Herdr's own `worktree` mod then runs `git worktree add`.
- `ember-changes` also asks git where the branch stands (`git rev-list` against its upstream and base) and GitHub about its pull request (`gh pr view`, a network call) at most once a minute while the panel is in use, or straight after you commit. The bar's Commit & push, Push and Create PR buttons send a request to the worktree's agent (`hc send`) rather than running git themselves. `ember-review` asks for the branch, base and PR when you start a review, then opens the agent in a new tab with a one-line task.
- `ember-changes` reads with `git status`, `git diff`, `git branch`, `git rev-parse` and `git log`, and only writes when you press Commit (`git add -A`, then `git commit`).
- Apart from `gh` talking to GitHub (New project, your first worktree, and the pull-request status in the Git panel), nothing makes network requests or reads files outside your workspaces' folders.

## Customise

- **Colours:** edit `themes/ember.json`. Panels take their colours from `colors`, terminals from `ansi`.
- **Sizes:** the sidebar (272px), right panel (380px) and the bar heights are in `layouts/ember.json`. Drag the dividers to resize; Herdr remembers it.
- **Fonts:** the layout sets Geist for the interface and Geist Mono 13.5 for terminals, both shipped with Herdr. Change `ui_font`, `font` and `font_size` at the top of the layout.
- **Workspace colours:** right-click a workspace and choose a colour in Herdr's menu; Ember uses the same setting.

## More

[`RECIPE.md`](RECIPE.md) describes the layout region by region, how it behaves and how it's built, so an agent can rebuild it from scratch.

## License

[Apache-2.0](LICENSE), the same as Herdr. These mods are modified copies of ones shipped with [Herdr](https://github.com/herdrdev/herdr-app), and the top of each `main.js` says what changed: `ember-changes` (from `changes`), `ember-menu` (`menu`), `ember-new-menu` (`new-menu`), `ember-picker` (`picker`), `ember-machines` (`sheet-side`) and `ember-palette` (the built-in command palette). `mods/ember`, `mods/ember-worktree`, `mods/ember-new` and `mods/ember-review` are new (the review guidelines are adapted from a common open review prompt); it reuses a few of Herdr's shipped icons from `mods/workspace-chrome/` and the shipped `worktree` and `sheet-pane` mods, which every Herdr install has.
