# Ember

A calm place to run many coding agents at once, built on the [Herdr](https://herdr.dev) app.

Ember treats every task as its own branch. Start one and an agent gets a fresh git worktree to work in, so several agents can work on the same repo side by side without touching each other's files. A Git panel follows each branch from first commit to merged pull request, and when something needs doing, such as committing, opening the PR or fixing a failing check, one button asks the agent to do it the way your repository expects.

The look comes second: near-black and quiet, with one warm ember accent that only shows up where your attention is needed.

![Ember](preview.png)

## The workflow

1. **Bring in a project.** **New project** (`cmd-n`) clones one of your GitHub repos, including your organisations', into `~/Documents/Development` or anywhere you choose. You can also open a local folder. Each repo becomes a project in the sidebar.
2. **Start a task.** Press `+` on a project and pick an agent. Ember creates a worktree with a city name and its own branch (`<your-github-login>/lisbon`), puts it under the project and starts the agent there. Start as many as you like; each one works in its own checkout.
3. **Keep an eye on things.** The sidebar shows every project with its worktrees under it. Each worktree carries small icons for its tabs: a pulsing dot while an agent works, yellow when it needs you, green when it's done. Click one to jump to that tab. Search (`cmd-p`) finds any project, branch or agent the same way.
4. **Ship it through the Git panel.** The panel's status bar takes the colour of where the branch stands, and offers the next step:
   - **Ember**: work only on your machine. **Commit & push**, or **Push**.
   - **Grey**: pushed, a draft, or waiting for review. **Create PR**.
   - **Blue**: checks are running.
   - **Red**: checks failing, conflicts or changes requested. **Fix checks**, **Resolve conflicts** or **Address review**.
   - **Green**: ready to merge.
   - **Purple**: merged. **Archive** removes the worktree.

   These buttons don't run git themselves. They ask the agent working in that worktree, and each request tells it to follow the repository's own rules: contributing guides, `AGENTS.md` or `CLAUDE.md`, commit and PR title style, hooks (never `--no-verify`), and the checks CI runs. Strict CI passes the first time more often. If no agent is running there, one is started with the request.
5. **Get a second opinion.** **Review** opens a fresh agent in a new tab, with the agent and model of your choice. Its first message is the review request plus the guidelines in [`mods/ember-review/guidelines.md`](mods/ember-review/guidelines.md). It reads the diff and the pull request but changes nothing. Edit that file to review your way.

## The look

Ember is dark and calm by design. Surfaces are near-black (`#121212` to `#262626`) with hairline borders, so the terminal is the brightest thing on screen. Colour is kept for meaning: the warm peach accent for what's yours and in progress, yellow for "needs you", green for done, and the Git panel's state colours. Type is Geist for the interface and Geist Mono for terminals.

The window has three columns: projects on the left, the agent in the middle with a thin tab strip above and a status row below, and files and git on the right. The three footers share one height, so the bottom edge reads as a single line. Icon buttons are square, popups keep Herdr's rounded border at every corner, and nothing moves unless an agent is working.

## Details

**Sidebar.** New project, New agent, Search and Commands at the top, each with its shortcut. Projects show a coloured letter tile and a curved tree line down to their main checkout and worktrees. Click a project to fold it; hover it for `+` (new worktree). Right-click a worktree for Herdr's menu. Folders that aren't git repos are a single row. The view button sorts by manual order or recent activity, hides idle or settled tabs, and folds everything; **Reset view** puts it back.

**Centre.** A title row with the sidebar toggle, the tab, its workspace, the branch and a `···` menu. Rounded tabs with status marks, a `+` for new tabs and agents, and split buttons. A status row with the machine, the branch (ahead/behind, changed files), agents running and waiting, and the focused program and folder. Every item is clickable.

**Right panel.** **Files**, and **Git** with a dot in the branch's state colour. Below the status bar: `branch → base`, an **All changes +N −M** summary, each changed file with its diff on click, a commit box when there is something to commit, and the branch's commits. `#N ↗` opens the pull request. Pull-request states need the GitHub CLI (`gh`) signed in; without it you still get local state. The requests the buttons send are at the top of `mods/ember-changes/main.js` (`ASKS`).

## Install

Tested on Herdr 0.1.20 on macOS. Copy the files into your Herdr home, then switch to the layout:

```sh
git clone https://github.com/sigurdarson/herdr-ember && cd herdr-ember
cp layouts/ember.json layouts/ember.svg ~/.config/herdr-app/layouts/
cp themes/ember.json ~/.config/herdr-app/themes/
cp -R mods/ember* ~/.config/herdr-app/mods/
herdr-app do layout.switch '{"name":"ember"}'
```

Then add Ember's three shortcuts to `~/.config/herdr-app/keys.json` (they only apply while Ember is showing):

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
