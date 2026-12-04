// The left sidebar: top nav, Workspaces (spaces with their tabs nested), and footer.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, layout, openOverlay, panes, pickFolder, run, spaces, theme, updates, window, setAgentOrder } from "herdr";
import { chrome, gitFor, icon, leadPane, mark, place, refreshGit, shortcut, spaceMark, stop, tabLabel, when } from "./common.js";

const findNode = (node, id) => node?.id === id ? node : (node?.children ?? []).reduce((f, c) => f ?? findNode(c, id), null);
export const toggleSidebar = () => run("layout.toggle", { id: "sidebar" });

function iconButton(t, id, glyph, label, action, size = 26) {
  return h_flex().id(id).size(size).flex_none().items_center().justify_center().rounded(6)
    .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
    .on_mouse_down("left", stop).on_click(action).child(glyph);
}

export class Side {
  constructor(part, cx) {
    this.part = part;
    try { this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]")); } catch { this.folded = new Set(); }
    this.showAll = localStorage.getItem("showAll") === "true";
    if (part === "list") {
      this.poll(cx);
      cx.timer.every(10000, cx => { if (window()?.visible) this.poll(cx); });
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

  saveFolds() { localStorage.setItem("folded", JSON.stringify([...this.folded])); }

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
      .child(h_flex().h(40).flex_none().items_center().pl(mac ? 80 : 10).pr(8)
        .child(iconButton(t, "ember-side-toggle", chrome("sidebar", 15), "Hide sidebar", toggleSidebar)))
      .child(nav("nav-new", chrome("plus", 15), "New workspace", () => run("space.new"), shortcut("space.new")))
      .child(nav("nav-agent", icon("sparkle", 14), "New agent", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }), shortcut("tab.new")))
      .child(nav("nav-search", chrome("search", 15), "Search", () => run("mod.open", { name: "picker" }), shortcut("mod.open:picker")))
      .child(nav("nav-commands", icon("command", 14), "Commands", () => run("app.palette"), shortcut("app.palette")));
  }

  tabRow(t, space, tab, ps, lead, open) {
    const selected = space.active && tab.active;
    const status = tab.status;
    const g = selected ? gitFor(lead?.cwd || place(space, ps), space.machine) : null;
    const showGit = g && g.branch && (g.branch !== "main" && g.branch !== "master" || g.changed || g.ahead || g.behind);
    const label = tabLabel(tab, lead);
    const select = () => { if (!space.active) run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); };
    return v_flex().id(`ptab-${tab.id}`).mx(8).px(8).py(6).gap(2).rounded(7).flex_none()
      .when(selected, el => el.bg(t.selected)).when(!selected, el => el.hover(s => s.bg(t.hover)))
      .cursor_pointer().on_click((e, cx) => { if (e.click_count === 2) run("tab.rename", { id: tab.id }); else select(); })
      .on_mouse_down("middle", () => run("tab.close", { id: tab.id }))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: tab.id, space: space.id } } }); })
      .child(h_flex().gap(8).items_center()
        .child(mark(t, status, 11))
        .child(div().flex_1().min_w(0).truncate().text_size(13)
          .text_color(selected || status === "blocked" ? t.foreground : status === "idle" || !status ? t.muted : t.foreground).child(label))
        .when(status === "blocked", el => el.child(div().px(5).h(16).flex().items_center().rounded(4).bg(t.blocked + "26").text_color(t.blocked).text_size(10).font_semibold().child("Needs you")))
        .when(status !== "blocked", el => el.child(div().flex_none().text_size(11).text_color(t.dim)
          .child(status === "working" && tab.working_since ? when(tab.working_since) : when(tab.changed_at)))))
      .when(Boolean(showGit), el => el.child(h_flex().pl(22).gap(5).items_center().text_size(11).text_color(t.dim)
        .child(chrome("git-branch", 11)).child(div().min_w(0).truncate().child(g.branch))
        .when(g.ahead > 0, e => e.child(div().child(`↑${g.ahead}`)))
        .when(g.behind > 0, e => e.child(div().child(`↓${g.behind}`)))
        .when(g.changed > 0, e => e.child(div().child("·")).child(div().text_color(t.blocked).child(`${g.changed} changed`)))));
  }

  spaceBlock(t, space, ps) {
    const folded = this.folded.has(space.id);
    const tabs = space.tabs.filter(tab => this.showAll || !tab.settled || tab.active);
    const hidden = folded ? tabs.length : 0;
    const blocked = space.tabs.filter(tab => tab.status === "blocked").length;
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      if (folded) this.folded.delete(space.id); else this.folded.add(space.id);
      this.saveFolds(); cx.notify();
    };
    const header = h_flex().id(`pspace-${space.id}`).h(32).mt(10).mx(8).px(8).gap(9).rounded(7).items_center().flex_none()
      .cursor_pointer().hover(s => s.bg(t.hover))
      .on_hover((over, cx) => { if (over) this.hoverSpace = space.id; else if (this.hoverSpace === space.id) this.hoverSpace = null; cx.notify(); })
      .on_click((e, cx) => { if (e.click_count === 2) toggle(e, cx); else run("space.select", { id: space.id }); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 220, props: { tab: "space", target: { id: space.id } } }); })
      .child(spaceMark(space, 16))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(space.active ? t.foreground : t.muted).font_medium().child(space.name))
      .when(Boolean(space.machine), el => el.child(div().text_size(10.5).text_color(t.dim).child(space.machine)))
      .when(folded && blocked > 0, el => el.child(div().size(6).rounded_full().bg(t.blocked)))
      .when(hidden > 0, el => el.child(div().text_size(11).text_color(t.dim).child(String(hidden))))
      .when(this.hoverSpace === space.id, el => el.child(h_flex().gap(1)
        .child(iconButton(t, `pspace-new-${space.id}`, chrome("plus", 13), "New tab here", (_e, cx) => {
          cx.stop_propagation();
          if (!space.active) run("space.select", { id: space.id });
          openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
        }, 20))
        .child(iconButton(t, `pspace-fold-${space.id}`, chrome(folded ? "chevron-right" : "chevron-down", 12), folded ? "Show tabs" : "Hide tabs", toggle, 20))));
    if (folded) return [header];
    return [header, ...tabs.map(tab => this.tabRow(t, space, tab, ps, leadPane(tab.id, ps)))];
  }

  list(t) {
    const ps = panes();
    const all = spaces();
    const needs = agents().filter(a => a.status === "blocked");
    // Agent navigation (cmd-[ / cmd-]) follows the sidebar: needs-you first, then top to bottom.
    const order = new Map(all.flatMap(s => s.tabs).map((tab, i) => [tab.id, i]));
    setAgentOrder(agents().slice().sort((a, b) => (b.status === "blocked") - (a.status === "blocked") || (order.get(a.tab) ?? 0) - (order.get(b.tab) ?? 0)).map(a => a.address));
    return v_flex().size_full().min_h(0).border_t(1).border_color(t.border)
      .child(h_flex().h(34).mt(6).flex_none().mx(8).px(8).items_center().text_size(12).text_color(t.dim)
        .child(div().flex_1().child("Workspaces"))
        .when(needs.length > 0, el => el.child(h_flex().id("needs-you").mr(4).px(6).h(18).gap(4).rounded(4).items_center().cursor_pointer()
          .bg(t.blocked + "1f").text_color(t.blocked).text_size(10.5).font_semibold().tooltip("Go to the next agent that needs you")
          .on_click(() => run("pane.focus", { pane: needs[0].pane })).child(`${needs.length} need${needs.length === 1 ? "s" : ""} you`)))
        .child(iconButton(t, "ws-filter", icon("sliders", 14), this.showAll ? "Hide settled tabs" : "Show settled tabs", (_e, cx) => {
          this.showAll = !this.showAll; localStorage.setItem("showAll", String(this.showAll)); cx.notify();
        }, 22))
        .child(iconButton(t, "ws-new", chrome("plus", 14), "New workspace", () => run("space.new"), 22)))
      .child(v_flex().id("ws-list").flex_1().min_h(0).pb(8).overflow_y_scrollbar().mode("hover")
        .children(all.flatMap(s => this.spaceBlock(t, s, ps)))
        .when(all.length === 0, el => el.child(div().px(16).py(8).text_size(12).text_color(t.dim).child("No workspaces yet."))));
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
          openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "new" } });
        }))
        .child(iconButton(t, "foot-machines", chrome("server", 15), "Machines", () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } })))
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
