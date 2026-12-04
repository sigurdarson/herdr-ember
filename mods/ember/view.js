// Workspace list view options, shared by the sidebar and its view menu (saved in shared.json).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props, setShared, shared, spaces } from "herdr";
import { chrome } from "./common.js";

const DEFAULTS = { sort: "manual", settled: false, idle: true, git: true, folded: [] };
export const view = () => ({ ...DEFAULTS, ...(shared("ember.view") ?? {}) });
export const setView = (patch) => setShared("ember.view", { ...view(), ...patch });
export const changedView = () => { const v = view(); return v.sort !== "manual" || v.settled || !v.idle || !v.git; };

export function toggleFold(id) {
  const folded = new Set(view().folded);
  if (folded.has(id)) folded.delete(id); else folded.add(id);
  setView({ folded: [...folded] });
}

// Newest activity first: a space's latest tab change.
export const recent = (s) => Math.max(0, ...s.tabs.map(t => Math.max(t.changed_at ?? 0, t.working_since ?? 0)));

export class ViewMenu {
  constructor(cx) { this.handle = cx.focus_handle(); this.handle.focus(); }

  render(t) {
    const v = view();
    const close = () => closeOverlay(props()?.overlay);
    const heading = (text) => div().px(8).pt(6).pb(2).text_size(11).text_color(t.dim).child(text);
    const row = (id, label, checked, action, keepOpen = true) => h_flex().id(id).h(30).px(8).gap(9).rounded(7).items_center().flex_none()
      .text_color(t.foreground).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click((_e, cx) => { action(); if (!keepOpen) close(); cx.notify(); })
      .child(div().flex_1().truncate().child(label))
      .when(checked, el => el.child(chrome("check", 14).text_color(t.accent)));
    const sep = () => div().mx(7).my(4).h(1).bg(t.border);
    const ids = spaces().map(s => s.id);
    return v_flex().id("ember-view-menu").track_focus(this.handle).w_full().p(5).text_size(12.8)
      .on_key_down((e, cx) => { if (e.key === "escape") { close(); cx.stop_propagation(); } })
      .child(heading("Sort workspaces"))
      .child(row("v-manual", "Manual order", v.sort === "manual", () => setView({ sort: "manual" })))
      .child(row("v-recent", "Recent activity", v.sort === "recent", () => setView({ sort: "recent" })))
      .child(sep())
      .child(heading("Show"))
      .child(row("v-idle", "Idle tabs", v.idle, () => setView({ idle: !v.idle })))
      .child(row("v-settled", "Settled tabs", v.settled, () => setView({ settled: !v.settled })))
      .child(row("v-git", "Git details", v.git, () => setView({ git: !v.git })))
      .child(sep())
      .child(row("v-collapse", "Collapse all", false, () => setView({ folded: ids }), false))
      .child(row("v-expand", "Expand all", false, () => setView({ folded: [] }), false))
      .when(changedView(), el => el.child(sep()).child(row("v-reset", "Reset view", false,
        () => setShared("ember.view", { ...DEFAULTS, folded: view().folded }), false)));
  }
}
