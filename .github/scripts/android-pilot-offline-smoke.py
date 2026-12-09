from argparse import ArgumentParser
from pathlib import Path
import re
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


def read_screen(serial):
    path = "/data/local/tmp/nosmo-offline-smoke.xml"
    adb(serial, "shell", "rm", "-f", path)
    adb(serial, "shell", "uiautomator", "dump", path)
    return ElementTree.fromstring(adb(serial, "shell", "cat", path))


def has_label(node, label):
    return any((node.get(attr) or "").strip() == label for attr in ("text", "content-desc"))


def webview_has_text(serial, package, expected):
    screen = read_screen(serial)
    for node in screen.iter("node"):
        if node.get("class") == "android.webkit.WebView" and node.get("package") == package:
            if any(has_label(child, expected) for child in node.iter("node")):
                return True
    return False


def tap_matching(serial, matches):
    for node in read_screen(serial).iter("node"):
        if node.get("enabled") != "true" or not matches(node):
            continue
        left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds", "")))
        if right > left and bottom > top:
            adb(serial, "shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
            return True
    return False


def tap_worker(serial, label, package="tech.nosmo.work", scroll=False):
    def try_tap():
        if tap_matching(serial, lambda node: node.get("package") == package and has_label(node, label)):
            return True
        if scroll:
            resolution = re.findall(r"(\d+)x(\d+)", adb(serial, "shell", "wm", "size"))[-1]
            width, height = map(int, resolution)
            x = str(width // 2)
            adb(serial, "shell", "input", "swipe", x, str(height * 2 // 3), x, str(height // 3), "350")
        return False

    wait_for(
        try_tap,
        f"Worker control {label!r}", timeout=20,
    )


def native_camera_package(serial):
    camera_component = adb(serial, "shell", "cmd", "package", "resolve-activity", "--brief",
                           "-a", "android.media.action.IMAGE_CAPTURE").splitlines()[-1]
    if "/" not in camera_component:
        raise SystemExit("The emulator does not have a camera for ACTION_IMAGE_CAPTURE")
    return camera_component.split("/", 1)[0]


def open_native_camera(serial, worker_package, camera_package, label):
    tap_worker(serial, label, worker_package)
    wait_for(lambda: any(node.get("package") == camera_package for node in read_screen(serial).iter("node")),
             "native Camera activity", timeout=25)


def capture_native_photo(serial, worker_package, camera_package, preview):
    def camera_control(labels, ids=()):
        return tap_matching(serial, lambda node: node.get("package") == camera_package and (
            any(has_label(node, label) for label in labels) or node.get("resource-id", "").split("/")[-1] in ids
        ))

    wait_for(lambda: camera_control(("Take photo", "Shutter", "Capture"),
                                   ("shutter_button", "capture_button")),
             "native camera shutter", timeout=25)
    wait_for(lambda: camera_control(("Done", "OK", "Use photo", "Confirm"),
                                   ("done_button", "btn_done", "confirm_button"))
             or webview_has_text(serial, worker_package, preview),
             "photo confirmation or Worker preview", timeout=25)
    wait_for(lambda: webview_has_text(serial, worker_package, preview), "captured image preview", timeout=20)


def verify_work_camera(serial, package, camera_package):
    tap_worker(serial, "Apps", package)
    tap_worker(serial, "Work Camera", package)
    wait_for(lambda: webview_has_text(serial, package, "Take photo"), "Work Camera dialog", timeout=20)
    open_native_camera(serial, package, camera_package, "Take photo")
    adb(serial, "shell", "input", "keyevent", "KEYCODE_BACK")
    wait_for(lambda: webview_has_text(serial, package, "Take photo"), "Worker after camera cancellation", timeout=20)
    if webview_has_text(serial, package, "Discard selection"):
        raise SystemExit("Cancelling the camera should leave the draft without a photo")

    open_native_camera(serial, package, camera_package, "Take photo")
    capture_native_photo(serial, package, camera_package, "Discard selection")
    tap_worker(serial, "Save site photo", package, scroll=True)
    wait_for(lambda: webview_has_text(serial, package, "Saved on this device."), "local photo save", timeout=20)
    adb(serial, "shell", "am", "force-stop", package)
    adb(serial, "shell", "am", "start", "-W", "-n", f"{package}/tech.nosmo.work.MainActivity", timeout=45)
    tap_worker(serial, "Open Work Camera", package)
    wait_for(lambda: webview_has_text(serial, package, "Site gallery (1)"), "saved photo after relaunch", timeout=25)
    print("Worker: native camera cancellation, capture and offline persistence passed", flush=True)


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


def verify_level_camera(serial, package):
    tap_worker(serial, "Level camera", package, scroll=True)
    tap_worker(serial, "Capture photo", package, scroll=True)
    wait_for(lambda: webview_has_text(serial, package, "Discard selection"), "level-camera photo preview", timeout=20)
    print("Worker QA: live camera preview and capture passed", flush=True)


def verify_document_scan(serial, package, camera_package):
    tap_worker(serial, "Close Work Camera", package)
    open_native_camera(serial, package, camera_package, "Scan document")
    capture_native_photo(serial, package, camera_package, "Document photo preview")

    def save_disabled():
        return any(node.get("package") == package and has_label(node, "Save") and node.get("enabled") == "false"
                   for node in read_screen(serial).iter("node"))

    wait_for(save_disabled, "disabled Save before naming the scan", timeout=15)
    wait_for(lambda: tap_matching(serial, lambda node: node.get("package") == package
                                  and node.get("class") == "android.widget.EditText"),
             "document name input", timeout=20)
    adb(serial, "shell", "input", "text", "QA")
    wait_for(lambda: webview_has_text(serial, package, "QA"), "two typed characters", timeout=15)
    wait_for(save_disabled, "disabled Save with two characters", timeout=15)
    adb(serial, "shell", "input", "text", "S")
    adb(serial, "shell", "input", "keyevent", "KEYCODE_BACK")
    tap_worker(serial, "Save", package)
    wait_for(lambda: webview_has_text(serial, package, "Photographed document saved on this device."),
             "committed local scan", timeout=20)
    adb(serial, "shell", "am", "force-stop", package)
    adb(serial, "shell", "am", "start", "-W", "-n", f"{package}/tech.nosmo.work.MainActivity", timeout=45)
    tap_worker(serial, "Documents", package)
    wait_for(lambda: tap_matching(serial, lambda node: node.get("package") == package and
                                  any("QAS" in (node.get(attr) or "") for attr in ("text", "content-desc"))),
             "opening the saved scan after relaunch", timeout=25)
    wait_for(lambda: webview_has_text(serial, package, "Close photo"), "saved image viewer", timeout=20)
    print("Worker QA: native document scan, three-character name and offline reopen passed", flush=True)


def main():
    parser = ArgumentParser(description="Install the pilot debug APKs on a disposable API 36 emulator.")
    parser.add_argument("serial")
    parser.add_argument("worker", type=Path)
    parser.add_argument("agency", type=Path)
    parser.add_argument("--fold-qa", type=Path)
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
    adb(serial, "shell", "wm", "density", "320")
    adb(serial, "shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb(serial, "shell", "svc", "wifi", "disable")
    adb(serial, "shell", "svc", "data", "disable")
    if adb(serial, "shell", "settings", "get", "global", "airplane_mode_on") != "1":
        raise SystemExit("Could not put the emulator in airplane mode")

    worker_package = "tech.nosmo.work"
    verify_app(serial, args.worker, worker_package, ".MainActivity", "NOSMO Worker")
    camera_package = worker_package
    if args.fold_qa:
        camera_package = "tech.nosmo.work.qa.scan"
        verify_app(serial, args.fold_qa, camera_package, "tech.nosmo.work.MainActivity", "NOSMO Worker")
        for package in (worker_package, camera_package):
            if not adb(serial, "shell", "pm", "path", package).startswith("package:"):
                raise SystemExit(f"Missing side-by-side install for {package}")
        print("Worker and Worker QA coexist as separate packages", flush=True)
    try:
        adb(serial, "shell", "pm", "grant", camera_package, "android.permission.CAMERA")
        native_camera = native_camera_package(serial)
        verify_work_camera(serial, camera_package, native_camera)
        if args.fold_qa:
            verify_level_camera(serial, camera_package)
            verify_document_scan(serial, camera_package, native_camera)
    except (SystemExit, subprocess.SubprocessError):
        # Only this disposable emulator with synthetic data is used by this test.
        try:
            for node in read_screen(serial).iter("node"):
                values = tuple(node.get(attr, "") for attr in ("class", "resource-id", "text", "content-desc"))
                if any(values[1:]) or values[0] == "android.widget.EditText":
                    print("Android UI:", *values, node.get("enabled"), node.get("bounds"), flush=True)
        except (subprocess.SubprocessError, ElementTree.ParseError):
            pass
        raise
    verify_app(serial, args.agency, "tech.nosmo.agency", ".AgencyActivity", "Agency Desk")


if __name__ == "__main__":
    main()
