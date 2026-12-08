from argparse import ArgumentParser
from pathlib import Path
import subprocess
from time import monotonic, sleep
from xml.etree import ElementTree


def adb(serial, *args, timeout=15):
    return subprocess.run(
        ["adb", "-s", serial, *args], capture_output=True, text=True, check=True, timeout=timeout,
    ).stdout.strip()


def wait_for(check, description, timeout):
    deadline = monotonic() + timeout
    while monotonic() < deadline:
        try:
            if check():
                return
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, ElementTree.ParseError):
            # ADB can be unavailable during boot, and UI dumps can fail while a view is changing.
            pass
        sleep(2)
    raise SystemExit(f"Timed out waiting for {description}")


def webview_has_text(serial, package, expected):
    path = "/data/local/tmp/nosmo-offline-smoke.xml"
    adb(serial, "shell", "rm", "-f", path)
    adb(serial, "shell", "uiautomator", "dump", path)
    screen = ElementTree.fromstring(adb(serial, "shell", "cat", path))
    for node in screen.iter("node"):
        if node.get("class") == "android.webkit.WebView" and node.get("package") == package:
            if any(
                (child.get(attribute) or "").strip() == expected
                for child in node.iter("node")
                for attribute in ("text", "content-desc")
            ):
                return True
    return False


def verify_app(serial, apk, package, activity, expected):
    if "Success" not in adb(serial, "install", str(apk), timeout=90):
        raise SystemExit(f"Install did not succeed for {package}")
    start = adb(serial, "shell", "am", "start", "-W", "-n", f"{package}/{activity}", timeout=45)
    if "Status: ok" not in start:
        raise SystemExit(f"Could not launch {package}")
    wait_for(
        lambda: webview_has_text(serial, package, expected),
        f"{package} to render {expected!r} inside its WebView offline", timeout=70,
    )
    print(f"{package}: APK installed and {expected!r} rendered offline", flush=True)


def main():
    parser = ArgumentParser(description="Install the pilot debug APKs on a disposable API 36 emulator.")
    parser.add_argument("serial")
    parser.add_argument("worker", type=Path)
    parser.add_argument("agency", type=Path)
    args = parser.parse_args()
    serial = args.serial

    if not serial.startswith("emulator-"):
        parser.error("Use a disposable ADB emulator, such as emulator-5554")
    wait_for(lambda: adb(serial, "shell", "getprop", "sys.boot_completed") == "1",
             "Android emulator boot", timeout=240)
    if adb(serial, "shell", "getprop", "ro.build.version.sdk") != "36":
        raise SystemExit("The smoke test requires an Android API 36 emulator")

    adb(serial, "shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb(serial, "shell", "wm", "dismiss-keyguard")
    adb(serial, "shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb(serial, "shell", "svc", "wifi", "disable")
    adb(serial, "shell", "svc", "data", "disable")
    if adb(serial, "shell", "settings", "get", "global", "airplane_mode_on") != "1":
        raise SystemExit("Could not put the emulator in airplane mode")

    verify_app(serial, args.worker, "tech.nosmo.work", ".MainActivity", "NOSMO Worker")
    verify_app(serial, args.agency, "tech.nosmo.agency", ".AgencyActivity", "Agency Desk")


if __name__ == "__main__":
    main()
