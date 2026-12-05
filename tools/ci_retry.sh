#!/usr/bin/env bash
# CI only: run a browser test, and if it fails, run it once more before failing the step.
# The Linux runner has no GPU (SwiftShader), so a frame can take 100+ ms and timing-sensitive
# checks fail now and then on a build that is fine. A pass on the second try keeps the run green
# but leaves a warning annotation on the run, so flaky tests still show up and can be fixed.
# A test that fails twice fails the step as before.
# Usage: tools/ci_retry.sh node tests/foo.test.cjs [args...]
"$@" && exit 0
echo "::group::First try failed; running again: $*"
echo "::endgroup::"
if "$@"; then
  echo "::warning title=Flaky test::$* failed once, passed on retry"
  exit 0
fi
exit 1
