# Privacy Policy — S3 Bucket Tool

_Last updated: 2026-06-22_

S3 Bucket Tool is a browser extension that helps you find Amazon S3 buckets and
related AWS resources on the web pages you visit. Your privacy is the default:
the extension is built so that your data never leaves your browser.

## What the extension does

- It reads the content of the pages you open (markup, element attributes and the
  list of resources the page loaded) to look for S3 bucket and AWS resource URLs.
- It stores the resources it finds locally so it can show you a per-tab count and a
  saved findings list.
- If you turn on the optional "Deep scan", it fetches the JavaScript files the page
  has loaded and searches their contents for bucket URLs. This is off by default.

## Data we collect

None. The extension does not collect, transmit, sell or share any personal data,
browsing history or page content. There are no analytics, no tracking, and no
remote servers operated by the extension.

## Data storage

All data the extension keeps — your settings and the saved findings list — is stored
locally on your device using the browser's `storage` API. It stays on your machine
and you can clear the saved findings at any time from the extension popup, or by
removing the extension.

## Network requests

The extension makes no network requests of its own. The optional deep scan only
fetches scripts that the page you are viewing already loaded, in the page's own
context. No data is sent to the developer or any third party.

## Permissions

- `storage` — save your settings and the saved findings list locally.
- `activeTab` — read the current tab's address and re-scan it when you ask.
- content scripts on the pages you visit — read page content locally to find buckets.

## Responsible use

The extension only inspects content that the site already serves to your browser. Use
it to audit your own assets or for authorized security testing only, and comply with
all applicable laws and the terms of service of the sites and resources involved.

## Contact

Questions about this policy can be raised through the project's GitHub repository:
<https://github.com/AnukarOP/S3-Bucket-Tool>.
