---
name: Metro image dimension safety
description: Why Metro uses a bounded local image dimension parser instead of the npm image-size package.
---

Keep Metro on the bounded local image dimension parser until the upstream `image-size` package publishes a release that fixes its zero-length ICNS/JXL/HEIF parser loops.

**Why:** As of August 24, 2026, every published `image-size` version is covered by high-severity infinite-loop denial-of-service advisories, and even current Metro releases still depend on it. A version-only upgrade cannot remediate the issue.

**How to apply:** When upgrading Expo or Metro, check whether Metro still depends on `image-size` and whether npm now lists a genuinely patched release. Replace the local parser only after testing Metro's buffer and file-path asset dimension calls with the mobile assets.