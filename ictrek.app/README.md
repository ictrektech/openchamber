# OpenChamber for VOS

The VOS Docker target builds OpenChamber from this checkout and bundles the OpenCode v2 server pinned in the lockfile. The app uses a VOS session and an isolated workspace in VOS app storage for each account.

On native AMD64 and ARM64 test builders, sync this checkout and run `build_image.sh --target amd --sheet AMD_with_cuda --version <version>` and `build_image.sh --target arm --sheet ARM_without_cuda --version <version>` respectively. These scripts register the published image tags in the VOS release spreadsheet. Run `ictrek.app/scripts/update_version.sh --dry-run` to determine the next version. After both images are registered, run `ictrek.app/scripts/update_version.sh` locally to trigger the VOS package release workflow.

The VOS App Store and App Drawer use the high-contrast OpenChamber desktop icon.

The App Drawer has one openchamber entry. In Workspace Settings, IM bot appears under OpenChamber, and the user guide, API operations, and diagnostics appear under VOS. Existing VOS page URLs and API routes remain supported.

Workspace and IM bot settings use the current account’s model catalog and model-specific thinking levels. The IM bot page opens with platform cards. Select a platform to open its connection and model settings. The page links the WeChat sender by QR code and gives platform-specific instructions for sender IDs. IM transport keeps receiving messages even if VOS model authorization expires. Before running a Scheduler model, the bot checks the account authorization and asks the user to reopen OpenChamber in VOS if it has been revoked.

See the [English](src/README.en.md) or [Chinese](src/README.zh-CN.md) user and API guide.

The bundled vos-platform skill uses the current VOS identity for same-device [Gitea and GARM](src/README.en.md#use-gitea-and-garm). Repository issue changes and runner pool switches use the in-app VOS API approval flow. Gitea and GARM are discovered through their standard Docker aliases.

The gateway checks the accepted socket belongs to the current account before sending requests. A new connection can wait briefly for the kernel to expose its owner. If the account backend stays unavailable, use **Retry** in the workspace.
