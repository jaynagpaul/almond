import XCTest

/// Taps through a study session in the real app, saving a screenshot at
/// each step. CI uploads them as the "screenshots" artifact.
final class StudySessionUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchEnvironment["ALMOND_FRESH_DATABASE"] = "1"
        app.launch()
    }

    func testAddCardsThenStudyThemWithAnAgainAndAnUndo() {
        let due = app.staticTexts["due-count"]
        XCTAssertTrue(due.waitForExistence(timeout: 10))
        XCTAssertEqual(due.label, "0")
        XCTAssertFalse(app.buttons["study"].isEnabled)
        snapshot("1 Empty home")

        app.buttons["add-card"].tap()
        add(front: "gato", back: "cat")
        add(front: "perro", back: "dog")
        snapshot("2 Adding cards")
        app.buttons["done-adding"].tap()
        XCTAssertTrue(due.waitForLabel("2"))
        snapshot("3 Two cards due")

        app.buttons["study"].tap()
        let front = app.staticTexts["card-front"]
        XCTAssertTrue(front.waitForExistence(timeout: 5))
        let first = front.label
        XCTAssertFalse(app.staticTexts["card-back"].exists, "the answer starts hidden")
        snapshot("4 Front")

        app.buttons["reveal"].tap()
        XCTAssertTrue(app.staticTexts["card-back"].waitForExistence(timeout: 5))
        snapshot("5 Answer with ratings")

        // Forgotten: it comes back at the end of this session.
        app.buttons["rate-again"].tap()
        XCTAssertTrue(front.waitForLabel(first == "gato" ? "perro" : "gato"))
        app.buttons["reveal"].tap()
        app.buttons["rate-good"].tap()
        XCTAssertTrue(front.waitForLabel(first))
        snapshot("6 Again card returns")
        app.buttons["reveal"].tap()
        app.buttons["rate-good"].tap()

        let reviewed = app.staticTexts["reviewed-count"]
        XCTAssertTrue(reviewed.waitForExistence(timeout: 5))
        XCTAssertTrue(reviewed.label.hasPrefix("3 "), reviewed.label)
        snapshot("7 Done")

        app.buttons["undo"].tap()
        XCTAssertTrue(app.staticTexts["card-back"].waitForExistence(timeout: 5), "undo returns to the revealed card")
        XCTAssertEqual(front.label, first)
        snapshot("8 After undo")
        app.buttons["rate-easy"].tap()
        XCTAssertTrue(reviewed.waitForExistence(timeout: 5))

        app.buttons["finish"].tap()
        XCTAssertTrue(due.waitForLabel("0"), "nothing is due again today")
        snapshot("9 Home after studying")
    }

    private func add(front: String, back: String) {
        // Multi-line fields can surface as text views, so match any type.
        let frontField = app.descendants(matching: .any)["front-field"].firstMatch
        XCTAssertTrue(frontField.waitForExistence(timeout: 5))
        frontField.tap()
        frontField.typeText(front)
        let backField = app.descendants(matching: .any)["back-field"].firstMatch
        backField.tap()
        backField.typeText(back)
        app.buttons["save-card"].tap()
    }

    private func snapshot(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

private extension XCUIElement {
    func waitForLabel(_ label: String, timeout: TimeInterval = 5) -> Bool {
        let match = NSPredicate(format: "label == %@", label)
        return XCTWaiter.wait(
            for: [XCTNSPredicateExpectation(predicate: match, object: self)],
            timeout: timeout
        ) == .completed
    }
}
