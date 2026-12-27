import AppKit

guard let mark = NSImage(contentsOfFile: "public/marks/mail.svg") else {
    fatalError("Could not load mail.svg")
}

let charcoal = NSColor(srgbRed: 0.108, green: 0.108, blue: 0.118, alpha: 1)

func png(_ pixels: Int, draw: (CGFloat) -> Void) throws -> Data {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    draw(CGFloat(pixels))
    return bitmap.representation(using: .png, properties: [:])!
}

// Render the same vector directly at every size. The tile shows through the fold.
for scale in [1, 2] {
    for size in [16, 32, 128, 256, 512] {
        let image = try png(size * scale) { pixels in
            let unit = pixels / 1024
            let tile = NSRect(x: 100 * unit, y: 100 * unit, width: 824 * unit, height: 824 * unit)
            charcoal.setFill()
            NSBezierPath(roundedRect: tile, xRadius: 185 * unit, yRadius: 185 * unit).fill()
            let width = 648 * unit
            mark.draw(in: NSRect(x: tile.midX - width / 2, y: tile.midY - width * 0.375,
                                 width: width, height: width * 0.75))
        }
        let suffix = scale == 2 ? "@2x" : ""
        let path = "build/Mail.iconset/icon_\(size)x\(size)\(suffix).png"
        try image.write(to: URL(fileURLWithPath: path))
        if size * scale == 1024 {
            try image.write(to: URL(fileURLWithPath: "build/Mail-icon.png"))
        }
    }
}

// Keep a dark fold on light browser tabs while leaving the outside transparent.
let favicon = try png(32) { _ in
    charcoal.setFill()
    NSRect(x: 2, y: 12, width: 28, height: 13).fill()
    mark.draw(in: NSRect(x: 0, y: 4, width: 32, height: 24))
}
try favicon.write(to: URL(fileURLWithPath: "public/marks/mail.png"))
