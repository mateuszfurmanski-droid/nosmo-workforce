from argparse import ArgumentParser
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile


def verify_version_code(package_line, package, play_version_code):
    match = re.search(r"\bversionCode='([0-9]+)'(?:\s|$)", package_line)
    if match is None:
        raise SystemExit(f"{package}: could not read the APK versionCode")
    version_code = int(match[1])
    if version_code <= play_version_code:
        raise SystemExit(
            f"{package}: APK versionCode {version_code} must exceed the recorded "
            f"Google Play versionCode {play_version_code}"
        )


def verify_apk(apk, tools, package, icon, activity, play_version_code=None, label=None):
    metadata = subprocess.check_output([tools / "aapt2", "dump", "badging", apk], text=True)
    package_line = next((line for line in metadata.splitlines() if line.startswith("package: ")), "")
    assert package_line.startswith(f"package: name='{package}' "), package_line
    if play_version_code is not None:
        verify_version_code(package_line, package, play_version_code)
    if label is not None:
        assert f"application-label:'{label}'" in metadata, f"{package}: incorrect app label"
    assert "targetSdkVersion:'36'" in metadata, f"{package}: incorrect target SDK"
    assert icon in metadata, f"{package}: incorrect launcher icon"
    assert f"launchable-activity: name='{activity}'" in metadata
    assert "ACCESS_BACKGROUND_LOCATION" not in metadata
    assert "READ_CONTACTS" not in metadata and "READ_MEDIA_" not in metadata
    subprocess.run([tools / "apksigner", "verify", "--verbose", apk], check=True)
    print(package_line)


def check_worker_bundle(worker):
    with ZipFile(worker) as apk:
        page = apk.read("assets/web/index.html")
        assert b'nosmo-android-bundle' in page and b'worker-bottom-nav' in page
        assert any(name.startswith("assets/web/assets/") and name.endswith(".js") for name in apk.namelist())


def check_agency_bundle(agency, agency_public):
    with ZipFile(agency) as apk:
        for asset in sorted(agency_public.rglob("*")):
            if asset.is_file():
                path = asset.relative_to(agency_public).as_posix()
                assert apk.read(f"assets/web/{path}") == asset.read_bytes(), path


def main():
    cli = ArgumentParser()
    cli.add_argument("build_tools", type=Path)
    cli.add_argument("worker", type=Path)
    cli.add_argument("agency", type=Path)
    cli.add_argument("agency_public", type=Path)
    cli.add_argument("--fold-qa", type=Path)
    args = cli.parse_args()
    # Google Play internal-test versions recorded in docs/pilot/NOSMO-Yorkshire-Pilot.md.
    verify_apk(
        args.worker, args.build_tools, "tech.nosmo.work", "nexus_brain_launcher.png",
        "tech.nosmo.work.MainActivity", play_version_code=10217,
    )
    verify_apk(
        args.agency, args.build_tools, "tech.nosmo.agency", "agency_launcher.xml",
        "tech.nosmo.agency.AgencyActivity", play_version_code=10049,
    )
    check_worker_bundle(args.worker)
    check_agency_bundle(args.agency, args.agency_public)
    if args.fold_qa:
        verify_apk(
            args.fold_qa, args.build_tools, "tech.nosmo.work.qa.scan", "nexus_brain_launcher.png",
            "tech.nosmo.work.MainActivity", label="NOSMO Worker QA Scan", play_version_code=10218,
        )
        check_worker_bundle(args.fold_qa)


if __name__ == "__main__":
    main()
