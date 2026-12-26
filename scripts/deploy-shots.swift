// Photographs the deployed screens in a clean, phone-sized WebKit (macOS only, nothing to install).
//   swift scripts/deploy-shots.swift            -> docs/deploy/latest/*.jpg
// Uses the app's own bundled maple sample, never a person's photo. Each shot starts with empty storage.
import AppKit
import WebKit

let home = "https://nature-lens-mvp.pages.dev"
let worker = "https://nature-lens.light-one.workers.dev"
let out = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "docs/deploy/latest")

let tools = """
const wait = async (find, what, ms = 60000) => {
  const end = Date.now() + ms;
  for (;;) { const hit = find(); if (hit) return hit; if (Date.now() > end) throw new Error('not found: ' + what); await new Promise(r => setTimeout(r, 150)); }
};
const seen = e => e.getClientRects().length > 0 && !e.disabled;
const button = text => wait(() => [...document.querySelectorAll('button,a')].find(e => seen(e) && ((e.textContent || '') + (e.getAttribute('aria-label') || '')).includes(text)), text);
const tap = async text => (await button(text)).click();
const pick = async () => {
  const input = await wait(() => document.querySelector('input[aria-label="앨범에서 사진 고르기"]'), 'album input');
  const blob = await (await fetch('/lens-plants/maple.jpg')).blob();
  const bag = new DataTransfer(); bag.items.add(new File([blob], 'maple.jpg', { type: 'image/jpeg' }));
  input.files = bag.files; input.dispatchEvent(new Event('change', { bubbles: true }));
};
await wait(() => document.querySelector('main'), 'page');
await new Promise(r => setTimeout(r, 1200));
"""

struct Shot { let name: String; let url: String; let steps: String; var size = NSSize(width: 390, height: 844) }
let shots = [
  Shot(name: "1-lens-home", url: home + "/lens/", steps: ""),
  Shot(name: "2-consent-card", url: home + "/lens/", steps: "await tap('식물 사진 촬영하기'); await pick(); await button('시작하고 식물 찾기');"),
  Shot(name: "3-candidates", url: home + "/lens/", steps: """
    await tap('식물 사진 촬영하기'); await pick(); await tap('시작하고 식물 찾기');
    await wait(() => !document.querySelector('.nl2-camera'), 'identification result', 80000);
    """),
  Shot(name: "4-camp", url: home + "/lens/", steps: "await tap('뉴리프 자연캠프');"),
  Shot(name: "5-guides", url: home + "/lens/", steps: "document.querySelectorAll('.nl2-dock button')[1].click();"),
  Shot(name: "6-yearbook", url: worker + "/lens/?tab=yearbook", steps: ""),
  Shot(name: "7-embed", url: home + "/embed/", steps: ""),
  Shot(name: "8-stories", url: home + "/embed/stories/", steps: ""),
  Shot(name: "9-second-photo", url: home + "/lens/", steps: """
    await tap('식물 사진 촬영하기'); await pick(); await tap('시작하고 식물 찾기');
    await wait(() => !document.querySelector('.nl2-camera'), 'identification result', 80000);
    document.querySelector('.nl2-root button').click();
    await tap('식물 사진 촬영하기'); await pick(); await button('식물 이름 후보 찾기');
    if (document.querySelector('.nl2-start-consent')) throw new Error('consent card shown twice');
    """),
  Shot(name: "11-newleaf-links", url: home + "/lens/", steps: """
    await button('뉴리프 공식 홈페이지'); await button('공개 링크 복사');
    document.querySelector('.nl2-public-links').scrollIntoView({ block: 'center' });
    """),
  Shot(name: "10-camp-big-screen", url: home + "/lens/?tab=camp&screen=1", steps: "await wait(() => document.querySelector('.nl2-screen'), 'big screen');", size: NSSize(width: 1280, height: 720)),
]

struct Failure: Error, CustomStringConvertible { let description: String }

@MainActor func take(_ shot: Shot) async throws {
  let config = WKWebViewConfiguration()
  config.websiteDataStore = .nonPersistent()
  let frame = NSRect(origin: .zero, size: shot.size)
  let view = WKWebView(frame: frame, configuration: config)
  let window = NSWindow(contentRect: frame.offsetBy(dx: -5000, dy: -5000), styleMask: .borderless, backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.contentView = view
  window.orderBack(nil)
  view.load(URLRequest(url: URL(string: shot.url)!))
  let start = Date()
  while view.isLoading || view.url == nil {
    if Date().timeIntervalSince(start) > 30 { throw Failure(description: "page did not load") }
    try await Task.sleep(nanoseconds: 200_000_000)
  }
  var problem: Error?
  do {
    _ = try await view.callAsyncJavaScript(tools + shot.steps + "\nawait new Promise(r => setTimeout(r, 1500)); return true;", arguments: [:], in: nil, contentWorld: .page)
  } catch { problem = error }
  let image = try await view.takeSnapshot(configuration: nil)
  guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
        let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.75]) else { throw Failure(description: "no image") }
  try jpeg.write(to: out.appendingPathComponent(shot.name + ".jpg"))
  window.close()
  if let problem = problem {
    let info = (problem as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? problem.localizedDescription
    throw Failure(description: "\(info)")
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
Task { @MainActor in
  try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
  var failed = 0
  await withTaskGroup(of: (String, String?).self) { group in
    for shot in shots {
      group.addTask { @MainActor in
        do { try await take(shot); return (shot.name, nil) } catch { return (shot.name, "\(error)") }
      }
    }
    for await (name, problem) in group {
      if let problem = problem { failed += 1; print("FAIL \(name): \(problem)") } else { print("ok   \(name)") }
    }
  }
  exit(failed == 0 ? 0 : 1)
}
app.run()
