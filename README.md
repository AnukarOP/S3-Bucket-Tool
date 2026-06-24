<div align="center">

# S3 Bucket Tool

<img src="assets/demo.gif" width="640" alt="S3 Bbcket tool" />
<div align="center">
  <a href="https://chromewebstore.google.com/detail/s3-bucket-tool/ejilcggfgllimoigbeaimccdmnmebfap" target="_blank" rel="noopener noreferrer">
    <img src="https://developer.chrome.com/static/docs/webstore/branding/image/206x58-chrome-web-bcb82d15b2486.png" alt="Available in the Chrome Web Store" width="206" height="58" />
  </a>
</div>
</div>

S3 Bucket Tool is a Chrome extension that scans the pages you open for
S3 bucket URLs, shows how many it found on a toolbar badge, and lists them in a small
popup — along with other AWS endpoints and a saved history of everything it has found.


## Features

- Scans every page automatically and shows the bucket count on the toolbar icon.
- Popup with a per-tab counter, bucket cards, and one-click copy (single or all).
- Understands every S3 URL form: virtual-hosted, path-style, dash/dualstack, and
  website endpoints, with region and access style pulled out into tags.
- Detects other AWS endpoints too: CloudFront, API Gateway, Elastic Beanstalk,
  Elastic Load Balancers and Lambda function URLs (can be turned off).
- Looks at page markup, element attributes and already-loaded assets, so it catches
  buckets that never appear directly in the HTML.
- Optional deep scan that fetches the page's linked JavaScript files and searches
  their contents for bucket URLs (off by default; turning it on triggers a rescan).
- A saved findings library, reachable from the toolbar next to Rescan, that keeps
  every bucket and AWS resource found across the sites you visit. Filter by all or
  buckets, see which sites each was found on, and clear it any time.

## Permissions

| Permission | Reason |
|---|---|
| `storage` | Save settings, per-tab results and the saved findings library. |
| `activeTab` | Read the current tab's address and re-scan it on demand. |
| content scripts (http/https) | Read page content locally to find buckets. |

No analytics, no tracking, no remote server. The extension makes no network requests
of its own — everything it finds is read from the pages you already loaded.

## Install (unpacked)

```bash
npm install
npm run build
```

Then open `chrome://extensions`, enable Developer mode, click Load unpacked and select
the `dist/` folder. The icon appears in your toolbar and the badge updates as you browse.


## Development

```
src/
  shared/detect.ts    detection and classification
  shared/types.ts     shared types
  shared/library.ts   saved findings store
  content.ts          scans the page and reports findings
  background.ts       stores results, sets the badge, runs access probes
  popup.ts            popup UI
public/               manifest, popup.html, popup.css, icons
assets/logo.svg       source logo
```

## How it works

The content script reads the page markup, relevant element attributes and the list of
loaded resources from the Performance API. `detect.ts` runs a set of regexes, validates
bucket names against the S3 naming rules, works out the region and access style and
removes duplicates. Results go to the service worker, which updates the badge and caches
them per tab so the popup can show them instantly.

When deep scan is enabled the content script also fetches the page's linked scripts in the
page's own context (no extra host permissions) and runs the same detection over their
contents. Cross-origin scripts are only read when the server allows it via CORS.

## Responsible use

The extension only inspects content the site already serves to your browser and keeps
everything on your device. Use it to audit your own assets or for authorized testing
only, and follow all applicable laws and terms of service.

## License

[MIT](LICENSE) © AnukarOP
