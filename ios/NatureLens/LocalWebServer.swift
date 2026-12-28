import Foundation
import Network

/// Serves the bundled Next.js static export on localhost so absolute `/_next` paths resolve.
final class LocalWebServer {
    private let root: URL
    private var listener: NWListener?
    private let queue = DispatchQueue(label: "org.newleaf.naturelens.web")

    init(root: URL) {
        self.root = root.standardizedFileURL
    }

    func start() throws -> UInt16 {
        let listener = try NWListener(using: .tcp, on: .any)
        self.listener = listener
        let ready = DispatchSemaphore(value: 0)
        var boundPort: UInt16 = 0
        var startError: Error?

        listener.stateUpdateHandler = { state in
            switch state {
            case .ready:
                boundPort = listener.port?.rawValue ?? 0
                ready.signal()
            case .failed(let error):
                startError = error
                ready.signal()
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            self?.serve(connection)
        }
        listener.start(queue: queue)

        if ready.wait(timeout: .now() + 3) == .timedOut {
            throw ServerError.timeout
        }
        if let startError { throw startError }
        if boundPort == 0 { throw ServerError.noPort }
        return boundPort
    }

    private func serve(_ connection: NWConnection) {
        connection.start(queue: queue)
        receive(on: connection, buffer: Data())
    }

    private func receive(on connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { [weak self] data, _, isComplete, error in
            guard let self else { return }
            var next = buffer
            if let data { next.append(data) }
            if next.range(of: Data("\r\n\r\n".utf8)) != nil {
                self.respond(on: connection, request: next)
                return
            }
            if isComplete || error != nil || next.count > 64 * 1024 {
                connection.cancel()
                return
            }
            self.receive(on: connection, buffer: next)
        }
    }

    private func respond(on connection: NWConnection, request: Data) {
        let headerText = String(decoding: request, as: UTF8.self)
        let firstLine = headerText.split(separator: "\r\n", maxSplits: 1, omittingEmptySubsequences: false).first ?? ""
        let parts = firstLine.split(separator: " ")
        let method = parts.first.map(String.init) ?? "GET"
        let rawPath = parts.dropFirst().first.map(String.init) ?? "/"
        let path = Self.normalizedPath(rawPath)

        guard method == "GET" || method == "HEAD" else {
            send(connection, status: 405, contentType: "text/plain; charset=utf-8", body: Data("Method Not Allowed".utf8), headOnly: method == "HEAD")
            return
        }

        guard let fileURL = resolve(path), let body = try? Data(contentsOf: fileURL) else {
            send(connection, status: 404, contentType: "text/plain; charset=utf-8", body: Data("Not Found".utf8), headOnly: method == "HEAD")
            return
        }

        send(connection, status: 200, contentType: Self.mimeType(for: fileURL), body: body, headOnly: method == "HEAD")
    }

    private func resolve(_ path: String) -> URL? {
        let relative = path.hasPrefix("/") ? String(path.dropFirst()) : path
        var candidate = root.appendingPathComponent(relative).standardizedFileURL
        var isDirectory: ObjCBool = false
        if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDirectory), isDirectory.boolValue {
            candidate = candidate.appendingPathComponent("index.html")
        } else if !FileManager.default.fileExists(atPath: candidate.path) {
            let html = candidate.appendingPathExtension("html")
            let indexed = candidate.appendingPathComponent("index.html")
            if FileManager.default.fileExists(atPath: indexed.path) {
                candidate = indexed
            } else if FileManager.default.fileExists(atPath: html.path) {
                candidate = html
            }
        }
        guard candidate.path.hasPrefix(root.path) else { return nil }
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDir), !isDir.boolValue else { return nil }
        return candidate
    }

    private func send(_ connection: NWConnection, status: Int, contentType: String, body: Data, headOnly: Bool) {
        let reason = status == 200 ? "OK" : (status == 404 ? "Not Found" : "Error")
        var header = "HTTP/1.1 \(status) \(reason)\r\n"
        header += "Content-Type: \(contentType)\r\n"
        header += "Content-Length: \(body.count)\r\n"
        header += "Cache-Control: no-cache\r\n"
        header += "Connection: close\r\n\r\n"
        var payload = Data(header.utf8)
        if !headOnly { payload.append(body) }
        connection.send(content: payload, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }

    private static func normalizedPath(_ rawPath: String) -> String {
        let withoutQuery = rawPath.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? "/"
        let decoded = withoutQuery.removingPercentEncoding ?? withoutQuery
        if decoded.isEmpty { return "/" }
        return decoded
    }

    private static func mimeType(for url: URL) -> String {
        switch url.pathExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "txt": return "text/plain; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "gif": return "image/gif"
        case "ico": return "image/x-icon"
        case "woff": return "font/woff"
        case "woff2": return "font/woff2"
        case "ttf": return "font/ttf"
        case "map": return "application/json"
        default: return "application/octet-stream"
        }
    }

    enum ServerError: Error {
        case timeout
        case noPort
    }
}
