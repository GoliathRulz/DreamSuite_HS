// Exercise the actual installed Mac application in the logged-in desktop session.
// Flow: open by path, observe its own visible window, request normal quit and repeat.
// Works with: test-mac-install.sh on a disposable GitHub Mac.
import AppKit
import CoreGraphics

// Wait for a real on-screen app window without capturing a screenshot or its title.
func visible(_ app: NSRunningApplication) -> Bool {
    guard let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                   kCGNullWindowID) as? [[String: Any]] else { return false }
    return windows.contains { window in
        guard let owner = window[kCGWindowOwnerPID as String] as? NSNumber,
              let layer = window[kCGWindowLayer as String] as? NSNumber,
              let bounds = window[kCGWindowBounds as String] as? [String: NSNumber],
              let w = bounds["Width"], let h = bounds["Height"] else { return false }
        return owner.int32Value == app.processIdentifier && layer.intValue == 0 &&
               w.intValue >= 600 && h.intValue >= 400
    }
}

// Pump the main run loop while waiting for launch or termination notifications.
func waitUntil(_ seconds: Int, _ ready: () -> Bool) {
    for _ in 0..<(seconds * 4) {
        if ready() { return }
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.25))
    }
    fatalError("Timed out waiting for the installed application")
}

// Only interact with the process returned by Launch Services for this exact app.
func exercise(_ path: URL) {
    var launched: NSRunningApplication?
    NSWorkspace.shared.openApplication(at: path, configuration: NSWorkspace.OpenConfiguration()) { app, error in
        guard error == nil, let app = app else { fatalError("Launch Services refused the application") }
        launched = app
    }
    waitUntil(45) { launched != nil }
    guard let app = launched, app.bundleURL?.standardizedFileURL.path == path.path else {
        fatalError("Unexpected application path")
    }
    waitUntil(45) { app.isFinishedLaunching && !app.isTerminated && visible(app) }
    RunLoop.current.run(until: Date(timeIntervalSinceNow: 8))
    precondition(!app.isTerminated && visible(app), "Application lost its main window")
    print("Installed application stayed open with a visible window")
    precondition(app.terminate(), "Normal quit refused")
    waitUntil(30) { app.isTerminated }
}

for _ in 0..<2 {
    exercise(URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true))
}
