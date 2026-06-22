import { LABELS } from "./shared/detect.js";
import { getLibrary, clearLibrary } from "./shared/library.js";
import type {
  AwsFinding,
  LibraryEntry,
  Message,
  Settings,
  TabReport,
} from "./shared/types.js";
import { DEFAULT_SETTINGS } from "./shared/types.js";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const els = {
  status: $("status"),
  statusText: $("statusText"),
  favicon: $<HTMLImageElement>("favicon"),
  host: $("host"),
  siteSecure: $("siteSecure"),
  rescanBtn: $<HTMLButtonElement>("rescanBtn"),
  tabs: Array.from(document.querySelectorAll<HTMLButtonElement>(".tab")),
  underline: $("tabUnderline"),
  badgeBuckets: $("badgeBuckets"),
  badgeAws: $("badgeAws"),
  views: {
    buckets: $("viewBuckets"),
    aws: $("viewAws"),
    settings: $("viewSettings"),
  } as Record<string, HTMLElement>,
  count: $<HTMLDivElement>("count"),
  chips: $("chips"),
  results: $("results"),
  empty: $("empty"),
  copyAllBtn: $<HTMLButtonElement>("copyAllBtn"),
  otherList: $("otherList"),
  otherEmpty: $("otherEmpty"),
  optResources: $<HTMLInputElement>("optResources"),
  optDeep: $<HTMLInputElement>("optDeep"),
  optOther: $<HTMLInputElement>("optOther"),
  toast: $("toast"),
  libraryBtn: $<HTMLButtonElement>("libraryBtn"),
  libraryCount: $("libraryCount"),
  libraryOverlay: $("libraryOverlay"),
  libraryBack: $<HTMLButtonElement>("libraryBack"),
  libraryClear: $<HTMLButtonElement>("libraryClear"),
  libraryFilters: $("libraryFilters"),
  libraryList: $("libraryList"),
  cntAll: $("cntAll"),
  cntS3: $("cntS3"),
};

let libraryFilter: "all" | "s3" = "all";

let settings: Settings = { ...DEFAULT_SETTINGS };
let currentTabId: number | undefined;
let buckets: AwsFinding[] = [];
let others: AwsFinding[] = [];
let activeTab = "buckets";

function toast(msg: string): void {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  setTimeout(() => els.toast.classList.remove("show"), 1500);
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied!");
  } catch {
    toast("Copy failed");
  }
}

function send<T = Message>(message: Message): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

function setStatus(state: "scanning" | "live" | "idle", text: string): void {
  els.status.className = `status ${state}`;
  els.statusText.textContent = text;
}

function moveUnderline(tabBtn: HTMLButtonElement): void {
  const navRect = tabBtn.parentElement!.getBoundingClientRect();
  const rect = tabBtn.getBoundingClientRect();
  const width = rect.width * 0.5;
  const left = rect.left - navRect.left + (rect.width - width) / 2;
  els.underline.style.width = `${width}px`;
  els.underline.style.transform = `translateX(${left}px)`;
}

function selectTab(name: string): void {
  if (name === activeTab) return;
  activeTab = name;
  for (const btn of els.tabs) {
    const on = btn.dataset.tab === name;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-selected", String(on));
    if (on) moveUnderline(btn);
  }
  for (const [key, view] of Object.entries(els.views)) {
    const on = key === name;
    view.classList.toggle("is-active", on);
    view.hidden = !on;
  }
}

function bucketCard(f: AwsFinding, index: number): HTMLElement {
  const card = document.createElement("div");
  card.className = "card";
  card.dataset.id = f.id;
  card.style.animationDelay = `${Math.min(index * 30, 240)}ms`;

  const top = document.createElement("div");
  top.className = "card-top";

  const name = document.createElement("span");
  name.className = "bucket-name";
  name.textContent = f.name;
  name.title = `Open ${f.url}`;
  name.setAttribute("role", "link");
  name.tabIndex = 0;
  const open = () => void chrome.tabs.create({ url: f.url });
  name.addEventListener("click", open);
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  });

  const copyBtn = document.createElement("button");
  copyBtn.className = "copy-btn";
  copyBtn.textContent = "Copy";
  copyBtn.addEventListener("click", () => copy(f.url));

  top.append(name, copyBtn);

  const meta = document.createElement("div");
  meta.className = "card-meta";

  const region = document.createElement("span");
  region.className = "tag region";
  region.textContent = f.region ?? "us-east-1";
  meta.append(region);

  if (f.style) {
    const style = document.createElement("span");
    style.className = "tag style";
    style.textContent = f.style;
    meta.append(style);
  }

  const src = document.createElement("span");
  src.className = "tag";
  src.textContent = f.source;
  meta.append(src);

  card.append(top, meta);

  return card;
}

function renderChips(): void {
  const counts = new Map<string, number>();
  for (const f of others) counts.set(f.type, (counts.get(f.type) ?? 0) + 1);
  els.chips.textContent = "";
  for (const [type, n] of counts) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `${LABELS[type as AwsFinding["type"]]} <b>${n}</b>`;
    els.chips.append(chip);
  }
}

function renderBuckets(): void {
  els.results.querySelectorAll(".card").forEach((c) => c.remove());
  if (buckets.length === 0) {
    els.empty.classList.remove("hidden");
  } else {
    els.empty.classList.add("hidden");
    buckets.forEach((f, i) => els.results.append(bucketCard(f, i)));
  }
}

function renderOthers(): void {
  els.otherList.querySelectorAll(".other-row").forEach((c) => c.remove());
  if (others.length === 0 || !settings.includeOtherAws) {
    els.otherEmpty.classList.remove("hidden");
    return;
  }
  els.otherEmpty.classList.add("hidden");
  others.forEach((f, i) => {
    const row = document.createElement("div");
    row.className = "other-row";
    row.style.animationDelay = `${Math.min(i * 30, 240)}ms`;

    const badge = document.createElement("span");
    badge.className = "other-type-badge";
    badge.textContent = LABELS[f.type];

    const host = document.createElement("span");
    host.className = "other-host";
    host.textContent = f.name;

    const copyBtn = document.createElement("button");
    copyBtn.className = "copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", () => copy(f.url));

    row.append(badge, host, copyBtn);
    els.otherList.append(row);
  });
}

function setBadge(el: HTMLElement, n: number): void {
  el.textContent = String(n);
  el.classList.toggle("zero", n === 0);
}

function animateCount(to: number): void {
  els.count.classList.remove("pop");
  void els.count.offsetWidth;
  els.count.textContent = String(to);
  els.count.classList.add("pop");
}

function render(report: TabReport | null): void {
  const findings = report?.findings ?? [];
  buckets = findings.filter((f) => f.type === "s3");
  others = settings.includeOtherAws ? findings.filter((f) => f.type !== "s3") : [];

  animateCount(buckets.length);
  setBadge(els.badgeBuckets, buckets.length);
  setBadge(els.badgeAws, others.length);
  renderChips();
  renderBuckets();
  renderOthers();

  const total = buckets.length + others.length;
  if (total > 0) {
    setStatus("live", `${buckets.length} bucket${buckets.length === 1 ? "" : "s"} found`);
  } else {
    setStatus("idle", "Nothing detected");
  }
}

async function loadReport(): Promise<void> {
  const res = await send<Message>({ type: "GET_REPORT", tabId: currentTabId });
  if (res && res.type === "REPORT") render(res.report);
}

async function rescan(): Promise<void> {
  if (typeof currentTabId !== "number") return;
  els.rescanBtn.classList.remove("spin");
  void els.rescanBtn.offsetWidth;
  els.rescanBtn.classList.add("spin");
  setStatus("scanning", "Scanning…");
  try {
    await chrome.tabs.sendMessage(currentTabId, { type: "RESCAN" } satisfies Message);
  } catch {
    setStatus("idle", "Reload the page to scan");
    toast("Reload the page to scan");
    return;
  }
  for (const delay of [700, 1600, 2800]) setTimeout(() => void loadReport(), delay);
}

function copyAll(): void {
  const lines = buckets.map((b) => b.url);
  if (lines.length === 0) {
    toast("Nothing to copy");
    return;
  }
  void copy(lines.join("\n"));
}

function libCard(e: LibraryEntry, index: number): HTMLElement {
  const card = document.createElement("div");
  card.className = "lib-card";
  card.style.animationDelay = `${Math.min(index * 25, 200)}ms`;

  const top = document.createElement("div");
  top.className = "card-top";

  const name = document.createElement("span");
  name.className = "bucket-name";
  name.textContent = e.name;
  name.title = `Open ${e.url}`;
  name.setAttribute("role", "link");
  name.tabIndex = 0;
  const open = () => void chrome.tabs.create({ url: e.url });
  name.addEventListener("click", open);
  name.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      open();
    }
  });

  const copyBtn = document.createElement("button");
  copyBtn.className = "copy-btn";
  copyBtn.textContent = "Copy";
  copyBtn.addEventListener("click", () => copy(e.url));

  top.append(name, copyBtn);

  const meta = document.createElement("div");
  meta.className = "card-meta";

  const typeTag = document.createElement("span");
  typeTag.className = e.type === "s3" ? "tag style" : "other-type-badge";
  typeTag.textContent = LABELS[e.type];
  meta.append(typeTag);

  if (e.type === "s3") {
    const region = document.createElement("span");
    region.className = "tag region";
    region.textContent = e.region ?? "us-east-1";
    meta.append(region);
  }

  card.append(top, meta);

  if (e.sites.length) {
    const sites = document.createElement("div");
    sites.className = "lib-sites";
    const label = e.sites.length === 1 ? "seen on" : `seen on ${e.sites.length} sites:`;
    sites.innerHTML = `<b>${label}</b> ${e.sites.slice(0, 4).join(", ")}${e.sites.length > 4 ? "…" : ""}`;
    card.append(sites);
  }

  return card;
}

function filterEntries(all: LibraryEntry[]): LibraryEntry[] {
  if (libraryFilter === "s3") return all.filter((e) => e.type === "s3");
  return all;
}

async function renderLibrary(): Promise<void> {
  const all = await getLibrary();
  all.sort((a, b) => b.lastSeen - a.lastSeen);

  els.cntAll.textContent = String(all.length);
  els.cntS3.textContent = String(all.filter((e) => e.type === "s3").length);

  const list = filterEntries(all);
  els.libraryList.textContent = "";
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.innerHTML = `<p>Nothing saved yet</p><small>Findings are stored here as you browse.</small>`;
    els.libraryList.append(empty);
    return;
  }
  list.forEach((e, i) => els.libraryList.append(libCard(e, i)));
}

async function refreshLibraryCount(): Promise<void> {
  const all = await getLibrary();
  const n = all.length;
  els.libraryCount.textContent = n > 99 ? "99+" : String(n);
  els.libraryCount.classList.toggle("hidden", n === 0);
}

async function openLibrary(): Promise<void> {
  await renderLibrary();
  els.libraryOverlay.hidden = false;
}

function closeLibrary(): void {
  els.libraryOverlay.hidden = true;
}

async function loadSettings(): Promise<void> {
  const stored = await chrome.storage.local.get("settings");
  settings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
  els.optResources.checked = settings.scanResources;
  els.optDeep.checked = settings.deepScan;
  els.optOther.checked = settings.includeOtherAws;
}

async function saveSettings(): Promise<void> {
  const wasDeep = settings.deepScan;
  settings = {
    scanResources: els.optResources.checked,
    includeOtherAws: els.optOther.checked,
    deepScan: els.optDeep.checked,
  };
  await chrome.storage.local.set({ settings });
  if (settings.deepScan && !wasDeep) {
    await rescan();
  } else {
    await loadReport();
  }
}

function bind(): void {
  for (const btn of els.tabs) {
    btn.addEventListener("click", () => selectTab(btn.dataset.tab!));
  }
  els.rescanBtn.addEventListener("click", () => void rescan());
  els.copyAllBtn.addEventListener("click", copyAll);
  els.libraryBtn.addEventListener("click", () => void openLibrary());
  els.libraryBack.addEventListener("click", closeLibrary);
  els.libraryClear.addEventListener("click", () => {
    void (async () => {
      await clearLibrary();
      await renderLibrary();
      await refreshLibraryCount();
      toast("Saved findings cleared");
    })();
  });
  for (const seg of els.libraryFilters.querySelectorAll<HTMLButtonElement>(".seg")) {
    seg.addEventListener("click", () => {
      libraryFilter = (seg.dataset.filter as "all" | "s3") ?? "all";
      els.libraryFilters
        .querySelectorAll(".seg")
        .forEach((s) => s.classList.toggle("is-active", s === seg));
      void renderLibrary();
    });
  }
  for (const el of [els.optResources, els.optDeep, els.optOther]) {
    el.addEventListener("change", () => void saveSettings());
  }
  window.addEventListener("resize", () => {
    const active = els.tabs.find((t) => t.classList.contains("is-active"));
    if (active) moveUnderline(active);
  });
}

function applySiteHeader(tab: chrome.tabs.Tab | undefined): void {
  const url = tab?.url;
  if (!url) {
    els.host.textContent = "—";
    els.favicon.style.visibility = "hidden";
    return;
  }
  try {
    const u = new URL(url);
    els.host.textContent = u.hostname;
    els.siteSecure.classList.toggle("hidden", u.protocol !== "https:");
    if (tab?.favIconUrl) {
      els.favicon.src = tab.favIconUrl;
      els.favicon.addEventListener("error", () => {
        els.favicon.style.visibility = "hidden";
      });
    } else {
      els.favicon.style.visibility = "hidden";
    }
  } catch {
    els.host.textContent = url;
    els.favicon.style.visibility = "hidden";
  }
}

async function main(): Promise<void> {
  bind();
  setStatus("scanning", "Scanning…");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tab?.id;
  applySiteHeader(tab);
  await loadSettings();
  await loadReport();
  await refreshLibraryCount();
  requestAnimationFrame(() => {
    const active = els.tabs.find((t) => t.classList.contains("is-active"));
    if (active) moveUnderline(active);
  });
}

void main();
