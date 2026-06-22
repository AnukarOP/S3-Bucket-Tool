import type { Message, TabReport } from "./shared/types.js";
import { addFindings } from "./shared/library.js";

const reports = new Map<number, TabReport>();

const BADGE_BG = "#FF9900";

function setBadge(tabId: number, count: number): void {
  const text = count > 0 ? (count > 99 ? "99+" : String(count)) : "";
  chrome.action.setBadgeText({ tabId, text }).catch(() => void 0);
  chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_BG }).catch(() => void 0);
}

function s3Count(report: TabReport): number {
  return report.findings.filter((f) => f.type === "s3").length;
}

async function persist(tabId: number, report: TabReport): Promise<void> {
  reports.set(tabId, report);
  try {
    await chrome.storage.session.set({ [`report:${tabId}`]: report });
  } catch {
    reports.set(tabId, report);
  }
}

async function getReport(tabId: number): Promise<TabReport | null> {
  if (reports.has(tabId)) return reports.get(tabId)!;
  try {
    const stored = await chrome.storage.session.get(`report:${tabId}`);
    const r = stored[`report:${tabId}`] as TabReport | undefined;
    if (r) {
      reports.set(tabId, r);
      return r;
    }
  } catch {
    return null;
  }
  return null;
}

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (message.type === "FINDINGS") {
    const tabId = sender.tab?.id;
    if (typeof tabId === "number") {
      void persist(tabId, message.report).then(() => setBadge(tabId, s3Count(message.report)));
    }
    let site = "";
    try {
      site = new URL(message.report.url).hostname;
    } catch {
      site = "";
    }
    void addFindings(site, message.report.findings);
    return false;
  }

  if (message.type === "GET_REPORT") {
    const resolveTab = async (): Promise<number | undefined> => {
      if (typeof message.tabId === "number") return message.tabId;
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return tab?.id;
    };
    void resolveTab().then(async (tabId) => {
      const report = typeof tabId === "number" ? await getReport(tabId) : null;
      sendResponse({ type: "REPORT", report } satisfies Message);
    });
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  reports.delete(tabId);
  void chrome.storage.session.remove(`report:${tabId}`).catch(() => void 0);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading" && changeInfo.url) {
    reports.delete(tabId);
    setBadge(tabId, 0);
  }
});
