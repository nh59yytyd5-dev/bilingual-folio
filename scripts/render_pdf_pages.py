#!/usr/bin/env python3
"""Render source PDF pages to PNG images and extract layout text for visual proofreading.

Usage:
    python3 scripts/render_pdf_pages.py <source.pdf> --start 1 --end 25 --out ./work/pages [--dpi 180]

Uses Poppler (`pdftoppm` + `pdftotext`) when available; falls back automatically to macOS
native PDFKit (`/usr/bin/swift`) on macOS when Poppler is not installed.
"""

from __future__ import annotations

import argparse
import platform
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

MACOS_SWIFT_RENDERER = r"""
import Foundation
import PDFKit
import AppKit

let args = CommandLine.arguments
guard args.count >= 6,
      let startPage = Int(args[2]),
      let endPage = Int(args[3]),
      let dpi = Double(args[5]) else {
    fputs("Invalid arguments\n", stderr)
    exit(2)
}
let pdfURL = URL(fileURLWithPath: args[1])
let outDir = URL(fileURLWithPath: args[4], isDirectory: true)
guard let doc = PDFDocument(url: pdfURL) else {
    fputs("Failed to open PDF: \(pdfURL.path)\n", stderr)
    exit(1)
}
let total = doc.pageCount
let lo = max(1, startPage)
let hi = min(total, endPage)
let scale = CGFloat(dpi / 72.0)

for p in lo...hi {
    guard let page = doc.page(at: p - 1) else { continue }
    let bounds = page.bounds(for: .mediaBox)
    let w = Int(ceil(bounds.width * scale))
    let h = Int(ceil(bounds.height * scale))
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: w,
        pixelsHigh: h,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else { continue }

    NSGraphicsContext.saveGraphicsState()
    if let ctx = NSGraphicsContext(bitmapImageRep: rep) {
        NSGraphicsContext.current = ctx
        NSColor.white.setFill()
        NSRect(x: 0, y: 0, width: w, height: h).fill()
        let cg = ctx.cgContext
        cg.saveGState()
        cg.scaleBy(x: scale, y: scale)
        page.draw(with: .mediaBox, to: cg)
        cg.restoreGState()
    }
    NSGraphicsContext.restoreGraphicsState()

    let numStr = String(format: "%03d", p)
    if let png = rep.representation(using: .png, properties: [:]) {
        try? png.write(to: outDir.appendingPathComponent("page-\(numStr).png"))
    }
    if let txt = page.string {
        try? txt.write(
            to: outDir.appendingPathComponent("page-\(numStr).txt"),
            atomically: true,
            encoding: .utf8
        )
    }
}
print("Rendered PDF pages \(lo)..\(hi) (of \(total)) via macOS PDFKit")
"""


def render_with_poppler(pdf: Path, start: int, end: int, out_dir: Path, dpi: int) -> None:
    pdftoppm = shutil.which("pdftoppm")
    pdftotext = shutil.which("pdftotext")
    if not pdftoppm:
        raise RuntimeError("pdftoppm not found")

    prefix = out_dir / "page"
    subprocess.run(
        [
            pdftoppm,
            "-png",
            "-r",
            str(dpi),
            "-f",
            str(start),
            "-l",
            str(end),
            str(pdf),
            str(prefix),
        ],
        check=True,
    )
    if pdftotext:
        for p in range(start, end + 1):
            txt_out = out_dir / f"page-{p:03d}.txt"
            subprocess.run(
                [
                    pdftotext,
                    "-layout",
                    "-f",
                    str(p),
                    "-l",
                    str(p),
                    str(pdf),
                    str(txt_out),
                ],
                check=False,
            )
    print(f"Rendered PDF pages {start}..{end} to {out_dir} via Poppler ({dpi} DPI)")


def render_with_macos_pdfkit(pdf: Path, start: int, end: int, out_dir: Path, dpi: int) -> None:
    swift = shutil.which("swift")
    if not swift or platform.system() != "Darwin":
        raise RuntimeError(
            "Neither Poppler (`pdftoppm`) nor macOS `swift` PDFKit fallback is available. "
            "Install Poppler (`brew install poppler` or `apt-get install poppler-utils`)."
        )
    with tempfile.NamedTemporaryFile("w", suffix=".swift", delete=False, encoding="utf-8") as tmp:
        tmp.write(MACOS_SWIFT_RENDERER)
        script_path = Path(tmp.name)
    try:
        subprocess.run(
            [swift, str(script_path), str(pdf), str(start), str(end), str(out_dir), str(dpi)],
            check=True,
        )
    finally:
        script_path.unlink(missing_ok=True)


def main() -> int:
    ap = argparse.ArgumentParser(description="Render PDF pages to PNG + text for proofreading.")
    ap.add_argument("pdf", type=Path, help="Path to source PDF")
    ap.add_argument("--start", "-f", type=int, default=1, help="First PDF page (1-indexed)")
    ap.add_argument("--end", "-l", type=int, required=True, help="Last PDF page (1-indexed)")
    ap.add_argument("--out", "-o", type=Path, required=True, help="Output directory for PNGs/TXTs")
    ap.add_argument("--dpi", type=int, default=180, help="Render DPI (default: 180)")
    args = ap.parse_args()

    pdf = args.pdf.expanduser().resolve()
    if not pdf.is_file():
        print(f"Error: PDF not found: {pdf}", file=sys.stderr)
        return 1
    if args.start < 1 or args.end < args.start:
        print(f"Error: invalid page range {args.start}..{args.end}", file=sys.stderr)
        return 1

    out_dir = args.out.expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if shutil.which("pdftoppm"):
        render_with_poppler(pdf, args.start, args.end, out_dir, args.dpi)
    else:
        render_with_macos_pdfkit(pdf, args.start, args.end, out_dir, args.dpi)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
