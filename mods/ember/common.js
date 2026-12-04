// Shared bits for the Ember layout: icons, labels, dates, git status per folder.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, keys, layout, panes, settings, shared, window } from "herdr";

export const icon = (name, size = 15) =>
  svg(name.includes("/") ? name : `mods/ember/icons/${name}.svg`).size(size).flex_none();
export const chrome = (name, size = 15) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

export const stop = (_e, cx) => cx.stop_propagation();

// The one icon button: always square. 26px with a 15px icon in bars and footers,
// 22px with a 13px icon inside list rows.
export const ICON = 26, SMALL = 22;
export function iconButton(t, id, glyph, label, action, size = ICON) {
  return h_flex().id(id).size(size).flex_none().items_center().justify_center().rounded(size >= ICON ? 6 : 5)
    // Small buttons sit inside rows that already turn `hover`/`selected` grey, so theirs is lighter.
    .text_color(t.dim).hover(s => s.bg(size >= ICON ? t.hover : t.input).text_color(t.foreground)).cursor_pointer()
    .when(Boolean(label), el => el.tooltip(label)).on_mouse_down("left", stop).on_click(action).child(glyph);
}

// Same title rules as the shipped tab bar: a tab Herdr named follows its agent's live title.
const clean = s => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
export function leadPane(tabId, ps = panes()) {
  return ps.find(p => p.tab === tabId && p.program?.agent) ?? ps.find(p => p.tab === tabId && p.focused) ?? ps.find(p => p.tab === tabId);
}
export function tabLabel(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

export function programIcon(program, size, color) {
  if (!program?.icon) return null;
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(color) : image(program.icon).size(size).flex_none();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "now", "12m", "3h", then a short date ("Nov 3").
export function when(ms) {
  if (!ms) return "";
  const diff = Date.now() - ms;
  if (diff < 60000) return "now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

// Status mark: spinner while working, a dot otherwise (grey when idle).
export function mark(t, status, size = 12) {
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(size).text_color(t.working).spin(900));
  const color = status === "blocked" ? t.blocked : status === "done" ? t.done : t.idle;
  return slot.child(div().size(status ? 6 : 5).rounded_full().bg(color));
}

// Space colors: the same store as Herdr's sidebar menu, so "Color" there works here too.
const STRONG = { ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84" };
const ORDER = ["ansi3", "ansi5", "ansi4", "ansi2", "ansi1", "ansi6"];
export function spaceColor(space) {
  const chosen = shared("space.colors")?.[space.id];
  if (typeof chosen === "string" && /^#[0-9a-f]{6}$/i.test(chosen)) return chosen;
  if (chosen && STRONG[chosen]) return STRONG[chosen];
  let h = 0;
  for (const c of space.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return STRONG[ORDER[h % ORDER.length]];
}
const EMOJI = /^\p{Extended_Pictographic}️?/u;
export function spaceMark(space, size = 16) {
  const letter = EMOJI.exec(space.name)?.[0] ?? ([...space.name.replace(/^[~./]+/, "")][0]?.toUpperCase() ?? "~");
  return h_flex().size(size).flex_none().rounded(4).bg(spaceColor(space)).items_center().justify_center()
    .text_size(size * 0.6).font_bold().text_color("#ffffff").child(letter);
}

// Where a space is now: its first terminal's live folder, else where it was made.
export function place(space, ps = panes()) {
  const tabs = new Set(space.tabs.map(t => t.id));
  return ps.find(p => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
}

export function shortcut(action) {
  const all = keys();
  const k = (all.find(b => b.section === "layout:ember" && b.action === action) ?? all.find(b => b.section === "global" && b.action === action))?.keys;
  if (!k) return "";
  const mac = window()?.platform === "macos";
  const map = mac ? { cmd: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧" } : { cmd: "Super+", ctrl: "Ctrl+", alt: "Alt+", shift: "Shift+" };
  return k.split("-").map((p, i, all) => i < all.length - 1 ? map[p] ?? p : p.length === 1 ? p.toUpperCase() : p).join("");
}

// A repo's name from its git folder: the folder holding .git, or a bare repo's own name.
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
export function repoName(common) {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
}

// git status per (machine, folder), shared by every copy; refreshed at most every 10 s.
const store = globalThis[Symbol.for("ember.git.v1")] ??= new Map();
export function gitFor(cwd, on) {
  return cwd ? store.get(JSON.stringify([on ?? null, cwd]))?.value ?? null : null;
}
// Whether this folder has been looked at yet (null from gitFor can mean "not a repo" or "not yet").
export function gitKnown(cwd, on) {
  const e = cwd ? store.get(JSON.stringify([on ?? null, cwd])) : null;
  return Boolean(e?.done);
}
export async function refreshGit(cwd, on) {
  if (!cwd) return null;
  const key = JSON.stringify([on ?? null, cwd]);
  const entry = store.get(key);
  if (entry && (entry.busy || Date.now() - entry.at < 10000)) return entry.value;
  // `done` carries over: a folder checked once stays known while it is checked again.
  const next = { at: Date.now(), busy: true, value: entry?.value ?? null, done: entry?.done ?? false };
  store.set(key, next);
  try {
    const r = await exec("git", ["--no-optional-locks", "status", "--porcelain=v2", "--branch", "--untracked-files=all"], { cwd, on, timeout: 8000 });
    if (r.code !== 0) next.value = null;
    else {
      const v = { branch: null, ahead: 0, behind: 0, changed: 0 };
      for (const line of r.stdout.split("\n")) {
        if (line.startsWith("# branch.head ")) v.branch = line.slice(14);
        else if (line.startsWith("# branch.ab ")) {
          const [, a, b] = /\+(\d+) -(\d+)/.exec(line) ?? [];
          v.ahead = +a || 0; v.behind = +b || 0;
        } else if (line && !line.startsWith("#")) v.changed++;
      }
      // Which repo this folder belongs to, so worktrees can group under their project.
      const rp = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], { cwd, on, timeout: 8000 });
      if (rp.code === 0) {
        const [common, top] = rp.stdout.trim().split("\n");
        v.common = common; v.top = top;
        v.linked = common !== `${top}/.git`;
        v.repo = repoName(common);
      }
      next.value = v;
    }
  } catch { next.value = null; }
  next.busy = false;
  next.done = true;
  next.at = Date.now();
  return next.value;
}

// Left edge for a 26px icon button (15px icon, so 5.5px inset) whose icon sits after the macOS window
// buttons with the same gap as between the window edge and the red button. The window buttons are
// native: they span about 50pt from traffic_lights[0] and don't follow zoom, while mod px do.
export function afterLights() {
  const x = layout()?.traffic_lights?.[0] ?? 14;
  return Math.max(8, (x + 50 + x) / (settings().zoom || 1) - 5.5);
}

// The sidebar groups workspaces by git repo; this is a workspace's group (and fold) key.
export function groupKey(space, ps = panes()) {
  const g = gitFor(place(space, ps), space.machine);
  return g?.common ? JSON.stringify([space.machine ?? null, g.common]) : `space-${space.id}`;
}

