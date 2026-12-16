"""Check native parity, allowing documented Apple-only ActivityKit changes."""
import os
import re
import subprocess
import sys
from pathlib import PurePosixPath

DOCS = {".md", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".icns", ".pdf"}
# Only these reviewed files are exclusively involved in the radio Live Activity.
ACTIVITYKIT_FILES = {
    "apple/LiveActivityKit/MANIFEST.sha256",
    "apple/LiveActivityKit/Sources/LiveKitPatterns.swift",
    "apple/LiveActivityKit/Tests/LiveActivityKitTests/LiveKitPatternsTests.swift",
    "apple/ios/App/WijahaWidgets/WijahaMomentLiveActivity.swift",
    "apple/ios/App/App/WijahaMoments.swift",
    "apple/ios/App/Shared/WijahaMoment.swift",
    "apple/NativeTests/Tests/NativeCoreTests/WijahaMomentTests.swift",
}

# The shared web timer also runs on Windows. These files only connect it to ActivityKit.
SPEECH_BRIDGE_FILES = {
    "src/native/liveMoment.ts",
    "src/native/liveMoment.test.ts",
    "src/pages/tools/LivePage.tsx",
    "src/components/tools/SpeechTimerPanel.tsx",
    "src/shared/tools/speechTimer.ts",
}

GUARD_FILES = {
    ".github/workflows/windows-parity.yml",
    ".github/scripts/windows_parity.py",
    ".github/scripts/test_windows_parity.py",
}


def allowed(changed, body):
    native = [p for p in changed if p.startswith(("apple/", "android/", "google/", "play/"))
              and PurePosixPath(p).suffix.lower() not in DOCS and ".xcassets/" not in p]
    windows = [p for p in changed if p.startswith("windows/")
               and PurePosixPath(p).suffix.lower() not in DOCS]
    if not native or windows:
        return True
    section = re.search(r"(?im)^##\s+Windows\s*$([\s\S]*?)(?=^#{1,6}\s|\Z)", body)
    return (set(native) <= ACTIVITYKIT_FILES
            and all(p in ACTIVITYKIT_FILES | GUARD_FILES | SPEECH_BRIDGE_FILES or PurePosixPath(p).suffix.lower() in DOCS for p in changed)
            and section is not None and "ActivityKit-only" in section.group(1)
            and len(section.group(1).strip()) >= 60)


if __name__ == "__main__":
    paths = subprocess.check_output(["git", "diff", "--name-only", os.environ["BASE_SHA"] + "..." + os.environ["HEAD_SHA"]], text=True).splitlines()
    if not allowed(paths, os.environ.get("PR_BODY", "")):
        sys.exit("Native changes require Windows parity or a documented ActivityKit-only exception.")
    print("Native parity verified.")
