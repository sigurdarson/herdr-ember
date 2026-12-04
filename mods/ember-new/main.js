// New project: clone a GitHub repo (paste a URL or pick a recent one), open a local folder,
// or start in your home folder. Clones go to a location you choose (default ~/Documents/Development).
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { closeOverlay, exec, home, pickFolder, props, run, spaces, theme } from "herdr";

const DEFAULT_LOCATION = "~/Documents/Development";
const cache = globalThis[Symbol.for("ember.new.repos")] ??= { repos: null };

const expand = (p) => p.replace(/^~(?=\/|$)/, home());
const tidy = (p) => { const h = home(); return p.startsWith(h) ? "~" + p.slice(h.length) : p; };
// "owner/name", "https://github.com/owner/name(.git)", "git@github.com:owner/name.git" -> folder name.
const nameOf = (src) => src.trim().replace(/\/+$/, "").replace(/\.git$/, "").split(/[/:]/).pop();
const isUrl = (src) => /^(https?:\/\/|git@|ssh:\/\/)/.test(src.trim());

export default class NewProject extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.repos = cache.repos ?? [];
    this.loading = !cache.repos;
    this.filter = "";
    this.busy = false;
    this.error = "";
    this.url = InputState.new({ placeholder: "https://github.com/user/repo.git or owner/repo" });
    this.search = InputState.new({ placeholder: "Search repos" });
    this.location = InputState.new({ value: localStorage.getItem("location") ?? DEFAULT_LOCATION });
    this.url.on("change", (_e, cx) => { this.error = ""; cx.notify(); });
    this.url.on("submit", (_e, cx) => this.clone(cx));
    this.search.on("change", (_e, cx) => { this.filter = this.search.value().toLowerCase(); cx.notify(); });
    this.search.on("submit", (_e, cx) => { const first = this.shown()[0]; if (first) { this.url.set_value(first); this.clone(cx); } });
    this.location.on("change", (_e, cx) => { this.error = ""; cx.notify(); });
    this.url.focus();
    cx.spawn(async cx => {
      try {
        // Your repos and your organisations', most recently pushed first.
        const r = await exec("gh", ["api", "user/repos?sort=pushed&per_page=60", "--jq", ".[].full_name"], { timeout: 15000 });
        if (r.code === 0) this.repos = cache.repos = r.stdout.split("\n").filter(Boolean);
        else if (!this.repos.length) this.note = "Sign in with `gh auth login` to see your GitHub repos.";
      } catch { if (!this.repos.length) this.note = "Install the GitHub CLI (gh) to see your repos."; }
      this.loading = false;
      cx.notify();
    });
  }

  close() { closeOverlay(props()?.overlay); }
  shown() { return this.repos.filter(r => !this.filter || r.toLowerCase().includes(this.filter)); }

  open(folder) {
    const open = spaces().find(s => s.folder === folder);
    this.close();
    if (open) run("space.select", { id: open.id });
    else run("space.new", { folder });
  }

  clone(cx) {
    const src = this.url.value().trim();
    if (this.busy) return;
    if (!src) { this.error = "Paste a repository URL or pick one below."; cx.notify(); return; }
    const location = expand(this.location.value().trim() || DEFAULT_LOCATION).replace(/\/+$/, "");
    const dest = `${location}/${nameOf(src)}`;
    this.busy = true; this.error = ""; cx.notify();
    cx.spawn(async cx => {
      try {
        localStorage.setItem("location", tidy(location));
        await exec("mkdir", ["-p", location]);
        // Already there: open it instead of cloning again.
        const there = await exec("git", ["-C", dest, "rev-parse", "--show-toplevel"]);
        if (there.code === 0) return this.open(dest);
        const r = isUrl(src)
          ? await exec("git", ["clone", src, dest], { timeout: 600000 })
          : await exec("gh", ["repo", "clone", src, dest], { timeout: 600000 });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop() || "Clone failed.");
        this.open(dest);
      } catch (e) { this.error = String(e.message ?? e); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  field(t, state, id, extra) {
    return h_flex().id(id).h(32).px(10).gap(8).items_center().rounded(7).border_1().border_color(t.input).bg(t.background)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(Input.new(state).flex_1().h_full().text_size(12.8).text_color(t.foreground))
      .when(Boolean(extra), el => el.child(extra));
  }

  button(t, id, label, action, primary = false, disabled = false) {
    return h_flex().id(id).h(32).px(12).gap(6).flex_none().items_center().justify_center().rounded(7).text_size(12.5)
      .when(primary, el => el.bg(disabled ? t.raised : t.solid).text_color(disabled ? t.dim : t.solid_foreground).font_weight(500))
      .when(!primary, el => el.border_1().border_color(t.border).text_color(t.foreground).hover(s => s.bg(t.hover)))
      .when(!disabled, el => el.cursor_pointer().on_click(action)).child(label);
  }

  render(cx) {
    const t = theme();
    const label = (text) => div().text_size(12).text_color(t.muted).font_weight(500).child(text);
    const shown = this.shown();
    const picked = this.url.value().trim();
    return v_flex().id("ember-new").track_focus(this.handle).size_full().p(16).gap(10).text_size(12.8).text_color(t.foreground)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.close(); cx.stop_propagation(); } })
      .child(div().text_size(15).font_weight(600).child("New project"))
      .child(label("Repository"))
      .child(this.field(t, this.url, "np-url"))
      .child(label("Recent repos"))
      .child(v_flex().flex_1().min_h(120).rounded(8).border_1().border_color(t.border).overflow_hidden()
        .child(h_flex().h(32).px(10).gap(8).items_center().border_b(1).border_color(t.border)
          .child(svg("mods/workspace-chrome/search.svg").size(14).text_color(t.dim))
          .child(Input.new(this.search).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
        .child(v_flex().id("np-repos").flex_1().min_h(0).p(4).overflow_y_scrollbar()
          .when(this.loading && !shown.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child("Loading your repos…")))
          .when(!this.loading && !shown.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.note ?? "No repos match.")))
          .children(shown.map((r, i) => {
            const [owner] = r.split("/");
            return h_flex().id(`np-r-${i}`).h(28).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
              .when(picked === r, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
              .on_click((e, cx) => { this.url.set_value(r); this.error = ""; if (e.click_count === 2) this.clone(cx); cx.notify(); })
              .child(h_flex().size(16).flex_none().rounded(4).bg(t.raised).items_center().justify_center()
                .text_size(9).font_weight(700).text_color(t.muted).child(owner.slice(0, 2).toUpperCase()))
              .child(div().flex_1().min_w(0).truncate().child(r));
          }))))
      .child(label("Location"))
      .child(h_flex().gap(8)
        .child(div().flex_1().min_w(0).child(this.field(t, this.location, "np-loc")))
        .child(this.button(t, "np-browse", "Browse", (_e, cx) => cx.spawn(async cx => {
          const f = await pickFolder({ prompt: "Clone here" });
          if (f) { this.location.set_value(tidy(f)); cx.notify(); }
        }))))
      .when(Boolean(this.error), el => el.child(div().text_size(12).text_color(t.ansi1).child(this.error)))
      .child(h_flex().pt(4).gap(8).items_center()
        .child(this.button(t, "np-folder", "Open folder…", (_e, cx) => cx.spawn(async () => {
          const f = await pickFolder({ prompt: "Open" });
          if (f) this.open(f);
        })))
        .child(this.button(t, "np-home", "Home", () => { this.close(); run("space.new", { folder: home() }); }))
        .child(div().flex_1())
        .child(this.button(t, "np-cancel", "Cancel", () => this.close()))
        .child(this.button(t, "np-clone", this.busy ? "Cloning…" : "Clone", (_e, cx) => this.clone(cx), true, this.busy || !picked)));
  }
}
