// New worktree: pick an agent, and Ember makes a git worktree with a city name and its own branch
// (via Herdr's shipped `worktree` dialog), opening it as a workspace with that agent running.
// props: { space } — any workspace in the repo.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, knownAgents, openOverlay, panes, props, spaces, theme } from "herdr";

const CITIES = ["lisbon", "oslo", "kyoto", "porto", "reykjavik", "seville", "bergen", "tallinn", "riga", "vilnius",
  "krakow", "prague", "vienna", "zurich", "geneva", "lyon", "nantes", "bordeaux", "valencia", "malaga", "naples",
  "turin", "bologna", "verona", "split", "zagreb", "ljubljana", "sofia", "athens", "izmir", "tbilisi", "yerevan",
  "baku", "almaty", "tashkent", "osaka", "nagoya", "sapporo", "busan", "seoul", "taipei", "hanoi", "manila",
  "jakarta", "bali", "perth", "hobart", "auckland", "wellington", "nelson", "suva", "honolulu", "seattle",
  "portland", "denver", "austin", "boston", "chicago", "detroit", "toronto", "montreal", "quebec", "halifax",
  "havana", "lima", "quito", "bogota", "santiago", "cusco", "salvador", "recife", "dakar", "accra", "lagos",
  "nairobi", "kigali", "cairo", "tunis", "fez", "marrakesh", "tangier", "beirut", "amman", "muscat", "doha",
  "goa", "kochi", "pune", "jaipur", "lhasa", "ulaanbaatar", "dublin", "galway", "cork", "belfast", "glasgow",
  "leeds", "bristol", "bath", "york", "aarhus", "malmo", "uppsala", "tromso", "turku", "tampere", "gdansk",
  "lodz", "brno", "graz", "salzburg", "basel", "lugano", "ghent", "bruges", "utrecht", "leiden", "delft"];

const findAgents = globalThis[Symbol.for("ember.worktree.agents")] ??= { list: null };

function place(space) {
  const tabs = new Set(space.tabs.map(t => t.id));
  return panes().find(p => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
}

export default class NewWorktree extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.at = 0;
    this.agents = findAgents.list ?? [];
    this.used = new Set();
    this.city = CITIES[Math.floor(Math.random() * CITIES.length)];
    const space = spaces().find(s => s.id === props()?.space);
    this.space = space;
    if (!space) { this.error = "That workspace is gone."; return; }
    const cwd = place(space), on = space.machine;
    cx.spawn(async cx => {
      try {
        const [list, top, branches, login] = await Promise.all([
          knownAgents({ on }).catch(() => []),
          exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }),
          exec("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads"], { cwd, on }),
          this.prefix() ,
        ]);
        if (top.code !== 0) { this.error = "This workspace isn't a git repository."; cx.notify(); return; }
        this.repo = top.stdout.trim().split("/").pop();
        this.agents = findAgents.list = list.filter(a => a.installed);
        this.login = login;
        for (const b of branches.stdout.split("\n")) if (b) this.used.add(b.split("/").pop());
        if (this.used.has(this.city)) this.reroll();
      } catch (e) { this.error = String(e); }
      cx.notify();
    });
  }

  // Branch prefix: your GitHub login (remembered), else your git user name, else none.
  async prefix() {
    const saved = localStorage.getItem("prefix");
    if (saved) return saved;
    let name = "";
    try { const r = await exec("gh", ["api", "user", "--jq", ".login"], { timeout: 8000 }); if (r.code === 0) name = r.stdout.trim(); } catch {}
    if (!name) try { const r = await exec("git", ["config", "user.name"]); name = r.stdout.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"); } catch {}
    if (name && !checking()) localStorage.setItem("prefix", name);
    return name;
  }

  reroll() {
    const free = CITIES.filter(c => !this.used.has(c) && c !== this.city);
    if (free.length) this.city = free[Math.floor(Math.random() * free.length)];
  }

  branch() { return this.login ? `${this.login}/${this.city}` : this.city; }

  start(agent) {
    if (!this.space || this.error || !this.repo) return;
    closeOverlay(props().overlay);
    openOverlay({ mod: "worktree", kind: "dialog", width: 440, height: 260,
      props: { space: this.space.id, branch: this.branch(), ...(agent ? { tab: agent.name, argv: agent.run } : {}) } });
  }

  render() {
    const t = theme();
    const items = [...this.agents.map(a => ({ label: a.name, agent: a })), { label: "Terminal", agent: null }];
    const row = (item, i) => h_flex().id(`wt-${i}`).h(30).px(8).gap(9).rounded(7).items_center().flex_none()
      .text_color(t.foreground).when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => this.start(item.agent))
      .child(item.agent?.icon
        ? (item.agent.tint ? svg(item.agent.icon).size(14).text_color(t.foreground) : image(item.agent.icon).size(14))
        : svg("icons/shell.svg").size(14).text_color(t.muted))
      .child(div().flex_1().truncate().child(item.label));
    return v_flex().id("ember-worktree").track_focus(this.handle).w_full().p(5).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "down") this.at = (this.at + 1) % items.length;
        else if (e.key === "up") this.at = (this.at + items.length - 1) % items.length;
        else if (e.key === "enter") this.start(items[this.at]?.agent);
        else if (e.key === "r") this.reroll();
        else return;
        cx.stop_propagation(); cx.notify();
      })
      .child(v_flex().px(8).pt(6).pb(8).gap(4)
        .child(div().text_size(11).text_color(t.dim).child(this.repo ? `New worktree in ${this.repo}` : "New worktree"))
        .child(h_flex().gap(6).items_center()
          .child(svg("mods/workspace-chrome/git-branch.svg").size(13).text_color(t.muted))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).font_weight(500).child(this.branch()))
          .child(h_flex().id("wt-reroll").size(22).flex_none().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
            .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Another name (R)")
            .on_click((_e, cx) => { this.reroll(); cx.notify(); })
            .child(svg("mods/ember/icons/refresh.svg").size(13)))))
      .child(div().mx(7).mb(4).h(1).bg(t.border))
      .child(div().px(8).pt(2).pb(2).text_size(11).text_color(t.dim).child("Start with"))
      .when(Boolean(this.error), el => el.child(div().px(8).py(6).text_size(12).text_color(t.blocked).child(this.error)))
      .when(!this.error, el => el.children(items.map(row)));
  }
}
