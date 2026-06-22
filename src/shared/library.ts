import type { AwsFinding, LibraryEntry } from "./types.js";

const KEY = "library";
const MAX_ENTRIES = 1000;

export async function getLibrary(): Promise<LibraryEntry[]> {
  try {
    const stored = await chrome.storage.local.get(KEY);
    const list = stored[KEY] as LibraryEntry[] | undefined;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function setLibrary(list: LibraryEntry[]): Promise<void> {
  const trimmed = list
    .sort((a, b) => b.lastSeen - a.lastSeen)
    .slice(0, MAX_ENTRIES);
  await chrome.storage.local.set({ [KEY]: trimmed });
}

export async function addFindings(site: string, findings: AwsFinding[]): Promise<void> {
  if (findings.length === 0) return;
  const list = await getLibrary();
  const byId = new Map(list.map((e) => [e.id, e]));
  const now = Date.now();

  for (const f of findings) {
    const existing = byId.get(f.id);
    if (existing) {
      existing.lastSeen = now;
      if (site && !existing.sites.includes(site)) existing.sites.push(site);
      existing.url = f.url;
    } else {
      byId.set(f.id, {
        id: f.id,
        type: f.type,
        name: f.name,
        region: f.region,
        style: f.style,
        url: f.url,
        sites: site ? [site] : [],
        firstSeen: now,
        lastSeen: now,
      });
    }
  }

  await setLibrary([...byId.values()]);
}

export async function clearLibrary(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}
