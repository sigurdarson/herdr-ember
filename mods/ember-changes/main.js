// Modified copy of Herdr's shipped `changes` mod (Apache-2.0, https://github.com/herdrdev/herdr-app).
// Changes: flat Ember styling; branch -> base row; "All changes" summary with refresh; file rows with
// type icon and +/- counts; diff shown only for the picked file; commit box only when there are changes;
// collapsible Commits list (git log -n 25).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list } from "gpui-base";
import { spaces, panes, focused, exec, hc, knownAgents, readTextFile, run, watchFolder, theme, settings, window, props, openOverlay, setShared, shared } from "herdr";

// What the Git bar's buttons ask the worktree's agent. Repos differ (commit styles, PR templates,
// strict CI), so the agent is told to find and follow this repo's own rules rather than guess.
const RULES = "Follow this repository's own conventions: read CONTRIBUTING.md, AGENTS.md or CLAUDE.md and the docs they point to, match the style of recent history (git log), and respect any commitlint, husky, lefthook or pre-commit setup — never bypass hooks with --no-verify.";
const CHECKS = "Before pushing, run the checks CI will run (look in .github/workflows and the project's scripts: lint, format, typecheck, tests, build) and fix any failures, so CI passes.";
export const ASKS = {
  commit: (b) => `Commit the current changes on ${b.branch} and push them. ${RULES} Write the commit message in this repo's style (for example Conventional Commits if that's what it uses), and split unrelated changes into separate commits. ${CHECKS} Then push, setting the upstream if the branch has none.`,
  push: (b) => `Push ${b.branch} to origin, setting the upstream if it has none. ${CHECKS} ${RULES}`,
  // For a pull request in trouble: failing checks, conflicts, or changes requested.
  fix: (b) => `The CI checks on pull request #${b.pr} (${b.branch}) are failing. Find out why: list them with \`gh pr checks ${b.pr}\`, then read the failed jobs' logs with \`gh run view <run-id> --log-failed\`. Fix the cause (not the symptom; don't skip or disable checks), run the same checks locally until they pass, then commit and push. ${RULES}`,
  conflicts: (b) => `Pull request #${b.pr} (${b.branch}) has merge conflicts with ${b.base}. Bring ${b.base} into this branch the way this repo prefers (merge or rebase), and resolve every conflict carefully, keeping both sides' intent. ${CHECKS} Then push (if you rebased, push with --force-with-lease). ${RULES}`,
  comments: (b) => `Reviewers requested changes on pull request #${b.pr} (${b.branch}). Read the review and its comments (\`gh pr view ${b.pr} --comments\`, and inline ones with \`gh api repos/{owner}/{repo}/pulls/${b.pr}/comments\`), and address each one. ${CHECKS} Then commit and push, and tell me briefly what you changed for each comment. ${RULES}`,
  pr: (b) => `Create a pull request for ${b.branch} into ${b.base} from the terminal with \`gh pr create --base ${b.base} --title ... --body ...\` — don't use --web or open a browser. ${RULES} Use the repo's pull request template if there is one (.github/pull_request_template.md or .github/PULL_REQUEST_TEMPLATE/) and fill in every section; match the title style of recently merged PRs (gh pr list --state merged --limit 10) and any title rules CI enforces. Make sure the branch is pushed first. ${CHECKS} Reply with the PR's URL.`,
};

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie):
// the folder watch would see it, and every refresh would start the next one.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const countLines = (text) => text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;
const wideGlyph = /[\p{Ideographic}\p{Emoji_Presentation}\p{Extended_Pictographic}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6]/gu;

// Keep room for spacing marks and give wide glyphs at least two columns.
function displayColumns(text) {
  let columns = text.length;
  for (const glyph of text.match(wideGlyph) ?? []) {
    if (glyph.length === 1) columns++;
  }
  return columns;
}

// The diff was laid out for 11px text: 20px rows, 7px characters.
const rowHeight = size => Math.ceil(size * 1.8), charWidth = size => size * 0.64;

// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));

// Numbers each diff line once, so a frame only draws the rows on screen.
function diffRows(lines) {
  let old = 0, next = 0;
  return lines.map((line) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

export default class Changes extends View {
  init(_props, cx) {
    this.files = []; this.rows = []; this.longest = 0; this.gutterChars = 4; this.message = ""; this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Commit message" });
    this.input.on("change", (_e, cx) => {
      const hadMessage = Boolean(this.message.trim());
      this.message = this.input.value();
      if (hadMessage !== Boolean(this.message.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.commit(cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.refresh(cx);
    cx.timer.every(500, cx => this.refreshIfDue(cx));
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading || this.busy) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  // One visit to a folder: results from an earlier visit to the same folder are stale too.
  current(context) {
    return this.context === context && key() === context.key;
  }

  refresh(cx, force = false) {
    const { cwd, on } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      this.context?.watch?.pending?.cancel();
      this.context = { key: next, on, dirtyAt: 0 }; this.root = null; this.files = []; this.open = null;
      this.setLines([]); this.message = ""; this.input.set_value(""); this.error = null; this.note = null; this.closed = false; this.limited = false;
      this.loading = false; this.branch = this.base = null; this.commits = [];
    }
    // A load left behind in another folder (a slow git, a read that never ends) must not hold this one.
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading || this.busy) return;
    if (force || (context.catchUp && !context.dirtyAt)) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: force || visiting || context.catchUp,
      allowInactive: force || visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
        if (!this.current(context)) return;
        if (top.code !== 0) { this.root = null; this.files = []; this.setLines([]); this.open = null; this.error = "Not a git repository"; this.branch = this.base = null; this.commits = []; return; }
        const root = top.stdout.trim(), git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
        this.watch(root, context, cx);
        const scan = await repoStatus(root, on, request, cx, () => this.context === context);
        if (!scan || !this.current(context)) return;
        const { status, started, pollAt, watchAt } = scan;
        context.lastStatus = started;
        context.pollAt = pollAt;
        context.watchAt = watchAt;
        // A failed scan still answers the edit that asked for it: retrying at once would spin.
        if (context.dirtyAt <= started) context.dirtyAt = 0;
        if (scan.error) throw scan.error;
        if (status.code !== 0) throw new Error(status.stderr);
        if (request.urgent && request.after > started) context.catchUp = true;
        const entries = status.stdout.split("\0").filter(Boolean), shown = entries.slice(0, 1000);
        const tracked = shown.some(entry => !entry.startsWith("??"));
        const hasHead = tracked && (await git(["rev-parse", "--verify", "HEAD"])).code === 0;
        const stats = {};
        const results = !tracked ? [] : hasHead ? [await git(["diff", "HEAD", "--numstat", "-z", "--no-renames"])] : [await git(["diff", "--cached", "--numstat", "-z", "--no-renames"]), await git(["diff", "--numstat", "-z", "--no-renames"])];
        for (const result of results) {
          if (result.code !== 0) throw new Error(result.stderr);
          for (const entry of result.stdout.split("\0")) {
            const [a, d, ...parts] = entry.split("\t");
            if (!parts.length) continue;
            const path = parts.join("\t"), old = stats[path] ?? { add: 0, del: 0 };
            stats[path] = { add: old.add + (Number(a) || 0), del: old.del + (Number(d) || 0), binary: a === "-" };
          }
        }
        const files = [];
        for (const entry of shown) {
          const xy = entry.slice(0, 2), path = entry.slice(3), fresh = xy === "??";
          const conflict = xy.includes("U") || xy === "AA" || xy === "DD";
          const s = conflict ? "U" : xy.includes("D") ? "D" : fresh || xy.includes("A") ? "A" : "M";
          const stat = stats[path] ?? { add: 0, del: 0 };
          files.push({ path, status: s, fresh, ...stat });
        }
        const [head, base, log] = await Promise.all([
          git(["branch", "--show-current"]),
          git(["rev-parse", "--abbrev-ref", "origin/HEAD"]),
          git(["log", "-n", "25", "--format=%h%x09%s%x09%cr"]),
        ]);
        if (!this.current(context)) return;
        this.branch = head.code === 0 ? head.stdout.trim() || "detached" : null;
        this.base = base.code === 0 ? base.stdout.trim().replace(/^origin\//, "") : null;
        this.commits = log.code === 0 ? log.stdout.split("\n").filter(Boolean).map(l => { const [hash, subject, age] = l.split("\t"); return { hash, subject, age }; }) : [];
        // Where this branch stands: pushed or not, ahead of its base, and its pull request.
        const [sync, ahead] = await Promise.all([
          git(["rev-list", "--left-right", "--count", "@{u}...HEAD"]),
          this.base ? git(["rev-list", "--count", `origin/${this.base}..HEAD`]) : Promise.resolve({ code: 1 }),
        ]);
        if (!this.current(context)) return;
        const [behindUp, aheadUp] = sync.code === 0 ? sync.stdout.trim().split(/\s+/).map(Number) : [0, 0];
        this.sync = { upstream: sync.code === 0, ahead: aheadUp || 0, behind: behindUp || 0, aheadBase: ahead.code === 0 ? Number(ahead.stdout.trim()) || 0 : 0 };
        await this.loadPr(root, on, this.branch, context, force);
        if (!this.current(context)) return;
        this.root = root; this.on = on; this.hasHead = hasHead; this.files = files; this.limited = entries.length > 1000; this.error = null;
        if (this.open && !files.some((f) => f.path === this.open)) { this.open = null; this.setLines([]); }
        // The first file's diff shows until you pick another.
        if (!this.open && !this.closed && files.length) this.open = files[0].path;
        if (this.open) {
          try { await this.load(this.open, context); }
          catch { if (this.current(context)) this.setLines(["Cannot preview this diff (too large or unreadable)"]); }
        }
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  async load(path, context) {
    const file = this.files.find((f) => f.path === path), root = this.root, on = this.on;
    if (!file) return;
    let lines;
    if (file.fresh || (!this.hasHead && file.status === "A")) {
      const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
      if (text === null) lines = ["Cannot preview this file (binary, too large, or unreadable)"];
      else if (text.includes("\0")) lines = ["Binary file · no text diff"];
      else {
        file.add = countLines(text);
        lines = [`@@ -0,0 +1,${file.add} @@`, ...text.slice(0, 400000).replace(/\n$/, "").split("\n").slice(0, 1500).map(l => `+${l}`)];
      }
    } else {
      const r = await exec("git", [...READ, "diff", ...(this.hasHead ? ["HEAD"] : []), "--no-ext-diff", "--no-textconv", "--no-color", "--", path], { cwd: root, on });
      if (r.code !== 0) throw new Error(r.stderr);
      const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
      lines = first < 0 ? [file.binary ? "Binary file changed" : "No text diff available"] : all.slice(first);
    }
    if (this.current(context) && this.open === path) this.setLines(lines.slice(0, 1500).map(line => line.length > 4000 ? line.slice(0, 4000) + "… (line truncated)" : line));
  }

  setLines(lines) {
    this.rows = diffRows(lines);
    this.longest = Math.max(0, ...this.rows.map(row => displayColumns(row.text)));
    this.gutterChars = Math.max(4, String(Math.max(0, ...this.rows.map(row => row.number ?? 0))).length);
  }

  pick(path, cx) {
    this.open = this.open === path ? null : path; this.setLines([]); this.note = null;
    this.closed = !this.open;
    const context = this.context;
    if (this.open) cx.spawn(async (cx) => {
      try { await this.load(path, context); }
      catch (e) { if (this.current(context) && this.open === path) this.note = `Cannot preview this diff (too large or unreadable): ${e}`; }
      cx.notify();
    });
    cx.notify();
  }

  // The branch's pull request, from GitHub via gh (a network call): at most once a minute per branch,
  // or at once after Push / Create PR / Commit. No gh, no remote, or no PR: null.
  async loadPr(root, on, branch, context, force) {
    const cache = this.prCache ??= new Map();
    const k = JSON.stringify([on, root, branch]);
    const hit = cache.get(k);
    if (hit && !force && Date.now() - hit.at < 60000) { if (this.current(context)) this.pr = hit.pr; return; }
    let pr = null;
    if (branch && branch !== "detached") {
      try {
        const r = await exec("gh", ["pr", "view", "--json", "number,url,state,isDraft,mergeStateStatus,reviewDecision,statusCheckRollup,baseRefName"], { cwd: root, on, timeout: 12000 });
        if (r.code === 0) {
          const p = JSON.parse(r.stdout);
          // A check can run more than once on the same commit (a re-run, or a newer run that cancelled
          // the older one): only each check's latest run counts.
          const latest = new Map();
          for (const c of p.statusCheckRollup ?? []) {
            const name = `${c.workflowName ?? ""}/${c.name ?? c.context ?? ""}`;
            const at = c.completedAt || c.startedAt || c.createdAt || "";
            const prev = latest.get(name);
            if (!prev || at >= prev.at) latest.set(name, { at, result: (c.conclusion || c.state || "PENDING").toUpperCase() });
          }
          const checks = [...latest.values()].map(c => c.result);
          pr = { number: p.number, url: p.url, state: p.state, base: p.baseRefName, draft: p.isDraft, merge: p.mergeStateStatus, review: p.reviewDecision,
            // GitHub's own verdict wins: a CLEAN PR is mergeable with its required checks passing.
            failing: p.mergeStateStatus !== "CLEAN" && checks.some(c => ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(c)),
            pending: checks.some(c => ["PENDING", "IN_PROGRESS", "QUEUED", "EXPECTED", "WAITING", "REQUESTED"].includes(c)) };
        }
      } catch {}
    }
    cache.set(k, { at: Date.now(), pr });
    if (this.current(context)) this.pr = pr;
  }

  // One line on where this branch stands, its colour, and what you can do about it.
  state(t) {
    if (!this.root || !this.branch) return null;
    const s = this.sync ?? { upstream: false, ahead: 0, behind: 0, aheadBase: 0 }, pr = this.pr;
    const dirty = this.files.length > 0;
    const unpushed = s.upstream ? s.ahead > 0 : s.aheadBase > 0;
    const purple = t.ansi5, green = t.done, ember = t.accent, red = t.ansi1, blue = t.ansi4, grey = t.muted;
    if (pr?.state === "MERGED") return { tone: "merged", color: purple, label: "Merged", actions: ["archive"] };
    if (pr?.state === "CLOSED") return { tone: "closed", color: grey, label: "Closed", actions: [] };
    if (pr) {
      const review = ["review"];
      if (dirty) return { tone: "local", color: ember, label: "Uncommitted changes", actions: ["commit", ...review] };
      if (unpushed) return { tone: "local", color: ember, label: `${s.ahead || s.aheadBase} to push`, actions: ["push", ...review] };
      if (pr.draft) return { tone: "draft", color: grey, label: "Draft", actions: review };
      if (pr.merge === "DIRTY") return { tone: "bad", color: red, label: "Conflicts", actions: ["conflicts", ...review] };
      if (pr.failing) return { tone: "bad", color: red, label: "Checks failing", actions: ["fix", ...review] };
      if (pr.review === "CHANGES_REQUESTED") return { tone: "bad", color: red, label: "Changes requested", actions: ["comments", ...review] };
      if (pr.pending) return { tone: "running", color: blue, label: "Checks running", actions: review };
      if (pr.merge === "BEHIND") return { tone: "local", color: ember, label: "Behind base", actions: review };
      if (pr.merge === "BLOCKED") return { tone: "draft", color: grey, label: pr.review === "REVIEW_REQUIRED" ? "Waiting for review" : "Blocked", actions: review };
      return { tone: "ready", color: green, label: "Ready to merge", actions: review };
    }
    if (dirty) return { tone: "local", color: ember, label: "Uncommitted changes", actions: ["commit", ...(s.aheadBase > 0 ? ["review"] : [])] };
    if (unpushed) return { tone: "local", color: ember, label: s.upstream ? `${s.ahead} to push` : "Not pushed", actions: ["push", "review"] };
    if (s.aheadBase > 0) return { tone: "pushed", color: grey, label: "Pushed", actions: ["pr", "review"] };
    return null;
  }

  // The bar's buttons ask this worktree's agent to do the git work: the one in the shown tab if it
  // has one, else another agent in the workspace, else a new agent tab with the request.
  ask(cx, label, message) {
    const space = spaces().find(s => s.active);
    if (!space || this.busy) return;
    const ps = panes();
    const tabs = new Set(space.tabs.map(c => c.id));
    const shownTab = space.tabs.find(c => c.active)?.id;
    const agentsHere = ps.filter(p => tabs.has(p.tab) && p.terminal && p.program?.agent);
    const target = agentsHere.find(p => p.tab === shownTab && p.focused) ?? agentsHere.find(p => p.tab === shownTab) ?? agentsHere[0];
    this.busy = label; this.note = null; cx.notify();
    cx.spawn(async cx => {
      try {
        if (target) {
          const r = await hc(["send", target.terminal, message]);
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || "couldn't reach the agent");
          if (target.tab !== shownTab) run("tab.select", { id: target.tab });
          this.note = `Asked ${target.program.name} to ${label.toLowerCase()}.`;
        } else {
          const agent = (await knownAgents({ on: space.machine })).find(a => a.installed);
          if (!agent) throw new Error("no agent is installed");
          run("tab.new", { space: space.id, argv: agent.run, task: message });
          this.note = `Started ${agent.name} to ${label.toLowerCase()}.`;
        }
      } catch (e) { this.note = `${label} failed: ${e.message ?? e}`; }
      finally { this.busy = false; cx.notify(); }
    });
  }

  statusBar(t, st) {
    const space = spaces().find(s => s.active);
    const shownTab = space?.tabs.find(c => c.active);
    const inReview = shownTab?.named && shownTab.name === "Review";
    const btn = (id, label, action, filled = false) => h_flex().id(id).h(24).px(9).flex_none().items_center().rounded(6).text_size(12)
      .when(filled, el => el.bg(st.color).text_color(t.background).font_weight(500))
      .when(!filled, el => el.border_1().border_color(st.color + "66").text_color(st.color).hover(s => s.bg(st.color + "1f")))
      .cursor_pointer().on_click(action).child(this.busy === label ? `${label}…` : label);
    const pr = this.pr;
    return h_flex().h(36).flex_none().px(10).gap(8).items_center().bg(st.color + "14").border_b(1).border_color(st.color + "33")
      .when(Boolean(pr), el => el.child(h_flex().id("pr-link").h(22).px(6).gap(3).flex_none().items_center().rounded(5)
        .border_1().border_color(st.color + "66").text_size(11.5).text_color(st.color).cursor_pointer().hover(s => s.bg(st.color + "1f"))
        .tooltip(pr.url).on_click(() => exec(window()?.platform === "macos" ? "open" : "xdg-open", [pr.url]))
        .child(`#${pr.number}`).child(div().text_size(11).child("↗"))))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_weight(500).text_color(st.color).child(st.label))
      .children(st.actions.flatMap(a => {
        const where = { branch: this.branch, base: this.pr?.base || this.base || "main", pr: this.pr?.number };
        if (a === "fix") return [btn("git-fix", "Fix checks", (_e, cx) => this.ask(cx, "Fix checks", ASKS.fix(where)), true)];
        if (a === "conflicts") return [btn("git-conflicts", "Resolve conflicts", (_e, cx) => this.ask(cx, "Resolve conflicts", ASKS.conflicts(where)), true)];
        if (a === "comments") return [btn("git-comments", "Address review", (_e, cx) => this.ask(cx, "Address review", ASKS.comments(where)), true)];
        if (a === "commit") return [btn("git-commit", "Commit & push", (_e, cx) => this.ask(cx, "Commit & push", ASKS.commit(where)), true)];
        if (a === "push") return [btn("git-push", "Push", (_e, cx) => this.ask(cx, "Push", ASKS.push(where)), true)];
        if (a === "pr") return [btn("git-pr", "Create PR", (_e, cx) => this.ask(cx, "Create PR", ASKS.pr(where)), true)];
        if (a === "review" && !inReview && space) return [btn("git-review", "Review", () => openOverlay({ mod: "ember-review", kind: "popup", at: "pointer", width: 240, height: 300, props: { space: space.id } }))];
        // Archive a merged worktree: Herdr's worktree dialog removes the checkout and its workspace.
        if (a === "archive" && space && this.root.includes("/worktrees/")) return [btn("git-archive", "Archive", () =>
          openOverlay({ mod: "worktree", kind: "dialog", width: 440, height: 260, props: { space: space.id, action: "remove" } }), true)];
        return [];
      }));
  }

  commit(cx) {
    // An empty message used to do nothing at all; say what's missing instead.
    if (this.root && !this.busy && !this.message.trim()) { this.note = "Write a commit message first."; this.input.focus(); cx.notify(); return; }
    if (!this.message.trim() || !this.root || this.busy || this.loading || this.context?.key !== key()) return;
    const root = this.root, on = this.on, context = this.context, message = this.message.trim();
    this.busy = true; this.note = null;
    cx.spawn(async (cx) => {
      try {
        for (const args of [["add", "-A"], ["commit", "-m", message]]) {
          const r = await exec("git", args, { cwd: root, on });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        }
        if (this.current(context)) { this.message = ""; this.input.set_value(""); }
      } catch (e) { if (this.current(context)) this.note = `Commit failed: ${e}`; }
      finally { this.busy = false; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  gutter(size) { return Math.ceil(this.gutterChars * charWidth(size)) + 2; }

  diffRow({ kind, number, text }, t, size) {
    const height = rowHeight(size);
    if (kind === "@") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    return h_flex().w_full().h(height).flex_none().gap(10).when(kind === "+", (e) => e.bg(t.ansi2 + "18")).when(kind === "-", (e) => e.bg(t.ansi1 + "18"))
      .child(div().w(this.gutter(size)).flex_none().text_right().text_color(t.dim).child(number === undefined ? "" : String(number)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  fileRow(f, t) {
    const parts = f.path.split("/"), name = parts.pop();
    const color = f.status === "A" ? t.ansi2 : f.status === "D" || f.status === "U" ? t.ansi1 : t.blocked;
    const box = f.status === "A" ? "square-plus" : f.status === "D" ? "square-minus" : "square-dot";
    const glyph = /\.(json|jsonc|js|ts|tsx|jsx|rs|go|py|rb|css|toml|yaml|yml)$/.test(name) ? "braces" : "file";
    return h_flex().id(`change-${f.path}`).h(30).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .when(this.open === f.path, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(f.path, cx))
      .tooltip(f.path)
      .child(svg(`mods/ember/icons/${glyph}.svg`).size(14).flex_none().text_color(color))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .child(div().min_w(0).flex_none().max_w(240).truncate().text_color(t.foreground).child(name))
        .when(parts.length > 0, el => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(parts.join("/")))))
      .child(h_flex().flex_none().gap(4).text_size(11)
        .child(div().text_color(t.ansi2).child(`+${f.add}`))
        .child(div().text_color(t.ansi1).child(`-${f.del}`)))
      .child(svg(`mods/ember/icons/${box}.svg`).size(13).flex_none().text_color(color));
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme(), size = settings().font_size, add = this.files.reduce((n, f) => n + f.add, 0), del = this.files.reduce((n, f) => n + f.del, 0);
    const enabled = Boolean(this.message.trim() && this.root && !this.busy && !this.loading);
    const st = this.state(t);
    // The panel header's Git tab shows the same colour as a dot; tell it when the state changes.
    const tone = st?.tone ?? null;
    if (shared("ember.git") !== tone) setShared("ember.git", tone);
    const muted = (s) => div().text_size(12).text_color(t.muted).child(s);
    const commitsOpen = Boolean(this.commitsOpen);
    return v_flex().id("changes").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && this.typing) { this.typing = false; this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      })
      .when(Boolean(st), el => el.child(this.statusBar(t, st)))
      // branch → base
      .child(h_flex().h(34).flex_none().px(12).gap(6).items_center()
        .when(Boolean(this.branch), el => el
          .child(svg("mods/workspace-chrome/git-branch.svg").size(13).text_color(t.dim))
          .child(div().min_w(0).truncate().text_size(12).text_color(t.muted).child(this.branch))
          .when(Boolean(this.base) && this.base !== this.branch, el => el
            .child(svg("mods/ember/icons/arrow-right.svg").size(12).flex_none().text_color(t.dim))
            .child(div().flex_none().text_size(12).text_color(t.muted).child(this.base))))
        .when(!this.branch, el => el.child(muted(this.error || (this.loading ? "Loading…" : "No repository")))))
      // All changes +N -M   ⟳
      .when(Boolean(this.root) && this.files.length > 0, root => root.child(h_flex().h(30).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(12).text_color(t.muted).child("All changes"))
        .child(div().text_size(11.5).text_color(t.ansi2).child(`+${add}`))
        .child(div().text_size(11.5).text_color(t.ansi1).child(`-${del}`))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(`${this.files.length} file${this.files.length === 1 ? "" : "s"}`))
        .child(h_flex().id("changes-refresh").size(22).flex_none().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Refresh").on_click((_e, cx) => this.refresh(cx, true))
          .child(svg("mods/ember/icons/refresh.svg").size(13)))))
      // file list
      .child(div().flex_none().h(Math.min(this.open ? 260 : 100000, Math.max(44, this.files.length * 30 + 12))).when(!this.open, el => el.flex_1().h_auto()).min_h(44).relative()
        .child(v_flex().id("changes-list").absolute().inset_0().overflow_y_scroll().p(6).children(this.files.map(f => this.fileRow(f, t)))
          .when(!this.files.length, (e) => e.child(div().p(8).text_size(12).text_color(t.dim).child(this.loading ? "Loading changes…" : this.root ? "No uncommitted changes" : ""))))
        .child(Scrollbar.vertical("changes-list").absolute().inset_0()))
      .when(this.limited, el => el.child(div().px(12).py(4).text_size(11).text_color(t.dim).child("Showing the first 1,000 changed files")))
      // diff of the picked file
      .when(Boolean(this.open), el => el.child(h_flex().h(28).flex_none().px(12).gap(6).items_center().border_t(1).border_b(1).border_color(t.border)
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(this.open))
          .child(h_flex().id("diff-close").size(22).flex_none().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Close diff").on_click((_e, cx) => this.pick(this.open, cx)).child(svg("mods/workspace-chrome/x.svg").size(13))))
        .child(div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
          .child(div().id("changes-diff-x").size_full().overflow_x_scrollbar()
            .child(div().w_full().min_w(Math.max(300, this.longest * charWidth(size) + this.gutter(size) + 20)).h_full().child(v_virtual_list("changes-diff", this.rows.length, rowHeight(size), (i) => String(i),
              (range) => this.rows.slice(range.start, range.end).map((row) => this.diffRow(row, t, size))).size_full())))
          .child(Scrollbar.vertical("changes-diff").viewport_from_layout().absolute().inset_0())))
      .when(Boolean(this.note), (e) => e.child(div().px(12).py(6).text_size(11).text_color(/failed|first/.test(this.note) ? t.ansi1 : t.muted).child(this.note)))
      // commit box (only with something to commit)
      .when(this.files.length > 0, el => el.child(h_flex().flex_none().p(10).gap(8).border_t(1).border_color(t.border)
        .child(div().id("commit-message").flex_1().min_w(0).h(30).px(10).flex().items_center().rounded(7).border_1().border_color(this.typing ? t.input : t.border).bg(t.surface).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(div().id("commit").h(30).px(12).flex().items_center().rounded(7).bg(enabled ? t.solid : t.raised).text_color(enabled ? t.solid_foreground : t.dim).text_size(12).font_weight(500).when(enabled, (e) => e.cursor_pointer()).on_click((_e, cx) => this.commit(cx)).child(this.busy === true ? "Committing…" : "Commit"))))
      // › Commits (hidden when there are none: a repo with no commits yet, or no repo)
      .when(Boolean(this.commits?.length), root => root.child(v_flex().flex_none().border_t(1).border_color(t.border)
        .child(h_flex().id("commits-toggle").h(35).px(12).gap(8).items_center().cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => { this.commitsOpen = !commitsOpen; cx.notify(); })
          .child(svg(`mods/workspace-chrome/chevron-${commitsOpen ? "down" : "right"}.svg`).size(12).text_color(t.dim))
          .child(div().text_size(12.5).child("Commits"))
          .child(div().flex_1())
          .when(Boolean(this.commits?.length), el => el.child(div().text_size(11).text_color(t.dim).child(String(this.commits.length)))))
        .when(commitsOpen, el => el.child(v_flex().id("commits").max_h(240).overflow_y_scroll().px(6).pb(6)
          .children((this.commits ?? []).map(c => h_flex().id(`commit-${c.hash}`).h(26).px(6).gap(8).items_center().rounded(5).hover(s => s.bg(t.hover)).tooltip(`${c.hash} · ${c.age}`)
            .child(div().flex_none().font_family(settings().font_family ?? "JetBrains Mono").text_size(11).text_color(t.accent).child(c.hash))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(c.subject))
            .child(div().flex_none().text_size(10.5).text_color(t.dim).child(c.age.replace(/ ago$/, "")))))))));
  }
}
