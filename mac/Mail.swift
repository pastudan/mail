import AppKit
import WebKit

// A press on a header button can be either a click or a window drag.
// Keep the original mouse-down for AppKit and forward both events on a click.
@MainActor final class MailWindow: NSWindow {
    var headerHeight: CGFloat = 0
    var controls: [NSRect] = []
    var buttons: [NSRect] = []
    private var buttonPress: NSEvent?
    private var movingButton = false

    override func sendEvent(_ event: NSEvent) {
        if let press = buttonPress {
            switch event.type {
            case .leftMouseDragged:
                let a = press.locationInWindow, b = event.locationInWindow
                if movingButton || hypot(b.x - a.x, b.y - a.y) >= 3 {
                    movingButton = true
                    // AppKit's window-server drag must start on mouse-down. A
                    // button has already waited for movement, so keep its
                    // original grab point under the cursor through mouse-up.
                    let cursor = convertPoint(toScreen: b)
                    var next = frame
                    next.origin = NSPoint(x: cursor.x - a.x, y: cursor.y - a.y)
                    setFrameOrigin(constrainFrameRect(next, to: screen).origin)
                }
                return
            case .leftMouseUp:
                buttonPress = nil
                if movingButton {
                    movingButton = false
                    saveFrame(usingName: "MailWindow")
                    return
                }
                super.sendEvent(press)
                super.sendEvent(event)
                return
            case .leftMouseDown:
                buttonPress = nil
                movingButton = false
            default:
                break
            }
        }

        if event.type == .leftMouseDown, !styleMask.contains(.fullScreen), attachedSheet == nil {
            let point = NSPoint(x: event.locationInWindow.x, y: frame.height - event.locationInWindow.y)
            if point.x > 86, point.x < frame.width - 5, point.y > 4, point.y < headerHeight,
               !controls.contains(where: { $0.contains(point) }) {
                if buttons.contains(where: { $0.contains(point) }) {
                    buttonPress = event
                } else if event.clickCount == 2 {
                    performZoom(nil)
                } else {
                    performDrag(with: event)
                }
                return
            }
        }
        super.sendEvent(event)
    }
}

@MainActor final class MailApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let origin = URL(string:"http://127.0.0.1:4317/")!
    private var window: MailWindow!
    private var browser: WKWebView!
    private var server: Process?
    private var statusItem: NSStatusItem?
    private var statusToggle: NSMenuItem?
    private var closing = false
    private var retries = 0
    private var started = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        menus()
        updateMenuBar()
        let frame = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1300,height:850)
        window = MailWindow(contentRect:NSRect(x:0,y:0,width:min(1450,frame.width-42),height:min(940,frame.height-68)),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width:720,height:500)
        window.title = "Mail"
        // Extend the inbox under the native window controls, keeping its title for Mission Control.
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.toolbarStyle = .unified
        let toolbar = NSToolbar(identifier: "MailHeader")
        toolbar.showsBaselineSeparator = false
        window.toolbar = toolbar
        window.center()
        window.setFrameAutosaveName("MailWindow")
        window.appearance = NSAppearance(named:.darkAqua)
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "mailHeader")
        configuration.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.classList.add('mac-window')",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        browser = WKWebView(frame:window.contentView!.bounds, configuration:configuration)
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.allowsBackForwardNavigationGestures = true
        browser.underPageBackgroundColor = NSColor(white:0.065,alpha:1)
        window.contentView = browser
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        checkServer()
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let source = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, source.host == origin.host, source.port == origin.port,
              source.protocol == "http", let data = message.body as? [String: Any],
              let height = data["height"] as? Double, let boxes = data["controls"] as? [[Double]] else { return }
        window.headerHeight = min(64, height)
        func rects(_ values: [[Double]]) -> [NSRect] {
            values.compactMap { box in
                guard box.count == 4 else { return nil }
                return NSRect(x: box[0], y: box[1], width: box[2], height: box[3])
            }
        }
        window.controls = rects(boxes)
        window.buttons = rects(data["buttons"] as? [[Double]] ?? [])
    }
    private func checkServer(){
        guard !closing else{return}
        var request=URLRequest(url:origin.appendingPathComponent("health"))
        request.timeoutInterval=2
        request.cachePolicy = .reloadIgnoringLocalCacheData
        URLSession.shared.dataTask(with:request){[weak self] data,response,_ in
            let ok = data == Data("mail-local-v1".utf8)
            let occupied = response != nil && !ok
            Task { @MainActor in
                guard let self, !self.closing else { return }
                if ok {
                    self.retries=0
                    if !self.started {self.started=true; self.browser.load(URLRequest(url:self.origin))}
                    return
                }
                if occupied {self.failed("Port 4317 is already in use by another app.");return}
                if self.server == nil { self.launchServer() }
                self.retries+=1
                if self.retries>45 {self.failed("Could not start Mail on port 4317.");return}
                DispatchQueue.main.asyncAfter(deadline:.now()+0.3){self.checkServer()}
            }
        }.resume()
    }
    private func launchServer(){
        guard let resources = Bundle.main.resourceURL else{return}
        let task=Process()
        task.currentDirectoryURL=resources
        task.executableURL=Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/node")
        task.arguments=["server/main.js"]
        task.environment=["HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin","NODE_ENV":"production","MAIL_DESKTOP_PARENT":String(ProcessInfo.processInfo.processIdentifier)]
        task.terminationHandler={ [weak self] _ in
            Task { @MainActor in
                guard let self,!self.closing else{return}
                self.server=nil
                self.started=false
                DispatchQueue.main.asyncAfter(deadline:.now()+1){self.checkServer()}
            }
        }
        do {try task.run();server=task}
        catch {failed("Could not run Mail’s bundled server. "+error.localizedDescription)}
    }
    private func failed(_ message:String){
        guard !closing else{return}
        closing=true
        let alert=NSAlert()
        alert.messageText=message
        alert.runModal()
        NSApp.terminate(nil)
    }
    func applicationWillTerminate(_ notification:Notification){
        closing=true
        if let server,server.isRunning {server.terminate()}
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{
        if !flag {window.makeKeyAndOrderFront(nil)}
        return true
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){webView.reload()}
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        guard let url=action.request.url else { decisionHandler(.cancel);return }
        if url.scheme=="http" && url.host==origin.host && url.port==origin.port {
            decisionHandler(.allow);return
        }
        if url.scheme=="https" { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel=NSOpenPanel()
        panel.allowsMultipleSelection=parameters.allowsMultipleSelection
        panel.beginSheetModal(for:window){ result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    private func menuIcon(monochrome: Bool) -> NSImage? {
        guard let file = Bundle.main.resourceURL?.appendingPathComponent("dist/marks/mail.svg"),
              let svg = try? XMLDocument(contentsOf: file, options: .nodeLoadExternalEntitiesNever)
        else { return nil }
        // A template uses only alpha. Leave the fold open when macOS tints it.
        if monochrome {
            let ink = try? svg.nodes(forXPath: "//*[@id='ink']").first
            ink?.detach()
        }
        let icon = NSImage(data: svg.xmlData)
        icon?.size = NSSize(width: 20, height: 15)
        icon?.isTemplate = monochrome
        return icon
    }

    private func updateMenuBar() {
        let defaults = UserDefaults.standard
        let visible = !defaults.bool(forKey: "hideMenuIcon")
        statusToggle?.state = visible ? .on : .off
        if let item = statusItem { NSStatusBar.system.removeStatusItem(item) }
        statusItem = nil
        guard visible, let icon = menuIcon(monochrome: defaults.bool(forKey: "monochromeMenuIcon"))
        else { return }
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem = item
        item.button?.image = icon
        item.button?.toolTip = "Mail"
        item.button?.setAccessibilityLabel("Mail")
        let menu = NSMenu()
        menu.addItem(withTitle: "Show Mail", action: #selector(revealMail), keyEquivalent: "")
        menu.addItem(withTitle: "New Message", action: #selector(compose), keyEquivalent: "")
        menu.addItem(.separator())
        let mono = menu.addItem(withTitle: "Monochrome Icon", action: #selector(toggleColor), keyEquivalent: "")
        mono.state = icon.isTemplate ? .on : .off
        menu.addItem(withTitle: "Quit Mail", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
        for action in menu.items where action.action != nil {
            action.target = action.action == #selector(NSApplication.terminate(_:)) ? NSApp : self
        }
        item.menu = menu
    }
    @objc private func revealMail() {
        NSApp.activate(ignoringOtherApps: true)
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
    }
    @objc private func toggleColor(_ sender: NSMenuItem) {
        let mono = sender.state != .on
        guard let icon = menuIcon(monochrome: mono) else { return }
        UserDefaults.standard.set(mono, forKey: "monochromeMenuIcon")
        sender.state = mono ? .on : .off
        statusItem?.button?.image = icon
    }
    @objc private func toggleMenuBar() {
        UserDefaults.standard.set(statusItem != nil, forKey: "hideMenuIcon")
        updateMenuBar()
    }
    private func menus(){
        let bar=NSMenu()
        func menu(_ name:String)->NSMenu{
            let item=bar.addItem(withTitle:name,action:nil,keyEquivalent:"")
            let sub=NSMenu(title:name); item.submenu=sub;return sub
        }
        let app=menu("Mail")
        app.addItem(withTitle:"About Mail",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        app.addItem(.separator())
        app.addItem(withTitle:"Settings…",action:#selector(settings),keyEquivalent:",")
        statusToggle = app.addItem(withTitle: "Show Menu Bar Icon", action: #selector(toggleMenuBar), keyEquivalent: "")
        statusToggle?.target = self
        app.addItem(withTitle:"Open in Browser",action:#selector(inBrowser),keyEquivalent:"")
        app.addItem(.separator())
        app.addItem(withTitle:"Hide Mail",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"Quit Mail",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let file=menu("File")
        file.addItem(withTitle:"New Message",action:#selector(compose),keyEquivalent:"n")
        file.addItem(withTitle:"Close Window",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        let edit=menu("Edit")
        for (name,key,act) in [("Undo","z","undo:"),("Redo","Z","redo:"),("Cut","x","cut:"),("Copy","c","copy:"),("Paste","v","paste:"),("Select All","a","selectAll:")]{
            edit.addItem(withTitle:name,action:Selector(act),keyEquivalent:key)
        }
        let go=menu("Go")
        go.addItem(withTitle:"Back",action:#selector(back),keyEquivalent:"[")
        go.addItem(withTitle:"Forward",action:#selector(forward),keyEquivalent:"]")
        go.addItem(withTitle:"Reload",action:#selector(reload),keyEquivalent:"r")
        let windows=menu("Window")
        windows.addItem(withTitle:"Minimize",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        windows.addItem(withTitle:"Zoom",action:#selector(NSWindow.performZoom(_:)),keyEquivalent:"")
        NSApp.windowsMenu=windows
        NSApp.mainMenu=bar
    }
    @objc func back(){if browser.canGoBack {browser.goBack()}}
    @objc func forward(){if browser.canGoForward {browser.goForward()}}
    @objc func reload(){browser.reload()}
    @objc func inBrowser(){NSWorkspace.shared.open(origin)}
    @objc func compose(){revealMail();browser.evaluateJavaScript("document.querySelector('.compose')?.click()")}
    @objc func settings(){browser.evaluateJavaScript("document.querySelector('.connection')?.click()")}
}
@main struct Launch {
@MainActor static func main(){
let app=NSApplication.shared
let delegate=MailApp()
app.delegate=delegate
app.setActivationPolicy(.regular)
withExtendedLifetime(delegate){app.run()}
}
}
