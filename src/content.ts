import { scanText, mergeFindings } from "./shared/detect.js";
import type { AwsFinding, Settings, TabReport, Message } from "./shared/types.js";
import { DEFAULT_SETTINGS } from "./shared/types.js";

const MAX_DEEP_FILES = 60;
const DEEP_CONCURRENCY = 6;
const MAX_FILE_BYTES = 2_000_000;
const DEEP_TIMEOUT = 6000;

let settings: Settings = { ...DEFAULT_SETTINGS };
let lastSignature = "";
let scheduled: number | null = null;
let deepCache: AwsFinding[] = [];
let deepInFlight = false;

function gatherAttributeText(): string {
  const parts: string[] = [];
  const attrs = ["src", "href", "data-src", "srcset", "poster", "content", "action"];
  const nodes = document.querySelectorAll<HTMLElement>(
    "[src],[href],[data-src],[srcset],[poster],meta[content],[action]",
  );
  nodes.forEach((el) => {
    for (const a of attrs) {
      const v = el.getAttribute(a);
      if (v && v.includes("aws")) parts.push(v);
      else if (v && (v.includes("amazonaws") || v.includes("cloudfront") || v.includes("on.aws") || v.includes("elasticbeanstalk")))
        parts.push(v);
    }
  });
  return parts.join("\n");
}

function gatherResourceText(): string {
  if (!settings.scanResources) return "";
  try {
    const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    return entries.map((e) => e.name).join("\n");
  } catch {
    return "";
  }
}

function scan(): AwsFinding[] {
  const opts = { includeOtherAws: settings.includeOtherAws };
  const html = document.documentElement ? document.documentElement.outerHTML : "";
  return mergeFindings(
    scanText(html, "markup", opts),
    scanText(gatherAttributeText(), "attribute", opts),
    scanText(gatherResourceText(), "resource", opts),
  );
}

function collectScriptUrls(): string[] {
  const urls = new Set<string>();
  try {
    const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    for (const e of entries) {
      if (e.initiatorType === "script" || /\.m?js(\?|$)/i.test(e.name)) urls.add(e.name);
    }
  } catch {
    urls.clear();
  }
  document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => {
    if (s.src) urls.add(s.src);
  });
  return [...urls].filter((u) => /^https?:/i.test(u)).slice(0, MAX_DEEP_FILES);
}

async function fetchText(url: string): Promise<string> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), DEEP_TIMEOUT);
    const res = await fetch(url, { signal: ctrl.signal, credentials: "omit", cache: "force-cache" });
    clearTimeout(timer);
    if (!res.ok) return "";
    const len = res.headers.get("content-length");
    if (len && Number(len) > MAX_FILE_BYTES) return "";
    const text = await res.text();
    return text.length > MAX_FILE_BYTES ? text.slice(0, MAX_FILE_BYTES) : text;
  } catch {
    return "";
  }
}

async function deepScanFindings(): Promise<AwsFinding[]> {
  const opts = { includeOtherAws: settings.includeOtherAws };
  const queue = collectScriptUrls();
  const collected: AwsFinding[][] = [];

  const worker = async (): Promise<void> => {
    while (queue.length) {
      const url = queue.shift();
      if (!url) break;
      const text = await fetchText(url);
      if (text) collected.push(scanText(text, "script", opts));
    }
  };

  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(DEEP_CONCURRENCY, MAX_DEEP_FILES); i++) workers.push(worker());
  await Promise.all(workers);
  return mergeFindings(...collected);
}

async function runDeep(): Promise<void> {
  if (!settings.deepScan) {
    deepCache = [];
    return;
  }
  if (deepInFlight) return;
  deepInFlight = true;
  try {
    deepCache = await deepScanFindings();
  } finally {
    deepInFlight = false;
  }
}

async function report(forceDeep = false): Promise<void> {
  if (forceDeep) await runDeep();
  if (!settings.deepScan) deepCache = [];

  const findings = mergeFindings(scan(), settings.deepScan ? deepCache : []);
  const signature = findings.map((f) => f.id).sort().join("|");
  if (signature === lastSignature) return;
  lastSignature = signature;

  const msg: Message = {
    type: "FINDINGS",
    report: {
      url: location.href,
      scannedAt: Date.now(),
      findings,
    } satisfies TabReport,
  };
  chrome.runtime.sendMessage(msg).catch(() => void 0);
}

function schedule(delay = 600): void {
  if (scheduled !== null) return;
  scheduled = window.setTimeout(() => {
    scheduled = null;
    void report();
  }, delay);
}

async function loadSettings(): Promise<void> {
  try {
    const stored = await chrome.storage.local.get("settings");
    if (stored.settings) settings = { ...DEFAULT_SETTINGS, ...stored.settings };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) {
    const next = { ...DEFAULT_SETTINGS, ...changes.settings.newValue } as Settings;
    if (!next.deepScan) deepCache = [];
    settings = next;
    lastSignature = "";
    schedule(100);
  }
});

chrome.runtime.onMessage.addListener((message: Message) => {
  if (message.type === "RESCAN") {
    lastSignature = "";
    void report(true);
  }
});

const observer = new MutationObserver(() => schedule());

async function init(): Promise<void> {
  await loadSettings();
  void report(true);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("load", () => schedule(300));
  setTimeout(() => schedule(300), 2500);
}

init();
