from argparse import ArgumentParser
from pathlib import Path
import subprocess
from zipfile import ZipFile


def verify_apk(apk, tools, package, icon, activity):
    metadata = subprocess.check_output([tools / "aapt2", "dump", "badging", apk], text=True)
    assert f"package: name='{package}'" in metadata, metadata.splitlines()[0]
    assert "targetSdkVersion:'36'" in metadata, f"{package}: incorrect target SDK"
    assert icon in metadata, f"{package}: incorrect launcher icon"
    assert f"launchable-activity: name='{activity}'" in metadata
    assert "ACCESS_BACKGROUND_LOCATION" not in metadata
    assert "READ_CONTACTS" not in metadata and "READ_MEDIA_" not in metadata
    subprocess.run([tools / "apksigner", "verify", "--verbose", apk], check=True)
    print(metadata.splitlines()[0])


def check_bundles(worker, agency, agency_public):
    with ZipFile(worker) as apk:
        page = apk.read("assets/web/index.html")
        assert b'nosmo-android-bundle' in page and b'worker-bottom-nav' in page
        assert any(name.startswith("assets/web/assets/") and name.endswith(".js") for name in apk.namelist())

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
    args = cli.parse_args()
    verify_apk(args.worker, args.build_tools, "tech.nosmo.work", "nexus_brain_launcher.png", "tech.nosmo.work.MainActivity")
    verify_apk(args.agency, args.build_tools, "tech.nosmo.agency", "agency_launcher.xml", "tech.nosmo.agency.AgencyActivity")
    check_bundles(args.worker, args.agency, args.agency_public)


if __name__ == "__main__":
    main()
