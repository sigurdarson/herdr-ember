// The left sidebar: top nav, Workspaces (spaces with their tabs nested), and footer.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, layout, openOverlay, panes, pickFolder, run, spaces, theme, updates, window, setAgentOrder } from "herdr";
import { changedView, recent, toggleFold, view } from "./view.js";
import { SMALL, chrome, gitFor, gitKnown, groupKey, iconButton, programIcon, icon, leadPane, mark, place, refreshGit, shortcut, spaceMark, stop, tabLabel, when } from "./common.js";

const findNode = (node, id) => node?.id === id ? node : (node?.children ?? []).reduce((f, c) => f ?? findNode(c, id), null);
export const toggleSidebar = () => run("layout.toggle", { id: "sidebar" });

export class Side {
  constructor(part, cx) {
    this.part = part;
    if (part === "list") {
      this.poll(cx);
      cx.timer.every(10000, cx => { if (window()?.visible) this.poll(cx); });
      // A new workspace (a fresh worktree) is looked up at once, so it lands under its project.
      cx.timer.every(400, cx => {
        const ps = panes();
        const fresh = spaces().filter(s => !gitKnown(place(s, ps), s.machine));
        if (!fresh.length) return;
        cx.spawn(async cx => { for (const s of fresh) await refreshGit(place(s, ps), s.machine); cx.notify(); });
      });
      cx.timer.every(60000, cx => { if (window()?.visible) cx.notify(); }); // dates/ages
    }
  }

  poll(cx) {
    const ps = panes();
    cx.spawn(async cx => {
      for (const s of spaces()) await refreshGit(place(s, ps), s.machine);
      cx.notify();
    });
  }


  // Traffic-light row with the sidebar toggle, then the nav list.
  top(t) {
    const mac = window()?.platform === "macos" && !window()?.fullscreen;
    const nav = (id, glyph, label, action, hint) => h_flex().id(id).h(28).mx(8).px(8).gap(9).rounded(6).items_center()
      .text_size(13).text_color(t.foreground).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_mouse_down("left", stop).on_click(action)
      .child(div().text_color(t.muted).child(glyph))
      .child(div().flex_1().truncate().child(label))
      .when(Boolean(hint), el => el.child(div().text_size(11).text_color(t.dim).child(hint)));
    return v_flex().size_full()
      // Room for the macOS window buttons; the sidebar toggle lives in the title row.
      .child(div().h(40).flex_none())
      .child(nav("nav-new", chrome("plus", 15), "New project", () => run("mod.open", { name: "ember-new" }), shortcut("mod.open:ember-new")))
      .child(nav("nav-agent", icon("sparkle", 14), "New agent", () => openOverlay({ mod: "ember-new-menu", kind: "popup", width: 250, height: 512 }), shortcut("tab.new")))
      .child(nav("nav-search", chrome("search", 15), "Search", () => run("mod.open", { name: "ember-picker" }), shortcut("mod.open:ember-picker")))
      .child(nav("nav-commands", icon("command", 14), "Commands", () => run("mod.open", { name: "ember-palette" }), shortcut("mod.open:ember-palette")));
  }

  // One small icon per tab: the agent's (or a terminal) icon, with a status dot (pulsing while
  // working, yellow when it needs you, green when done). Clicking one goes straight to that tab.
  chips(t, space, ps) {
    const tabs = this.visibleTabs(space);
    const MAX = 2;
    const chip = (tab) => {
      const lead = leadPane(tab.id, ps);
      const status = tab.status;
      const shown = space.active && tab.active;
      const dot = status === "working" ? t.working : status === "blocked" ? t.blocked : status === "done" ? t.done : null;
      const glyph = programIcon(lead?.program, 13, shown ? t.foreground : t.muted) ?? chrome("terminal", 13).text_color(shown ? t.foreground : t.muted);
      const words = { working: "working", blocked: "needs you", done: "done" }[status];
      return div().id(`chip-${tab.id}`).relative().size(22).flex_none().flex().items_center().justify_center().rounded(6)
        .when(shown, el => el.bg(t.raised).border_1().border_color(t.input))
        .when(!shown, el => el.hover(s => s.bg(t.raised)))
        .cursor_pointer().tooltip(words ? `${tabLabel(tab, lead)} · ${words}` : tabLabel(tab, lead))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); if (!space.active) run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "ember-menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: tab.id, space: space.id } } }); })
        .child(div().when(!status || status === "idle", el => el.opacity(shown ? 1 : 0.6)).child(glyph))
        .when(Boolean(dot), el => el.child(div().absolute().top(1).right(1).size(7).rounded_full().bg(dot).border_1().border_color(t.chrome)
          .when(status === "working", d => d.loop("opacity", { from: 0.35, to: 1, period: 1100 }))));
    };
    // Tabs that need you go first, then working, then done, so the two shown are the ones that matter.
    const rank = { blocked: 3, working: 2, done: 1 };
    const ordered = tabs.slice().sort((a, b) => (rank[b.status] ?? 0) - (rank[a.status] ?? 0));
    const shownTabs = ordered.slice(0, MAX);
    return h_flex().flex_none().gap(1).items_center()
      .children(shownTabs.map(chip))
      .when(ordered.length > shownTabs.length, el => el.child(div().px(3).text_size(11).text_color(t.dim).child(`+${ordered.length - shownTabs.length}`)));
  }

  // The tree line from a project down its worktrees. kind: "tee" (a worktree with more below),
  // "elbow" (the last worktree), "trunk" (a row passing a later worktree), "none".
  // The line sits under the project's letter tile (x = 24 from the sidebar edge).
  // The line is 2px, centred under the tile (x = 16 in the gutter) and on each row (y = 15); each branch
  // ends with a round cap 5px before the row's hover background starts.
  gutter(t, kind, first = false) {
    const W = 36, X = 15, END = W - 5, MID = 15;
    const g = div().relative().w(W).h(30).flex_none();
    const c = t.input;
    // The first row reaches up to the project's tile, so the line starts right under it.
    const top = first ? -8 : 0;
    if (kind === "tee" || kind === "trunk") g.child(div().absolute().left(X).top(top).w(2).h(30 - top).bg(c));
    if (kind === "tee" || kind === "elbow") {
      // A soft bend; its box starts high on the trunk (which already runs there) so the radius isn't clipped.
      const from = first ? -8 : -14;
      g.child(div().absolute().left(X).top(from).w(END - X - 1).h(MID + 1 - from)
        .border_l(2).border_b(2).border_color(c).rounded_bl(12));
      g.child(div().absolute().left(END - 2).top(MID - 1).size(2).rounded_full().bg(c));
    }
    return g;
  }

  // Right edge of a row: a "Needs you" badge, else how long ago.
  trail(t, status, at) {
    return status === "blocked"
      ? div().flex_none().px(5).h(16).flex().items_center().rounded(4).bg(t.blocked + "26").text_color(t.blocked).text_size(10).font_semibold().child("Needs you")
      : div().flex_none().text_size(11).text_color(t.dim).child(when(at));
  }

  visibleTabs(space) {
    const v = view();
    return space.tabs.filter(tab => tab.active && space.active
      || ((v.settled || !tab.settled) && (v.idle || (tab.status && tab.status !== "idle"))));
  }

  hoverable(id) {
    return (over, cx) => { if (over) this.hover = id; else if (this.hover === id) this.hover = null; cx.notify(); };
  }

  newTabIn(space) {
    return (_e, cx) => {
      cx.stop_propagation();
      if (!space.active) run("space.select", { id: space.id });
      openOverlay({ mod: "ember-new-menu", kind: "popup", width: 250, height: 512 });
    };
  }

  // A project's or loose workspace's heading row: letter tile, name, hover actions.
  header(t, { key, name, tileSpace, machine, folded, count, blocked, onClick, onMenu, plus, chips = null, foldable = true, selected = false }) {
    const toggle = (_e, cx) => { cx.stop_propagation(); toggleFold(key); };
    const active = this.hover === key;
    return h_flex().id(`ph-${key}`).h(32).mt(10).mx(8).px(8).gap(9).rounded(7).items_center().flex_none()
      .cursor_pointer().when(selected, el => el.bg(t.selected)).when(!selected, el => el.hover(s => s.bg(t.hover))).on_hover(this.hoverable(key))
      .on_click((e, cx) => { if (foldable) toggle(e, cx); else onClick(); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); onMenu(); })
      .child(spaceMark(tileSpace, 16))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).font_medium().child(name))
      .when(Boolean(machine), el => el.child(div().text_size(10.5).text_color(t.dim).child(machine)))
      .when(Boolean(chips) && !active, el => el.child(chips))
      .when(folded && blocked > 0 && !active, el => el.child(div().size(6).rounded_full().bg(t.blocked)))
      .when(folded && count > 0 && !active, el => el.child(div().text_size(11).text_color(t.dim).child(String(count))))
      .when(active, el => el.child(h_flex().gap(1)
        .child(iconButton(t, `ph-new-${key}`, chrome("plus", 13), plus.label, (e, cx) => { cx.stop_propagation(); plus.action(e, cx); }, SMALL))
        .when(foldable, b => b.child(iconButton(t, `ph-fold-${key}`, chrome(folded ? "chevron-right" : "chevron-down", 13), folded ? "Expand" : "Collapse", toggle, SMALL)))));
  }

  // One worktree (or the main checkout) under its project.
  worktreeRow(t, space, g, last, first = false, ps = panes()) {
    const active = space.active;
    const key = `wt-${space.id}`;
    const label = g.linked ? (g.branch ?? "detached").split("/").pop() : (g.branch ?? "detached");
    const box = h_flex().id(key).h(30).flex_1().min_w(0).px(8).gap(8).rounded(7).items_center().cursor_pointer()
      .when(active, el => el.bg(t.selected)).when(!active, el => el.hover(s => s.bg(t.hover))).on_hover(this.hoverable(key))
      .tooltip(g.branch ? `${g.branch}${g.linked ? " · worktree" : ""}` : space.name)
      .on_click(() => run("space.select", { id: space.id }))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "ember-menu", kind: "popup", width: 220, props: { tab: "space", target: { id: space.id } } }); })
      .child(h_flex().w(14).flex_none().justify_center().child(chrome("git-branch", 12).text_color(active ? t.muted : t.dim)))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(active ? t.foreground : t.muted)
        .when(active, el => el.font_medium()).child(label))
      .when(Boolean(space.machine), el => el.child(div().text_size(10.5).text_color(t.dim).child(space.machine)))
      .child(this.chips(t, space, ps));
    return h_flex().mx(8).flex_none().child(this.gutter(t, last ? "elbow" : "tee", first)).child(box);
  }

  // Workspaces grouped by git repo: project › worktrees (tabs live in the tab strip). Others stay as loose workspaces.
  groups(all, ps) {
    const out = [];
    const byKey = new Map();
    // Until a workspace's git is known, hold it back (unless nothing is known yet, at start-up),
    // so a new worktree doesn't flash up as a loose workspace before joining its project.
    const anyKnown = all.some(s => gitKnown(place(s, ps), s.machine));
    for (const s of all) {
      if (anyKnown && !gitKnown(place(s, ps), s.machine)) continue;
      const g = gitFor(place(s, ps), s.machine);
      const key = groupKey(s, ps);
      if (!g?.common) { out.push({ key, loose: true, spaces: [s] }); continue; }
      let group = byKey.get(key);
      if (!group) { group = { key, name: g.repo, spaces: [], git: new Map() }; byKey.set(key, group); out.push(group); }
      group.spaces.push(s);
      group.git.set(s.id, g);
    }
    for (const group of out) if (!group.loose) {
      // The main checkout first, then worktrees in the order they were made.
      group.spaces.sort((a, b) => Number(group.git.get(a.id).linked) - Number(group.git.get(b.id).linked));
      group.main = group.spaces.find(s => !group.git.get(s.id).linked) ?? group.spaces[0];
    }
    return out;
  }

  projectBlock(t, group, ps) {
    const folded = view().folded.includes(group.key);
    const blocked = group.spaces.filter(s => s.status === "blocked").length;
    const rows = [this.header(t, {
      key: group.key, name: group.name, tileSpace: group.main, machine: group.main.machine, folded,
      count: group.spaces.length, blocked,
      onClick: () => {},
      onMenu: () => openOverlay({ mod: "ember-menu", kind: "popup", width: 220, props: { tab: "space", target: { id: group.main.id } } }),
      plus: { label: "New worktree", action: () => openOverlay({ mod: "ember-worktree", kind: "popup", width: 260, height: 360, props: { space: group.main.id } }) },
    })];
    if (folded) return rows;
    // Worktrees only: their tabs are in the tab strip, and each row's icons jump straight to one.
    group.spaces.forEach((s, i) => rows.push(this.worktreeRow(t, s, group.git.get(s.id), i === group.spaces.length - 1, i === 0, ps)));
    return rows;
  }

  looseBlock(t, space, ps) {
    return [this.header(t, {
      key: `space-${space.id}`, name: space.name, tileSpace: space, machine: space.machine, folded: false,
      count: 0, blocked: 0, foldable: false, selected: space.active, chips: this.chips(t, space, ps),
      onClick: () => run("space.select", { id: space.id }),
      onMenu: () => openOverlay({ mod: "ember-menu", kind: "popup", width: 220, props: { tab: "space", target: { id: space.id } } }),
      plus: { label: "New tab here", action: this.newTabIn(space) },
    })];
  }

  list(t) {
    const ps = panes();
    let groups = this.groups(spaces(), ps);
    if (view().sort === "recent") groups = groups.slice().sort((a, b) => Math.max(...b.spaces.map(recent)) - Math.max(...a.spaces.map(recent)));
    const shown = groups.flatMap(g => g.spaces);
    const needs = agents().filter(a => a.status === "blocked");
    // Agent navigation (cmd-[ / cmd-]) follows the sidebar: needs-you first, then top to bottom.
    const order = new Map(shown.flatMap(s => s.tabs).map((tab, i) => [tab.id, i]));
    setAgentOrder(agents().slice().sort((a, b) => (b.status === "blocked") - (a.status === "blocked") || (order.get(a.tab) ?? 0) - (order.get(b.tab) ?? 0)).map(a => a.address));
    return v_flex().size_full().min_h(0).border_t(1).border_color(t.border)
      .child(h_flex().h(34).mt(6).flex_none().mx(8).px(8).items_center().text_size(12).text_color(t.dim)
        .child(div().flex_1().child("Workspaces"))
        .when(needs.length > 0, el => el.child(h_flex().id("needs-you").mr(4).px(6).h(18).gap(4).rounded(4).items_center().cursor_pointer()
          .bg(t.blocked + "1f").text_color(t.blocked).text_size(10.5).font_semibold().tooltip("Go to the next agent that needs you")
          .on_click(() => run("pane.focus", { pane: needs[0].pane })).child(`${needs.length} need${needs.length === 1 ? "s" : ""} you`)))
        .child(iconButton(t, "ws-filter", icon("sliders", 15), "View options",
          () => openOverlay({ mod: "ember", kind: "popup", at: "pointer", width: 210, height: changedView() ? 336 : 294, props: { part: "view-menu" } }))
          .relative().when(changedView(), el => el.child(div().absolute().top(2).right(2).size(5).rounded_full().bg(t.accent))))
        .child(iconButton(t, "ws-new", chrome("plus", 15), "New project", () => run("mod.open", { name: "ember-new" }))))
      .child(v_flex().id("ws-list").flex_1().min_h(0).pb(8).overflow_y_scrollbar().mode("hover")
        .children(groups.flatMap(g => g.loose ? this.looseBlock(t, g.spaces[0], ps) : this.projectBlock(t, g, ps)))
        .when(groups.length === 0, el => el.child(div().px(16).py(8).text_size(12).text_color(t.dim).child("No workspaces yet."))));
  }

  // Footer: one 36px row of actions, level with the status row and Commits.
  foot(t) {
    const settings = iconButton(t, "foot-settings", chrome("settings", 15), "Settings", () => run("app.settings"))
      .relative().when(Boolean(updates().app.ready), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    return h_flex().size_full().border_t(1).border_color(t.border).px(8).items_center().gap(2)
        .child(iconButton(t, "foot-folder", chrome("folder-plus", 15), "Open folder as workspace", (_e, cx) => {
          cx.spawn(async () => { const folder = await pickFolder({ prompt: "Open as workspace" }); if (folder) run("space.new", { folder }); });
        }))
        .child(iconButton(t, "foot-worktree", chrome("git-branch", 15), "New worktree", () => {
          const space = spaces().find(s => s.active);
          if (space) openOverlay({ mod: "ember-worktree", kind: "popup", width: 260, height: 360, props: { space: space.id } });
        }))
        .child(iconButton(t, "foot-machines", chrome("server", 15), "Machines", () => openOverlay({ mod: "ember-machines", kind: "popup", width: 220, height: 320, props: { menu: "machines" } })))
        .child(div().flex_1())
        .child(iconButton(t, "foot-help", icon("help", 15), "Help", () => run("app.help")))
        .child(settings);
  }

  render() {
    const t = theme();
    if (this.part === "top") return this.top(t);
    if (this.part === "foot") return this.foot(t);
    return this.list(t);
  }
}
