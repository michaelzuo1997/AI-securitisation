// Read a PDF on macOS without installing anything.
//   swift pdf.swift text   in.pdf out.txt            text with =====PAGE n===== markers
//   swift pdf.swift images in.pdf outdir 8 11 14     those pages as PNG
import PDFKit

func fail(_ m: String) -> Never { FileHandle.standardError.write((m + "\n").data(using: .utf8)!); exit(1) }

let a = CommandLine.arguments
guard a.count >= 4, ["text", "images"].contains(a[1]) else {
  fail("usage: pdf.swift text in.pdf out.txt | pdf.swift images in.pdf outdir page...")
}
guard let doc = PDFDocument(url: URL(fileURLWithPath: a[2])) else { fail("cannot open \(a[2]) (missing, or not a PDF)") }
if doc.isLocked { fail("\(a[2]) is password protected") }

if a[1] == "text" {
  var out = "", empty: [Int] = []
  for i in 0..<doc.pageCount {
    let s = doc.page(at: i)?.string ?? ""
    if s.trimmingCharacters(in: .whitespacesAndNewlines).count < 20 { empty.append(i + 1) }
    out += "=====PAGE \(i + 1)=====\n\(s)\n"
  }
  do { try out.write(toFile: a[3], atomically: true, encoding: .utf8) } catch { fail("cannot write \(a[3])") }
  print("\(doc.pageCount) pages -> \(a[3])")
  if !empty.isEmpty { print("little or no text (scanned or blank), read as images: \(empty.map(String.init).joined(separator: " "))") }
} else {
  try? FileManager.default.createDirectory(atPath: a[3], withIntermediateDirectories: true)
  if a.count < 5 { fail("give at least one page number") }
  for arg in a[4...] {
    guard let n = Int(arg), n >= 1, n <= doc.pageCount, let p = doc.page(at: n - 1) else { fail("no page \(arg); the PDF has \(doc.pageCount)") }
    let img = p.thumbnail(of: NSSize(width: 1000, height: 1415), for: .mediaBox)
    guard let t = img.tiffRepresentation, let r = NSBitmapImageRep(data: t), let png = r.representation(using: .png, properties: [:]) else { fail("cannot draw page \(n)") }
    let f = "\(a[3])/p\(n).png"
    do { try png.write(to: URL(fileURLWithPath: f)) } catch { fail("cannot write \(f)") }
    print(f)
  }
}
