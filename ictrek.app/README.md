# OpenChamber for VOS

The VOS Docker target builds OpenChamber from this checkout and bundles the OpenCode v2 server pinned in the lockfile. The app uses a VOS session and an isolated workspace in VOS app storage for each account.

On native AMD64 and ARM64 test builders, sync this checkout and run `build_image.sh --target amd --sheet AMD_with_cuda --version <version>` and `build_image.sh --target arm --sheet ARM_without_cuda --version <version>` respectively. These scripts register the published image tags in the VOS release spreadsheet. Run `ictrek.app/scripts/update_version.sh --dry-run` to determine the next version. After both images are registered, run `ictrek.app/scripts/update_version.sh` locally to trigger the VOS package release workflow.

See the [English](src/README.en.md) or [Chinese](src/README.zh-CN.md) user and API guide.
