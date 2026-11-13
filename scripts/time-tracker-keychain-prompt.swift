import AppKit
import Security
import Foundation

let service = "GanttBB Time Tracker"
let account = "api-key"

func itemQuery() -> [String: Any] {
    return [kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account]
}

func finish(_ status: String, code: Int32 = 0) -> Never {
    FileHandle.standardOutput.write(Data("{\"status\":\"\(status)\"}".utf8))
    exit(code)
}

func validToken(_ token: String) -> Bool {
    let forbidden = CharacterSet.controlCharacters.union(.newlines).union(.illegalCharacters)
    return !token.isEmpty && token.count <= 4096
        && token == token.trimmingCharacters(in: .whitespacesAndNewlines)
        && token.rangeOfCharacter(from: forbidden) == nil
}

func readToken() -> Never {
    var query = itemQuery()
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    guard status == errSecSuccess, let data = result as? Data,
          let token = String(data: data, encoding: .utf8), validToken(token) else {
        exit(3)
    }
    FileHandle.standardOutput.write(Data(token.utf8))
    exit(0)
}

func storeToken(_ token: String) -> Bool {
    var existenceQuery = itemQuery()
    existenceQuery[kSecMatchLimit as String] = kSecMatchLimitOne
    let existing = SecItemCopyMatching(existenceQuery as CFDictionary, nil)
    let attributes = [kSecValueData as String: Data(token.utf8)]
    if existing == errSecSuccess {
        let confirmation = NSAlert()
        confirmation.messageText = "Заменить ключ Time Tracker"
        confirmation.informativeText = "Новый ключ заменит сохранённый ключ Time Tracker."
        confirmation.addButton(withTitle: "Заменить ключ Time Tracker")
        confirmation.addButton(withTitle: "Отмена").keyEquivalent = "\u{1b}"
        guard confirmation.runModal() == .alertFirstButtonReturn else { return false }
        guard SecItemUpdate(itemQuery() as CFDictionary, attributes as CFDictionary) == errSecSuccess else {
            finish("failed", code: 1)
        }
        return true
    }
    guard existing == errSecItemNotFound else { finish("failed", code: 1) }
    var newItem = itemQuery()
    newItem[kSecValueData as String] = Data(token.utf8)
    guard SecItemAdd(newItem as CFDictionary, nil) == errSecSuccess else { finish("failed", code: 1) }
    return true
}

func showPrompt(preview: Bool) -> Never {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    app.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.messageText = "Time Tracker API"
    alert.informativeText = "Введите ключ с правами company.read, projects.read, people.read, tasks.read, time.read.\nКлюч хранится только в связке ключей macOS."
    let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 380, height: 28))
    field.isEditable = !preview
    field.placeholderString = "Ключ Time Tracker"
    field.setAccessibilityLabel("Ключ Time Tracker API")
    alert.accessoryView = field
    let save = alert.addButton(withTitle: "Сохранить ключ")
    save.isEnabled = !preview
    alert.addButton(withTitle: "Отмена").keyEquivalent = "\u{1b}"
    alert.window.initialFirstResponder = field
    while true {
        guard alert.runModal() == .alertFirstButtonReturn && !preview else { finish("cancelled") }
        let token = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard validToken(token) else {
            let warning = NSAlert()
            warning.messageText = "Проверьте ключ Time Tracker"
            warning.informativeText = "Нужен непустой ключ до 4096 символов без управляющих символов."
            warning.addButton(withTitle: "Вернуться")
            warning.runModal()
            continue
        }
        if storeToken(token) {
            field.stringValue = ""
            finish("saved")
        }
        finish("cancelled")
    }
}

guard CommandLine.arguments.count == 2 else { exit(2) }
switch CommandLine.arguments[1] {
case "read": readToken()
case "prompt": showPrompt(preview: false)
case "--preview": showPrompt(preview: true)
default: exit(2)
}
