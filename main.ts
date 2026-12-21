import { App, ItemView, MarkdownRenderChild, Notice, Plugin, TFile, WorkspaceLeaf, moment } from "obsidian";

// Each note keeps its own time log in the frontmatter property "time-log". One line for each time record:
//   "2026-12-20 09:00 - 10:30"               (end on the same day)
//   "2026-12-20 23:00 - 2026-12-21 01:00"    (end on a different day)
//   "2026-12-20 09:00 -"                     (the timer runs)
interface Entry { file: TFile; start: number; end?: number; }

const VIEW = "work-timer-view";
const KEY = "time-log";
const F = "YYYY-MM-DD HH:mm";
const LINE = /^\s*(\d{4}-\d\d-\d\d \d\d?:\d\d)\s*-\s*(?:(\d{4}-\d\d-\d\d) )?(\d\d?:\d\d)?\s*$/;
const fmt = (ms: number) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}h ${m % 60}m`; };
const dur = (e: Entry) => (e.end ?? Date.now()) - e.start;
const clock = (ms: number) => { const t = Math.floor(ms / 1000); return [t / 3600, t / 60 % 60, t % 60].map(x => String(Math.floor(x)).padStart(2, "0")).join(":"); };
const sum = (items: Entry[]) => items.reduce((s, e) => s + dur(e), 0);
const list = (v: unknown) => [v ?? []].flat(); // The property can be one text or a list.

function parse(line: unknown) {
  const m = String(line).match(LINE);
  if (!m) return;
  const start = moment(m[1], F).valueOf();
  if (!m[3]) return { start };
  const end = moment(`${m[2] ?? m[1].slice(0, 10)} ${m[3]}`, F);
  if (!m[2] && end.valueOf() < start) end.add(1, "day"); // "23:00 - 01:00" ends on the next day.
  return { start, end: end.valueOf() };
}

// The entries that start in the n days from the first day.
const inDays = (items: Entry[], first: moment.Moment, n: number) =>
  items.filter(e => e.start >= first.valueOf() && e.start < first.clone().add(n, "days").valueOf());

export default class WorkTimer extends Plugin {
  status!: HTMLElement;
  blocks = new Set<() => void>(); // Code blocks to draw again in refresh().

  // All entries of all notes. Obsidian keeps the frontmatter in its cache, so this does not read the files.
  entries(): Entry[] {
    return this.app.vault.getMarkdownFiles().flatMap(file =>
      list(this.app.metadataCache.getFileCache(file)?.frontmatter?.[KEY])
        .flatMap(l => { const e = parse(l); return e ? [{ file, ...e }] : []; }));
  }
  active() { return this.entries().find(e => !e.end); }

  async onload() {
    this.status = this.addStatusBarItem();
    this.registerView(VIEW, leaf => new TimerView(leaf, this));
    this.addRibbonIcon("timer", "Open work timer", () => this.openView());
    this.addCommand({ id: "toggle", name: "Start or stop timer on this note", callback: () => this.toggle() });
    this.addCommand({ id: "stop", name: "Stop timer", callback: () => this.stop() });
    this.addCommand({ id: "open", name: "Open view", callback: () => this.openView() });
    // Draw again when a note changes (also from Sync), or when a note is renamed or deleted.
    this.registerEvent(this.app.metadataCache.on("changed", () => this.refresh()));
    this.registerEvent(this.app.vault.on("rename", () => this.refresh()));
    this.registerEvent(this.app.vault.on("delete", () => this.refresh()));
    this.registerInterval(window.setInterval(() => this.refresh(), 30000));
    // The clocks in code blocks change each second.
    this.registerInterval(window.setInterval(() => document.querySelectorAll<HTMLElement>(".wt-clock")
      .forEach(c => c.setText(clock(Date.now() - Number(c.dataset.start)))), 1000));
    this.app.workspace.onLayoutReady(() => this.refresh());

    // Summary block in a note: ```work-timer```. The text is "day" or "week" and an optional date,
    // "task" for the time of this note, or "usage" for the time of all notes.
    this.registerMarkdownCodeBlockProcessor("work-timer", (src, el, ctx) => {
      const range = { days: 7 }; // The selected tab. It stays when the block draws again.
      const draw = () => {
        const [mode, date] = src.trim().split(/\s+/);
        const file = this.app.vault.getFileByPath(ctx.sourcePath);
        if (mode === "task" && file) return usage(this, el, this.entries().filter(e => e.file === file), range, file);
        if (mode === "usage") return usage(this, el, this.entries(), range, undefined, date === "heatmap");
        const name = ctx.sourcePath.split("/").pop()!.replace(/\.md$/, "");
        const m = moment(date ?? name, "YYYY-MM-DD", true);
        const last = (m.isValid() ? m : moment()).startOf("day");
        const week = mode === "week", first = last.clone().subtract(week ? 6 : 0, "days");
        const items = inDays(this.entries(), first, week ? 7 : 1);
        el.empty();
        el.addClass("wt-view");
        total(el, week ? `${first.format("D MMM")} to ${last.format("D MMM")}` : last.format("ddd D MMM"), items, "wt-head");
        rows(this.app, el, items);
      };
      draw();
      this.blocks.add(draw);
      const child = new MarkdownRenderChild(el); // Stops the updates when the block closes.
      child.register(() => this.blocks.delete(draw));
      ctx.addChild(child);
    });
  }

  // Start the timer on the note. If the timer runs, stop it first. If it ran on this note, only stop it.
  async toggle(file = this.app.workspace.getActiveFile()) {
    const a = this.active();
    if (a) await this.stop(a);
    if (!file || file.extension !== "md") { if (!a) new Notice("Open a note to start the timer."); return; }
    if (a?.file === file) return;
    await this.app.fileManager.processFrontMatter(file, fm => { fm[KEY] = [...list(fm[KEY]), `${moment().format(F)} -`]; });
    new Notice(`Started: ${file.basename}`);
  }

  async stop(e = this.active()) {
    if (!e) return new Notice("No timer runs.");
    const s = moment(e.start), end = moment().startOf("minute");
    await this.app.fileManager.processFrontMatter(e.file, fm => {
      const log = list(fm[KEY]), i = log.findIndex(l => { const p = parse(l); return p && !p.end; });
      if (i < 0) return;
      if (end.isAfter(s)) log[i] = `${s.format(F)} - ${end.format(end.isSame(s, "day") ? "HH:mm" : F)}`;
      else log.splice(i, 1); // Less than 1 minute: keep no record.
      fm[KEY] = log;
    });
    new Notice(`Stopped: ${e.file.basename} ${fmt(end.valueOf() - e.start)}`);
  }

  refresh() {
    const e = this.active();
    this.status.setText(e ? `⏱ ${e.file.basename} ${fmt(dur(e))}` : "");
    // A leaf of this type can hold a placeholder while it is hidden. Only a real TimerView has render().
    this.app.workspace.getLeavesOfType(VIEW).forEach(l => { if (l.view instanceof TimerView) l.view.render(); });
    this.blocks.forEach(draw => draw());
  }

  async openView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false)!;
      await leaf.setViewState({ type: VIEW, active: true });
    }
    this.app.workspace.revealLeaf(leaf);
  }
}

class TimerView extends ItemView {
  #days = new Map<number, boolean>(); // Keeps the open days when the view draws again.
  constructor(leaf: WorkspaceLeaf, private plugin: WorkTimer) { super(leaf); }
  getViewType() { return VIEW; }
  getDisplayText() { return "Work timer"; }
  getIcon() { return "timer"; }
  async onOpen() { this.render(); }

  render() {
    const el = this.contentEl, all = this.plugin.entries(), a = all.find(e => !e.end);
    el.empty();
    el.addClass("wt-view");

    const bar = el.createDiv("wt-bar");
    bar.createSpan({ text: a ? `${a.file.basename}: ${fmt(dur(a))}` : "No timer runs." });
    bar.createEl("button", { text: a ? "Stop" : "Start" }).onclick = () => a ? this.plugin.stop(a) : this.plugin.toggle();

    el.createEl("h4", { text: "Days" });
    const today = moment().startOf("day");
    for (let i = 0; i < 7; i++) {
      const d = today.clone().subtract(i, "days"), t = d.valueOf(), items = inDays(all, d, 1);
      const box = el.createEl("details", { cls: "wt-day" });
      box.open = this.#days.get(t) ?? i === 0;
      box.ontoggle = () => this.#days.set(t, box.open);
      const s = box.createEl("summary");
      s.createSpan({ text: i === 0 ? "Today" : d.format("ddd D MMM") });
      s.createSpan({ text: fmt(sum(items)) });
      rows(this.app, box, items);
    }

    total(el, "Last 7 days", inDays(all, today.clone().subtract(6, "days"), 7), "wt-head wt-section");
    rows(this.app, el, inDays(all, today.clone().subtract(6, "days"), 7));
    total(el, "All time", all, "wt-head wt-section");
    rows(this.app, el, all);
  }
}

// A clock, 3 totals, tabs for the range and a column for each day of the range. With heat, also a heatmap of 16 weeks.
// With a file: the entries of that note and a Start or Stop button. Without: all entries and the notes of the range.
function usage(plugin: WorkTimer, el: HTMLElement, items: Entry[], range: { days: number }, file?: TFile, heat = false) {
  const a = items.find(e => !e.end), today = moment().startOf("day");
  el.empty();
  el.addClass("wt-view");

  const bar = el.createDiv("wt-bar"), info = bar.createDiv();
  if (a) {
    info.createDiv({ cls: "wt-clock", text: clock(dur(a)) }).dataset.start = String(a.start);
    info.createDiv({ cls: "wt-sub", text: `${file ? "" : `${a.file.basename} · `}Started ${moment(a.start).format("HH:mm")}` });
  } else info.createDiv({ cls: "wt-sub", text: "No timer runs." });
  if (a || file) bar.createEl("button", { text: a ? "Stop" : "Start", cls: a ? "mod-warning" : "mod-cta" })
    .onclick = () => a ? plugin.stop(a) : plugin.toggle(file);

  const tiles = el.createDiv("wt-tiles");
  ([["Today", inDays(items, today, 1)], ["Last 7 days", inDays(items, today.clone().subtract(6, "days"), 7)], ["All time", items]] as const)
    .forEach(([label, x]) => { const t = tiles.createDiv("wt-tile"); t.createEl("small", { text: label }); t.createEl("b", { text: fmt(sum(x)) }); });

  // "All" starts on the day of the first entry. A long range puts more than 1 day in a column, so there are at most 60 columns.
  const oldest = Math.min(today.valueOf(), ...items.map(e => e.start));
  const n = range.days || Math.max(today.diff(moment(oldest).startOf("day"), "days") + 1, 7), size = Math.ceil(n / 60);
  const first = today.clone().subtract(n - 1, "days"), shown = inDays(items, first, n);
  const head = el.createDiv("wt-range"), tabs = head.createDiv("wt-tabs");
  for (const [label, days] of [["7d", 7], ["30d", 30], ["All", 0]] as const)
    tabs.createSpan({ text: label, cls: days === range.days ? "is-active" : "" }).onclick = () => { range.days = days; usage(plugin, el, items, range, file, heat); };
  head.createSpan({ text: `${fmt(sum(shown))} · avg ${fmt(sum(shown) / n)}/day` });

  const cols: { d: moment.Moment; ms: number }[] = [];
  for (const d = first.clone(); !d.isAfter(today); d.add(size, "days")) cols.push({ d: d.clone(), ms: sum(inDays(shown, d, size)) });
  const max = Math.max(...cols.map(c => c.ms), 1), chart = el.createDiv("wt-cols");
  cols.forEach(({ d, ms }) => chart.createDiv({ cls: "wt-col", attr: { "aria-label": `${d.format("ddd D MMM")}: ${fmt(ms)}` } })
    .createDiv("wt-fill").style.height = `${(ms / max) * 100}%`);
  const legend = el.createDiv("wt-legend");
  legend.createSpan({ text: first.format("D MMM") });
  legend.createSpan({ text: "Today" });

  // A row for each day of the week and a column for each week. A darker cell is more time.
  if (heat) {
    const start = today.clone().startOf("week").subtract(15, "weeks"), cells = [];
    for (const d = start.clone(); !d.isAfter(today); d.add(1, "day")) cells.push({ d: d.clone(), ms: sum(inDays(items, d, 1)) });
    el.createDiv({ cls: "wt-head wt-section", text: "Last 16 weeks" });
    const top = Math.max(...cells.map(c => c.ms), 1), map = el.createDiv("wt-heat");
    cells.forEach(({ d, ms }) => map.createDiv({ cls: ms ? "wt-cell" : "wt-cell wt-zero", attr: { "aria-label": `${d.format("ddd D MMM")}: ${fmt(ms)}` } })
      .style.opacity = String(ms ? 0.3 + 0.7 * ms / top : 1));
  }

  if (!file) { total(el, "Notes", shown, "wt-head wt-section"); rows(plugin.app, el, shown); }
}

function total(el: HTMLElement, label: string, items: Entry[], cls: string) {
  const r = el.createDiv({ cls: `wt-row ${cls}` });
  r.createSpan({ text: label });
  r.createSpan({ text: fmt(sum(items)) });
}

// One row for each note, with its total. The largest total is first. Click a name to open the note.
function rows(app: App, el: HTMLElement, items: Entry[]) {
  if (!items.length) { el.createDiv({ cls: "wt-empty", text: "No time recorded." }); return; }
  const totals = new Map<TFile, number>();
  items.forEach(e => totals.set(e.file, (totals.get(e.file) ?? 0) + dur(e)));
  [...totals].sort((x, y) => y[1] - x[1]).forEach(([file, ms]) => {
    const r = el.createDiv({ cls: "wt-row wt-note" });
    r.createSpan({ text: file.basename, cls: "wt-link" }).onclick = ev => app.workspace.getLeaf(ev.ctrlKey || ev.metaKey).openFile(file);
    r.createSpan({ text: fmt(ms) });
  });
}
