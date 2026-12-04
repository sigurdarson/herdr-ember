// Center column bars (title row, tab strip) and the right panel's header.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, exec, home, layout, openOverlay, panes, run, spaces, theme, window, focused } from "herdr";
import { chrome, gitFor, icon, leadPane, mark, place, programIcon, refreshGit, stop } from "./common.js";
import { tabLabel } from "./common.js";
import { toggleSidebar } from "./side.js";

const findNode = (node, id) => node?.id === id ? node : (node?.children ?? []).reduce((f, c) => f ?? findNode(c, id), null);

export function panelState() {
  const root = layout();
  const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
  return { open: Boolean(panel && !panel.hidden), active: body?.active ?? "changes" };
}
export function showPanel(child) {
  const { open, active } = panelState();
  if (open && active === child) return;
  run("layout.select", { stack: "panel-body", child });
  if (!open) run("layout.show", { id: "panel" });
}
export const hidePanel = () => run("layout.hide", { id: "panel" });

function ghost(t, id, child, label, action, size = 26) {
  return h_flex().id(id).h(size).min_w(size).px(size === 26 ? 0 : 8).gap(6).flex_none().items_center().justify_center().rounded(6)
    .text_size(12.5).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
    .when(Boolean(label), el => el.tooltip(label)).on_mouse_down("left", stop).on_click(action).child(child);
}
function outlined(t, id, children, action, tooltip) {
  return h_flex().id(id).h(26).px(9).gap(6).flex_none().items_center().rounded(6).border_1().border_color(t.border)
    .text_size(12.5).text_color(t.foreground).hover(s => s.bg(t.hover)).cursor_pointer()
    .when(Boolean(tooltip), el => el.tooltip(tooltip)).on_mouse_down("left", stop).on_click(action).children(children);
}

export class Bar {
  constructor(part, cx) {
    this.part = part;
    if (part === "title" || part === "status") {
      cx.timer.every(5000, cx => {
        if (!window()?.visible) return;
        const s = spaces().find(s => s.active);
        if (!s) return;
        const cwd = this.cwd();
        cx.spawn(async cx => { await refreshGit(cwd, s.machine); cx.notify(); });
      });
    }
  }

  cwd() {
    const s = spaces().find(s => s.active);
    const f = focused();
    return panes().find(p => p.pane === f?.pane)?.cwd || (s && place(s));
  }

  // "Tab title  space  ···"  ...  [open folder] [Commit] [panel]
  title(t) {
    const space = spaces().find(s => s.active);
    const tab = space?.tabs.find(c => c.active);
    const ps = panes();
    const sidebarHidden = Boolean(findNode(layout(), "sidebar")?.hidden);
    const mac = window()?.platform === "macos" && !window()?.fullscreen;
    const { open } = panelState();
    const cwd = this.cwd();
    const g = gitFor(cwd, space?.machine);
    return h_flex().size_full().min_w(0).items_center().gap(8).pl(sidebarHidden && mac ? 80 : 12).pr(10).border_b(1).border_color(t.border)
      .when(sidebarHidden, el => el.child(ghost(t, "show-sidebar", chrome("sidebar", 15), "Show sidebar", toggleSidebar)))
      .child(h_flex().min_w(0).flex_initial().gap(8).items_center()
        .child(div().min_w(0).truncate().text_size(13).text_color(t.foreground).child(tab ? tabLabel(tab, leadPane(tab.id, ps)) : "Herdr"))
        .when(Boolean(space), el => el.child(div().flex_none().text_size(13).text_color(t.dim).child(space.name)))
        .when(Boolean(g?.branch), el => el.child(h_flex().flex_none().gap(4).items_center().text_size(11.5).text_color(t.dim)
          .child(chrome("git-branch", 12)).child(g.branch)))
        .when(Boolean(space), el => el.child(ghost(t, "space-more", icon("more", 15), "Workspace actions",
          () => openOverlay({ mod: "menu", kind: "popup", width: 220, at: "pointer", props: { tab: "space", target: { id: space.id } } }), 22))))
      .child(div().flex_1())
      .when(Boolean(cwd) && !space?.machine, el => el.child(ghost(t, "open-folder", icon("folder-open", 15), "Open folder in Finder",
        () => exec(window()?.platform === "macos" ? "open" : "xdg-open", [cwd]))))
      .when(Boolean(g), el => el.child(outlined(t, "commit-btn", [
        icon("commit", 14).text_color(t.muted), div().child("Commit"),
        ...(g.changed ? [div().text_size(11).text_color(t.dim).child(String(g.changed))] : []),
      ], () => showPanel("changes"), "Review changes and commit")))
      .when(!open, el => el.child(ghost(t, "show-panel", chrome("panel-right", 15), "Show panel", () => showPanel("changes"))));
  }

  // Thin tab strip: small pills, the active one raised.
  tabs(t) {
    const space = spaces().find(s => s.active);
    const tabs = space?.tabs ?? [];
    const ps = panes();
    const pill = (c) => {
      const lead = leadPane(c.id, ps);
      const name = tabLabel(c, lead);
      const hover = this.hoverTab === c.id;
      return h_flex().id(`pt-${c.id}`).h(26).pl(8).pr(c.active || hover ? 4 : 10).gap(6).flex_none().max_w(220).items_center().rounded(6)
        .text_size(12.5).when(c.active, el => el.bg(t.selected).text_color(t.foreground))
        .when(!c.active, el => el.text_color(t.muted).hover(s => s.bg(t.hover)))
        .cursor_pointer().tooltip(name)
        .on_hover((over, cx) => { if (over) this.hoverTab = c.id; else if (this.hoverTab === c.id) this.hoverTab = null; cx.notify(); })
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); if (e.click_count === 2) run("tab.rename", { id: c.id }); else run("tab.select", { id: c.id }); })
        .on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .child(c.status && c.status !== "idle" ? mark(t, c.status, 11) : programIcon(lead?.program, 13, c.active ? t.foreground : t.muted) ?? icon("sparkle", 12))
        .child(div().min_w(0).truncate().child(name))
        .when(c.zoomed, el => el.child(div().text_size(10).text_color(t.accent).child("zoom")))
        .when(c.active || hover, el => el.child(h_flex().id(`pt-close-${c.id}`).size(18).flex_none().items_center().justify_center().rounded(4)
          .text_color(t.dim).hover(s => s.bg(t.raised).text_color(t.foreground)).tooltip("Close tab")
          .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); })
          .child(chrome("x", 11))));
    };
    return h_flex().id("ptabs").size_full().min_w(0).items_center().px(6).gap(2).border_b(1).border_color(t.border)
      .on_scroll_wheel(e => { const y = e.delta_lines?.y ?? 0; if (y) run(y > 0 ? "tab.prev" : "tab.next"); })
      .child(h_flex().id("ptabs-scroll").min_w(0).flex_initial().gap(2).items_center().overflow_x_scroll().children(tabs.map(pill)))
      .child(ghost(t, "tab-new", chrome("plus", 14), "New tab", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }), 24))
      .child(div().flex_1())
      .child(ghost(t, "split-right", chrome("panel-right", 14), "Split right", () => run("pane.split", { direction: "right" }), 24))
      .child(ghost(t, "split-down", chrome("panel-bottom", 14), "Split down", () => run("pane.split", { direction: "down" }), 24));
  }

  // [Files] [Changes]  ...  [hide panel]
  panelHead(t) {
    const { active } = panelState();
    const tabBtn = (id, glyph, label) => {
      const on = active === id;
      return h_flex().id(`ph-${id}`).h(26).px(8).gap(6).flex_none().items_center().rounded(6).text_size(12.5)
        .border_1().border_color(on ? t.input : "#00000000").when(on, el => el.bg(t.selected))
        .text_color(on ? t.foreground : t.muted).hover(s => s.text_color(t.foreground)).cursor_pointer()
        .on_mouse_down("left", stop).on_click(() => showPanel(id)).child(glyph).child(label);
    };
    return h_flex().size_full().items_center().gap(4).px(8).border_b(1).border_color(t.border)
      .child(tabBtn("files", icon("files", 14), "Files"))
      .child(tabBtn("changes", icon("file-diff", 14), "Changes"))
      .child(div().flex_1())
      .child(ghost(t, "hide-panel", chrome("panel-right", 15), "Hide panel", hidePanel));
  }

  // Bottom status row: machine · branch · agents · needs you  ...  folder · program
  status(t) {
    const space = spaces().find(s => s.active);
    const cwd = this.cwd();
    const g = gitFor(cwd, space?.machine);
    const f = focused();
    const pane = panes().find(p => p.pane === f?.pane);
    const list = agents();
    const working = list.filter(a => a.status === "working").length;
    const needs = list.filter(a => a.status === "blocked");
    const sep = () => div().text_color(t.dim).child("·");
    const item = (id, children, action, tooltip) => h_flex().id(id).h(22).px(6).gap(6).flex_none().items_center().rounded(5)
      .when(Boolean(action), el => el.cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(action))
      .when(Boolean(tooltip), el => el.tooltip(tooltip)).children(children);
    const machine = space?.machine;
    const h = home();
    const path = cwd && h && cwd.startsWith(h) ? "~" + cwd.slice(h.length) : cwd;
    return h_flex().size_full().min_w(0).items_center().px(8).gap(2).border_t(1).border_color(t.border).text_size(12).text_color(t.muted)
      .child(item("st-machine", [chrome(machine ? "server" : "monitor", 13), div().child(machine ?? "This computer")],
        () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } }), "Machines"))
      .when(Boolean(g?.branch), el => el.child(sep()).child(item("st-branch", [
        chrome("git-branch", 13), div().child(g.branch),
        ...(g.ahead ? [div().text_color(t.dim).child(`↑${g.ahead}`)] : []),
        ...(g.behind ? [div().text_color(t.dim).child(`↓${g.behind}`)] : []),
        ...(g.changed ? [div().text_color(t.blocked).child(`${g.changed} changed`)] : []),
      ], () => showPanel("changes"), "Show changes")))
      .child(sep())
      .child(item("st-agents", [
        div().child(`${list.length} agent${list.length === 1 ? "" : "s"}`),
        ...(working ? [div().text_color(t.working).child(`${working} working`)] : []),
      ], list.length ? () => run("agent.next") : null, list.length ? "Next agent" : null))
      .when(needs.length > 0, el => el.child(sep()).child(item("st-needs", [div().text_color(t.blocked).child(`${needs.length} need${needs.length === 1 ? "s" : ""} you`)],
        () => run("pane.focus", { pane: needs[0].pane }), "Go to the agent that needs you")))
      .child(div().flex_1())
      .when(Boolean(pane?.program?.name), el => el.child(div().flex_none().px(6).text_color(t.dim).child(pane.program.name)))
      .when(Boolean(path), el => el.child(div().min_w(0).max_w(360).truncate().px(6).text_color(t.dim).child(path)));
  }

  render() {
    const t = theme();
    if (this.part === "title") return this.title(t);
    if (this.part === "status") return this.status(t);
    if (this.part === "tabs") return this.tabs(t);
    return this.panelHead(t);
  }
}
