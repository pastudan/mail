<p align="center">
  <img src="public/marks/mail.svg" width="72" alt="">
</p>
<h1 align="center">Mail</h1>
<p align="center"><strong>A local Gmail client that puts people first.</strong></p>
<p align="center"><a href="#try-the-demo">Try the demo</a> · <a href="docs/guide.md#connect-a-personal-mailbox">Connect Gmail</a> · <a href="docs/guide.md#personal-mac-build">Build for macOS</a></p>

A cooking school sends you a dozen promotions and one reservation you actually need. How do you unsubscribe from the first twelve and keep the thirteenth?

Mail gives conversations, marketing, and updates their own space in one compact inbox. See how often a company writes across all its addresses, check what else it sends, and decide what to keep.

![Mail with fictional conversations above newsletters, a flight itinerary and package updates](docs/inbox.jpg)

**Concept preview** · Runs locally in a browser or a macOS window. The demo uses fictional messages. Gmail support is experimental and requires your own Google OAuth client.

## Try the demo

Use Node.js 24.15 or newer and npm.

```sh
git clone https://github.com/pastudan/mail.git
cd mail
npm ci --ignore-scripts
npm run demo
```

Open [127.0.0.1:4318](http://127.0.0.1:4318/). Demo mode skips Gmail and the local mail directory. You can explore the inbox without credentials or sending mail.

- **Recreate the screenshot.** Choose **Arrange panels → Separate all** in the Humans header. Drag panels to an edge to snap them into place, or drop one header onto another to share a scroll area.
- **Follow a sender.** Open the Juniper Kitchen newsletter. Compare the sender and domain counts, then browse the domain to find the workshop reservation.
- **Check before unsubscribing.** Open **Header review** to see why a reservation and a statement can carry a `List-Unsubscribe` header. In **Marketing**, select a few newsletters to preview bulk cleanup.
- **Catch up quickly.** Expand Maya’s earlier message in **Design review notes**. Check the Boston flight and the latest delivery estimates in **Updates**. Policy changes have their own spot in the sidebar.

## With a real inbox

[Set up Gmail](docs/guide.md#connect-a-personal-mailbox) to try the local client on port 4317. The first connection is read-only. Mail indexes the past year of incoming messages and can combine several accounts in one view. A separate, optional download caches full messages and attachments for offline use.

Enable write access separately to send mail, archive conversations, or create Gmail filters. Review the recipients and scope of each cleanup. Blocking a domain can send future receipts to Trash, too.

**Privacy and limits**

- React renders the inbox. A Node server on loopback talks to the Gmail REST API and maintains a local SQLite index. Mail filters HTML and blocks remote images.
- The default data folder is `~/.local/share/mail-local/`. Mail does **not** encrypt the cache or credentials itself. Use a trusted computer and keep the server private.
- Local rules handle sorting. Optional AI classification shares selected message details with a provider. Optional live tracking shares tracking numbers and may incur charges. Both are off by default. [Integration details](docs/guide.md#optional-integrations)
- Flight and order cards reflect email evidence. Estimates can be missing or out of date. Check the provider before relying on them.

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run the offline tests with fixtures and mocked services |
| `npm run dev` | Start the development server with access to local account settings |
| `npm run build && npm start` | Build and serve the web client locally |
| `npm run mac` | Build a personal, ad hoc signed `build/Mail.app` on macOS 14+ |

See the [guide](docs/guide.md) for setup, permissions, sync behavior, and parser limitations. There is no packaged download yet.

Feedback on misclassified mail and missed delivery details is welcome. Please [open an issue](https://github.com/pastudan/mail/issues) with a fictional example. Keep real messages, unsubscribe links, tracking numbers, tokens, and personal screenshots private.

## License

[MIT](LICENSE) for Mail’s original code and artwork. [Third-party marks](docs/guide.md#local-artwork) belong to their respective owners. Mail is an independent project.
