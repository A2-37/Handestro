import re
import unittest
from pathlib import Path
from scripts.package_windows import VERSION, version_from_changelog


class ReleaseChecks(unittest.TestCase):
    def test_dynamic_version(self):
        self.assertEqual(version_from_changelog("# 16.2.10\n\n# 1.0.0"), "16.2.10")
        for malformed in ("", "# 01.2.3", "# 1.2.3rc", "# 1.2.3 extra", "# 1.2", "# 65536.0.0", "# 11.1.1٢"):
            with self.subTest(malformed=malformed), self.assertRaises(ValueError):
                version_from_changelog(malformed)

    def test_publish_guards_and_downloads(self):
        workflow = Path(".github/workflows/tests.yml").read_text(encoding="utf-8")
        self.assertNotIn(VERSION, workflow)
        for guard in ("github.actor == github.repository_owner", "refs/heads/main",
                      "needs: [verify, reader, windows]", "needs.verify.outputs.version",
                      'test "$(gh api "repos/$repo/commits/main" --jq .sha)" = "$GITHUB_SHA"',
                      '"Release Handestro $tag"', 'refs/tags/$tag', 'sha256sum "$zip"'):
            self.assertIn(guard, workflow)
        for path in ("README.md", "docs/TURKCE.md"):
            text = Path(path).read_text(encoding="utf-8")
            self.assertIn(f"/download/v{VERSION}/Handestro-v{VERSION}-Windows-x64.zip", text)
            self.assertIn(f"/download/v{VERSION}/SHA256SUMS.txt", text)

    def test_model_notices_follow_manifest(self):
        manifest = Path("scripts/asset-manifest.mjs").read_text(encoding="utf-8")
        models = re.findall(r"([a-z_]+):'([a-f0-9]{64})'", manifest)
        self.assertEqual({name for name, _ in models}, {"hand_landmarker", "pose_landmarker_lite"})
        notice = Path("NOTICE.md").read_text(encoding="utf-8")
        for model, digest in models:
            self.assertIn(f"/{model}/float16/1/{model}.task", notice)
            self.assertIn(digest, notice)
        self.assertIn("Lisanslar/MediaPipe-LICENSE.txt", notice)
