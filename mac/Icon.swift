import AppKit

guard let artwork = NSImage(contentsOfFile: "mac/Mail.svg"),
      let mark = NSImage(contentsOfFile: "public/marks/mail.svg") else {
    fatalError("Could not load the Mail artwork")
}

func render(_ pixels: Int, draw: (CGContext, CGRect) -> Void) -> CGImage {
    let context = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8,
                            bytesPerRow: pixels * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue |
                                        CGBitmapInfo.byteOrder32Big.rawValue)!
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
    context.interpolationQuality = .high
    draw(context, CGRect(x: 0, y: 0, width: pixels, height: pixels))
    return context.makeImage()!
}

func save(_ image: CGImage, to path: String) throws {
    let bitmap = NSBitmapImageRep(cgImage: image)
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

// Align the vector fold and the texture once on the original pixel grid.
// Every Dock size comes from that same composite, including the shadow.
let master = render(1254) { _, bounds in artwork.draw(in: bounds) }
try save(master, to: "build/Mail-icon.png")
for scale in [1, 2] {
    for size in [16, 32, 128, 256, 512] {
        let image = render(size * scale) { context, bounds in
            context.draw(master, in: bounds)
        }
        let suffix = scale == 2 ? "@2x" : ""
        try save(image, to: "build/Mail.iconset/icon_\(size)x\(size)\(suffix).png")
    }
}

// The tab and menu bar use the standalone vector without the Dock tile.
let favicon = render(32) { _, bounds in mark.draw(in: bounds.insetBy(dx: 0, dy: 4)) }
try save(favicon, to: "public/marks/mail.png")
