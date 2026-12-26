# Mail guide

A multi-account Gmail reader and cleanup tool for a trusted local computer. React and Vite provide the browser UI. Node 24 handles OAuth, Gmail REST, and a local SQLite index. Only the loopback interface is exposed.

## Run

For a demo with fictional messages and no Gmail access, run `npm ci --ignore-scripts` and `npm run demo`, then visit [the demo](http://127.0.0.1:4318/).

For local development with Node 24.15 or later, run `npm ci --ignore-scripts`, then `npm run dev`. Open [Mail](http://127.0.0.1:4317/). For the packaged web UI, use `npm run build` followed by `npm start`. With no Gmail session, the inbox uses fictional messages and all actions are simulations.

### Appearance

Under **Settings → Appearance**, choose **Gmail compact** for 28 px message rows and 24 px sidebar entries or **Standard** for the roomier layout. Switch **Button labels** between text and icons. Narrow headers use icons when space is limited. Shipment and flight cards keep their extra detail.

**HTML email** defaults to **Dark**. Mail adjusts text and background colors locally after filtering the HTML. Select **Original colors** above a message to see the sender’s allowed colors for that view, or change the default in Appearance. Images stay blocked in both modes. Neither mode changes the cached message.

**Show Gmail labels in the sidebar** displays custom labels with their Gmail colors and nested names, grouped by account. Click a label to browse it, or expand **More labels** to see hidden ones. Unread counts here reflect conversations in the local twelve-month incoming mail index. Mail refreshes the label list during sync and retains a local copy. These appearance preferences only affect this browser or Mac app.

### Arrange the inbox

Humans and Updates share a scrolling panel by default. Use **↓ Updates** in the Humans header to jump down. Drag any section header onto another header to place it immediately below that section. A green preview identifies the destination. All three sections can share one panel. Their selection, unread filters and collapse controls stay independent. In the stacked layout an empty standalone Marketing panel shrinks to its header until mail arrives.

Pull a section back out by dragging its header to the edge of the inbox. An orange preview shows the snap position. Corners are available with three separate panels. Hold Shift while dragging to float a section anywhere. Drag a divider to resize adjacent panels, or use a floating panel's borders. Escape cancels a drag.

The three-dot menu offers the same grouping and separation commands, including on small screens. **Arrange panels** includes **Separate all**, snap previews and **Reset layout**. Each browser and the Mac app save the arrangement independently.

### Personal Mac build

On macOS 14 or newer with the Xcode command-line tools and a self-contained official Node 24 installation, run `npm run mac`. This builds `build/Mail.app` for your CPU architecture and applies a local ad hoc signature. Quit the previous build and copy the app into your personal Applications directory. No signing identity, distribution certificate, notarization or CI service is set up. The app bundles a Swift window with a system WebKit view, Node, server code and web assets. Private data stays outside the bundle.

The header, browser tab and menu bar use the transparent vector in `public/marks/mail.svg`. The Dock icon in `mac/Mail.svg` uses the same paths with an embedded texture for the charcoal tile, shadow and subtle color variations. The Mac build renders the artwork once at 1254 × 1254 in sRGB, then scales that composite to every Dock size. It also generates a PNG favicon from the transparent mark. Use **Mail → Show Menu Bar Icon** to hide or show the menu bar shortcut. Its menu offers **Show Mail**, **New Message** and **Monochrome Icon**.

Drag the native header or logo to move the window. Clicking the logo returns to the inbox. The sidebar slides in and out unless Reduce Motion is enabled. Launch this copy of Mail using its full path to distinguish it from Apple Mail. It starts a server on port 4317 and reuses a compatible local Mail server if one is already running. Closing the window leaves sync running. Quitting the app stops the server it launched. The browser and Mac client share the same local data. Use Command-N to compose, Command-comma for settings and Command-[ or Command-] for history. Browser Back and Forward also work. Navigation stores the current view, filter and selected message in browser history.

### Connect a personal mailbox

1. Create a Google Cloud project, enable the Gmail API, and configure Google Auth Platform. For a personal Gmail address choose External, leave the app in Testing, and add the address under Audience.
2. Create a Desktop app client. Put its downloaded JSON at `~/.local/share/mail-local/credentials.json`. Keep this directory private. The default directory is `~/.local/share/mail-local/`. Set `MAIL_HOME` to override it when running from a terminal. Set `MAIL_ACCOUNT` to your email address before starting the server, or place `{"email":"you@example.com"}` in `account.json` in the same directory.
3. Run `npm run build` and `npm start`. Open [Mail](http://127.0.0.1:4317/) and choose **Connect Gmail**. The first grant requests only `gmail.readonly`. The app verifies the Gmail profile matches the configured address. Google may require another sign-in after seven days for an [app in testing](https://developers.google.com/identity/protocols/oauth2#expiration).
4. When ready to make changes, choose **Settings → Enable actions**. This requests `gmail.modify` for sending and labeling messages, plus `gmail.settings.basic` for filters. You can decline and keep browsing.

Use `PORT` to change the listener. Choose the initials in the top right, then **Add account** to sign in to another Gmail or Workspace account. Grant read access for each address separately. While the project is in Testing, add each account as a test user. Workspace policy can also limit access. The OAuth client is shared. Secondary accounts have independent tokens, databases, filters, tracking settings and optional AI settings in `MAIL_HOME/accounts/<id>`. Full offline sync and paid tracking start disabled on new accounts.

Check the accounts to show in the unified inbox. Hiding an account leaves its sync running. The chosen default controls new messages and Offline search. Replies use the account that owns the message. Each browser and the desktop app remember their own selection. Use the exact 127.0.0.1 URL logged at startup.

## Inbox and cleanup

- **Humans** shows likely personal correspondence. **Marketing** includes promotions. **All senders** shows the latest marketing message per sender across the index. **Updates** includes automated mail and highlights up to four recent shipment or flight cards in the inbox. **All tracking** includes archived updates. Terms and privacy notices stay in the sidebar and retain their original Gmail labels. Each inbox section has its own checkbox for up to 100 displayed rows. Switching the selected section clears the previous selection.
- **List-Unsubscribe** includes every indexed header match, independently of classification. It groups matches by address by default. Use **All messages** to see each message. **Header review** isolates matches outside Marketing. **Sender report** summarizes classification and parser coverage by registrable domain.
- Click a message for counts by exact address and domain, including the trailing 30 days. Click either count to find related mail. Use `/` to focus search. Search supports words in the sender, subject, preview or card and `from:address`, `domain:example.org`, `has:unsubscribe`, `is:unread` and `is:starred`. Searches in Inbox include archived mail. Counts reflect indexed messages, not Gmail conversation counts.
- Archive returns to Inbox immediately. Archive, move to inbox, star, read, local marketing rules and confirmed spam changes update the display while saving. Multi-conversation archives still ask for confirmation. A failed operation restores the affected rows and shows **View details**. Wait for **Saving…** to finish before quitting. Mail does not retry unconfirmed sends, unsubscribe requests or blocks automatically. Check Gmail if the connection was lost during a request.
- Hover over a row or select messages to review actions. Unsubscribe, spam and block require a review. The review skips protected Schwab domains and excludes non-marketing messages in bulk. Check mixed senders and the displayed destination carefully. A list header alone does not establish spam.
- Unsubscribe chooses one method per sender and List-ID. It looks for Gmail's passing DKIM result and signed list headers before offering [one-click POST](https://www.rfc-editor.org/rfc/rfc8058). The server restricts outgoing POSTs to HTTPS on a public IPv4 address and refuses redirects. Mailto requests show the recipient, subject and text before sending. Plain HTTPS links require individual review. Contacting a list can confirm a working address. A successful submission does not prove the sender removed it.
- **Block sender** creates a [Gmail From filter](https://developers.google.com/workspace/gmail/api/guides/filter_settings) to move future matches to Trash. Delete the filter in Gmail settings to undo it. **Mark as spam** changes selected message labels. **Block domain** previews the base domain and observed sending hosts, then creates a Gmail From search filter for those hosts. New subdomains may not match. Review carefully as the filter can include transactional mail. The app rejects several common shared mailbox domains. Gmail controls search matching. **Mark as marketing** is a reversible, local rule at either scope. Recognized receipts, transactions and protected notices take precedence. Spam in Mail shows indexed messages moved there, excluding historical spam.
- Conversations group by Gmail thread ID within each mailbox. The count beside the sender includes messages in the current list. Opening a conversation includes available archived mail and sent replies. Click a collapsed header to expand one message, the number between headers to reveal the middle messages, or **Expand all**. The latest message is expanded on entry. Archive and read actions apply to the incoming messages represented by the row. Sender actions use the individual message.
- Mail parses HTML on the server and renders a restricted tree of text, formatting, tables and HTTPS links in an isolated shadow root. Scripts, forms, stylesheets, arbitrary CSS and all message images are excluded. Links can still lead to untrusted sites. Use **Show plain text** or **Open in Gmail** for alternate views. Opening mail leaves read state unchanged. Compose and reply support plain text, comma-separated recipients, Cc, Bcc and attachments totaling 15 MiB. One draft is kept per account in this tab’s session storage. Closing a draft with attachments minimizes it. Files are held in memory and must be reattached after reload. There is no Gmail draft sync or offline send queue.

## Offline mail

**Settings → Offline mail → Download all** downloads all folders, including Sent, Drafts, Spam and Trash. This runs separately from the rolling twelve-month inbox index and requires the Mac to be awake with the server running. The initial pass can take days for large accounts. Connection failures retry and the local cursor survives restarts. Mail pauses to leave 10 GiB of free space. Pause stops the background worker after the current transfer. Opening an uncached message still fetches and stores it.

**Offline** searches downloaded text and filenames using SQLite FTS5. MIME parts including attachments are compressed locally. Click a file in an opened message to save a copy in Downloads. This is a synchronized cache. Gmail deletions may remove cached copies. The cache is accessible while the account is connected, including when the internet is down.

## Optional integrations

**Settings → Bridge classification** starts off. Set a model ID and a daily request cap, then choose **Unsure only** or **All eligible incoming mail**. The preview shows how many indexed messages would qualify without calling the model. Processing starts with new messages after enablement. Rules skip recognized financial and security notices, manual classifications, transactions, spam, sent mail, drafts and trash. Detection is imperfect. When enabled, Mail sends the sender domain, subject, up to 280 preview characters, and two header flags to Bridge and the selected model provider. Redaction cannot guarantee privacy. The model can return only a category. No mail actions, tools or attachments are available to it. Failures fall back to local rules. Existing classifications can persist after disabling the service. The cap counts attempts per UTC day and does not guarantee a cost limit.

**Settings → Package tracking** accepts OAuth credentials for [UPS](https://developer.ups.com/tag/Tracking?loc=en_US), [FedEx](https://developer.fedex.com/api/en-us/catalog/track/v1/docs.html) and [USPS](https://developers.usps.com/trackingv3r2), or a production [EasyPost](https://docs.easypost.com/docs/trackers) key. Start tracking from a message with a recognized number. The service receives the carrier and tracking number, with no email body. Mail checks active items about hourly while running, stopping after delivery, cancellation, return to sender or 45 days from message receipt. Access, charges and availability vary by account. EasyPost creates a standalone tracker on the first lookup, then uses its ID. **Stop local tracking** stops checks and remembers the number to prevent automatic restarts for 90 days. Any external tracker remains in place. Carrier links still work without API setup.

With a saved EasyPost key, **Settings → Package tracking → Automatic tracking** can start trackers for new UPS, FedEx and USPS shipment notices. New installations start with this off. Mail looks for an active shipment status, a carrier-specific number and a passing Gmail DMARC result. It excludes spam, trash, sent mail, drafts, replies and messages predating activation. It checks the last 14 days while the app runs, even after a restart. Stopping automatic tracking prevents new requests and keeps existing trackers refreshing.

The default cap is 50 automatic creation attempts per UTC calendar month. Failed requests count against the cap because the remote service may have created a tracker before the connection failed. Retry these manually from the message. Manual requests are billed separately and bypass that cap. See [EasyPost billing](https://support.easypost.com/hc/en-us/articles/360042414212-Billing-Payments) for current rates.

For a local key import, put `BRIDGE_API_KEY` or `EASYPOST_API_KEY` in a Git-ignored `.env` in the project root. Run `node server/import.js` with the server stopped, then relaunch. Import copies the selected secrets into the configured account’s private settings. The only supported Bridge endpoint is `https://router.bridgedesktop.com/v1`. Removing a key in Settings leaves your original .env file unchanged.

## Validation

The initial index scans received messages over the rolling past year, including archived mail, excluding sent, drafts, spam and trash. It prioritizes inbox, UPS, FedEx, United and Schwab. It checkpoints pages, retries transient failures, and uses Gmail history for incremental refresh. A mailbox with thousands of messages can take tens of minutes under [Gmail quotas](https://developers.google.com/workspace/gmail/api/guides/quotas).

- `npm test` runs offline fixtures and mocked Gmail actions. No credentials are needed.
- `npm run audit:mail` builds a local domain and status report at `$MAIL_HOME/report.json` without network requests. The report is marked partial until the initial backfill finishes.
- `npm run audit:mail -- --scan=100` checks up to 100 previously unscanned order or travel candidates using message bodies. Add `--carriers` to narrow the scan or `--repeat` to recheck parsed messages. Allow the initial sync to finish first to minimize quota contention.
- `node server/discover.js '"FedEx" -from:fedex.com' 30` checks up to 30 Gmail matches for tracking links omitted from snippets. The search term is sent to Gmail.
- By default, statuses are taken from dated email. Direct links open the provider. API results show the last check time. Flight and Amazon-specific statuses rely on mail. Mail extracts estimated dates and the package-specific link from Amazon messages. It never fetches account pages in the background. Carrier website observations are dated snapshots. A newer email supersedes them. Multiple segments, split orders, non-English formats and links containing opaque tracking tokens can require manual review.

## Privacy and implementation notes

OAuth client data, refresh tokens, headers, snippets, list URLs, labels, extracted card data and reports stay in the private app directory outside the repository by default. Downloaded bodies and attachments, a search index, optional API keys, tracking records and local preferences also live there. Files use owner-only permissions and are not encrypted by Mail. Disconnect removes the local token. Revoke the app in your Google account to remove the grant. To erase the cache, stop Mail and remove the account's SQLite files and report from the data directory. API keys and local rules are held in options-*.json and carrier records in tracking.json. Do not share that directory, expose the server through a tunnel or run it on an untrusted multi-user host.

React and React DOM render the interface. Lucide provides local SVG icons. The tldts public suffix data handles addresses on multi-label and private suffixes. parse5 parses message HTML without fetching resources. Vite is build tooling. Gmail, MIME text extraction, list parsing, network requests and storage use platform APIs. Publishing a hosted version would require a separate security and Google OAuth review.


### Local artwork

The app bundles [Amazon’s lowercase a and arrow](https://commons.wikimedia.org/wiki/File:Amazon_icon.svg), [UPS](https://commons.wikimedia.org/wiki/File:United_Parcel_Service_logo_2014.svg), [FedEx Express](https://commons.wikimedia.org/wiki/File:FedEx_Express.svg) and [USPS](https://commons.wikimedia.org/wiki/File:USPS_-_Eagle_Icon.svg) SVG marks, plus the [United site icon](https://www.google.com/s2/favicons?sz=128&domain=united.com). These identify services in tracking cards. Trademarks belong to their respective owners. Review reuse terms before redistributing the assets.
