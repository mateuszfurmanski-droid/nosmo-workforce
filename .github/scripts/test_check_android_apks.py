from pathlib import Path
from runpy import run_path
from unittest import TestCase


verify_version_code = run_path(Path(__file__).with_name("check-android-apks.py"))["verify_version_code"]


class AndroidVersionGateTests(TestCase):
    def test_both_packages_require_a_newer_version_code(self):
        for package, play_code in (("tech.nosmo.work", 10217), ("tech.nosmo.agency", 10049)):
            for candidate_code in (play_code - 1, play_code, play_code + 1):
                with self.subTest(package=package, candidate_code=candidate_code):
                    header = f"package: name='{package}' versionCode='{candidate_code}' versionName='pilot'"
                    if candidate_code > play_code:
                        verify_version_code(header, package, play_code)
                    else:
                        with self.assertRaisesRegex(SystemExit, f"{candidate_code} must exceed .* {play_code}"):
                            verify_version_code(header, package, play_code)

    def test_missing_or_malformed_version_code_fails(self):
        for attributes in ("versionName='1.0218'", "versionCode='1.0218'", "versionCode='-10218'"):
            with self.subTest(attributes=attributes):
                with self.assertRaisesRegex(SystemExit, "could not read the APK versionCode"):
                    verify_version_code(f"package: name='tech.nosmo.work' {attributes}", "tech.nosmo.work", 10217)
