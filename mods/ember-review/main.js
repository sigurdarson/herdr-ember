// Review: start a fresh agent tab that reviews this branch against its base (and its open PR),
// following guidelines.md in this folder. props: { space, quick? } — quick starts at once with the
// last choice (the title row's Review button); otherwise this is the picker (its chevron).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, closeOverlay, exec, knownAgents, panes, props, readTextFile, run, spaces, theme } from "herdr";

// Agents whose CLI takes a model; the first entry is the agent's own default.
const MODELS = {
  claude: [["", "Default model"], ["fable", "Fable"], ["opus", "Opus"], ["sonnet", "Sonnet"], ["haiku", "Haiku"]],
};
const cache = globalThis[Symbol.for("ember.review.agents")] ??= { list: null };

function place(space) {
  const tabs = new Set(space.tabs.map(t => t.id));
  return panes().find(p => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
}

function saved() {
  try { return JSON.parse(localStorage.getItem("choice") ?? "null"); } catch { return null; }
}

export default class Review extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.at = 0;
    this.agents = cache.list ?? [];
    this.space = spaces().find(s => s.id === props()?.space);
    if (!this.space) { this.error = "That workspace is gone."; return; }
    cx.spawn(async cx => {
      try {
        this.agents = cache.list = (await knownAgents({ on: this.space.machine })).filter(a => a.installed);
      } catch (e) { if (!this.agents.length) this.error = String(e); }
      if (props()?.quick) {
        const choice = saved();
        const agent = choice && this.agents.find(a => a.key === choice.key);
        if (agent) return this.start(agent, choice.model ?? "");
      }
      cx.notify();
    });
  }

  // The branch, its base and any open PR, asked at start so the task is exact.
  async info() {
    const cwd = place(this.space), on = this.space.machine;
    const git = (args) => exec("git", args, { cwd, on, timeout: 10000 }).then(r => r.code === 0 ? r.stdout.trim() : "").catch(() => "");
    const branch = await git(["branch", "--show-current"]) || "HEAD";
    let base = (await git(["rev-parse", "--abbrev-ref", "origin/HEAD"])).replace(/^origin\//, "");
    if (!base) base = (await git(["rev-parse", "--verify", "--quiet", "main"])) ? "main" : "master";
    let pr = null;
    try {
      const r = await exec("gh", ["pr", "view", "--json", "number,url,state,baseRefName"], { cwd, on, timeout: 10000 });
      const p = r.code === 0 ? JSON.parse(r.stdout) : null;
      if (p?.state === "OPEN") { pr = p; base = p.baseRefName || base; }
    } catch {}
    return { branch, base, pr };
  }

  // Look everything up first, then open the tab, then close: closing this popup cancels whatever
  // it still has running, so closing first meant the tab never opened.
  start(agent, model) {
    if (this.starting) return;
    this.starting = agent.name;
    const space = this.space, overlay = props()?.overlay;
    localStorage.setItem("choice", JSON.stringify({ key: agent.key, model }));
    this.task = (async () => {
      try {
        const { branch, base, pr } = await this.info();
        const guide = await readTextFile(`${appHome()}/mods/ember-review/guidelines.md`).catch(() => "");
        // The task reaches the agent as its first message (a command-line argument), so the
        // full guidelines can go in, line breaks and all.
        const task = `Review the changes on branch ${branch} against ${base}`
          + (pr ? ` (pull request #${pr.number}: ${pr.url})` : "")
          + ", including any uncommitted work. Don't change any files.\n\n" + guide.trim();
        run("tab.new", { space: space.id, name: "Review", argv: [...agent.run, ...(model ? ["--model", model] : [])], task });
      } finally { closeOverlay(overlay); }
    })();
  }

  items() {
    return this.agents.flatMap(a => (MODELS[a.key] ?? [["", null]]).map(([model, label]) => ({ agent: a, model, label })));
  }

  render() {
    const t = theme();
    const items = this.items();
    const choice = saved();
    const row = (it, i) => {
      const first = !it.model;
      const pic = it.agent.icon ? (it.agent.tint ? svg(it.agent.icon).size(14).text_color(t.foreground) : image(it.agent.icon).size(14)) : null;
      return h_flex().id(`rv-${i}`).h(30).px(8).gap(9).rounded(7).items_center().flex_none().text_color(t.foreground)
        .when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click(() => this.start(it.agent, it.model))
        .child(div().w(14).flex_none().when(first, el => el.child(pic ?? div())))
        .child(div().flex_1().truncate().when(!first, el => el.text_color(t.muted)).child(first ? it.agent.name : it.label))
        .when(first && Boolean(it.label), el => el.child(div().text_size(11).text_color(t.dim).child(it.label)))
        .when(choice?.key === it.agent.key && (choice.model ?? "") === it.model, el => el.child(svg("mods/workspace-chrome/check.svg").size(13).text_color(t.accent)));
    };
    return v_flex().id("ember-review").track_focus(this.handle).w_full().p(5).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "down") this.at = (this.at + 1) % Math.max(1, items.length);
        else if (e.key === "up") this.at = (this.at + items.length - 1) % Math.max(1, items.length);
        else if (e.key === "enter" && items[this.at]) this.start(items[this.at].agent, items[this.at].model);
        else return;
        cx.stop_propagation(); cx.notify();
      })
      .child(div().px(8).pt(6).pb(4).text_size(11).text_color(t.dim).child(this.starting ? `Starting ${this.starting}…` : "Review with"))
      .when(Boolean(this.error), el => el.child(div().px(8).py(6).text_size(12).text_color(t.blocked).child(this.error)))
      .when(!this.error && !items.length, el => el.child(div().px(8).py(6).text_size(12).text_color(t.dim).child("Looking for agents…")))
      .children(items.map(row));
  }
}
