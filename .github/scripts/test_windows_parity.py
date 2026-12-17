import unittest
from windows_parity import allowed


class ParityTests(unittest.TestCase):
    body = "## Windows\nActivityKit-only: Windows has no ActivityKit widget or Dynamic Island surface."

    def test_scoped_exception(self):
        paths = ["apple/ios/App/WijahaWidgets/WijahaMomentLiveActivity.swift"]
        self.assertTrue(allowed(paths, self.body))
        self.assertFalse(allowed(paths, ""))
        self.assertFalse(allowed(paths + ["apple/ios/App/App/AppDelegate.swift"], self.body))
        self.assertFalse(allowed(paths + ["src/server/auth.ts"], self.body))

    def test_speech_bridge_is_scoped(self):
        paths = ["apple/ios/App/Shared/WijahaMoment.swift", "src/shared/tools/speechTimer.ts"]
        self.assertTrue(allowed(paths, self.body))
        self.assertFalse(allowed(paths + ["src/server/auth.ts"], self.body))

    def test_widget_exception_is_scoped(self):
        body = "## Windows exception\nWidgetKit-only: Home Screen widgets have no counterpart in the Windows app at all."
        paths = ["apple/ios/App/WijahaWidgets/WijahaWidgets.swift"]
        self.assertTrue(allowed(paths, body))
        self.assertFalse(allowed(paths, ""))
        self.assertFalse(allowed(paths + ["apple/ios/App/App/AppDelegate.swift"], body))

    def test_existing_parity(self):
        self.assertTrue(allowed(["apple/a.swift", "windows/a.cs"], ""))
        self.assertFalse(allowed(["apple/a.swift"], self.body))


if __name__ == "__main__":
    unittest.main()
