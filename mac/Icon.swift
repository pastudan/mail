import AppKit

// Rasterize the same envelope as the header at every native Dock resolution.
guard let mark = NSImage(contentsOfFile: "public/marks/mail.svg") else {
    fatalError("Could not render mail.svg")
}
for scale in [1, 2] {
    for size in [16, 32, 128, 256, 512] {
        let pixels = size * scale
        let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: image)!
        let ctx = NSGraphicsContext.current!.cgContext
        let ratio = CGFloat(pixels) / 1024
        ctx.scaleBy(x: ratio, y: ratio)
        let tile = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824),
                                xRadius: 185, yRadius: 185)
        ctx.saveGState()
        ctx.setShadow(offset: CGSize(width: 0, height: -12*ratio), blur: 22*ratio,
                      color: NSColor.black.withAlphaComponent(0.34).cgColor)
        NSColor.black.setFill()
        tile.fill()
        ctx.restoreGState()
        NSGradient(starting: NSColor(white: 0.08, alpha: 1),
                   ending: NSColor(white: 0.23, alpha: 1))!.draw(in: tile, angle: 90)
        NSColor.white.withAlphaComponent(0.15).setStroke()
        tile.lineWidth = 3
        tile.stroke()
        let w: CGFloat = size == 16 ? 720 : 648
        let h = w * 0.75
        let rect = NSRect(x: (1024-w)/2, y: (1024-h)/2, width: w, height: h)
        mark.draw(in: rect)
        let name = "build/Mail.iconset/icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
        try image.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: name))
    }
}

// A small fallback for browsers that do not render SVG favicons.
let favicon = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 32, pixelsHigh: 32,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: favicon)!
mark.draw(in: NSRect(x: 0, y: 4, width: 32, height: 24))
try favicon.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "public/marks/mail.png"))
