# dcamp baseline

See the [native parity audit log](native-audits.md) for reviewed commits, candidate gaps, and the checkpoint for the next iOS and Android sweep.

## Native source references · December 16, 2026

The [browser sign-in review](ios-oauth-session-handoff.md) covered these revisions. The [December 10 audit](native-audits.md) remains the starting point for a full parity comparison.

| Client | Reviewed source | Revision verification |
| --- | --- | --- |
| iOS and iPadOS | [v1.42, build 43](https://github.com/johnbuckman/dcamp-ios/tree/a39db273a8666aff348e634687168d935a765d0b) | Sibling Git tag `v1.42` resolves to `a39db273a8666aff348e634687168d935a765d0b`. |
| Android | [v0.5.6](https://github.com/johnbuckman/dcamp-android/tree/9f46a8f4b833adc72d98ab6385d6a5d706350c0b) | Upstream Git tag `v0.5.6` resolves to `9f46a8f4b833adc72d98ab6385d6a5d706350c0b`. |

## Native reference runs

### iOS and iPadOS

[dcamp iOS v1.41](https://github.com/johnbuckman/dcamp-ios/releases/tag/v1.41), commit `e0091bad5b2a2be46f6aa26b1e8316009bde29b2`. Its source adds Search filters, Mac text size in My settings, and a revised reaction display since the earlier SwiftUI revision. Version 1.41 built on the iOS 26.4 simulator. All 150 unit tests and the seven selected Search and Reactions UI tests passed.

Previously tested SwiftUI revision: `ef647bd0e865a13a9be4d702ad338324ccc69edb` in the sibling `dcamp-ios` checkout. XcodeGen input: `project.yml` and its included configurations at that revision. Scheme: `Dcamp` for iOS and Mac Catalyst. Installed Xcode: 27.2 (27B52).

### Android

[dcamp Android v0.5.5](https://github.com/johnbuckman/dcamp-android/releases/tag/v0.5.5), commit `e83e9590bbc67010d966dd7be8de9364f947aa89`, version code 21. The APK linked by [Decent's download page](https://decentespresso.com/downloads) matched its GitHub SHA-256 digest. It installed and cold-launched on the API 36 emulator as `com.decentespresso.dcamp`, alongside the prototype. Signed-in comparisons are pending.

## SPA source snapshot

Reviewed December 20, 2026. The entry document references dcamp.js v436 and dcamp.css v259.

These are the deployed entry document and its directly referenced scripts and styles, captured without modification. The snapshot is for source comparison. Account-dependent behavior still needs to be verified against the live service with the applicable roles and feature flags.

| File | Source | SHA-256 |
| --- | --- | --- |
| `index.html` | https://decentespresso.com/dcamp/ | `f842a9a86e5292c420d965015902d1cbcbc33de1cae45a9fa02ab83de5bbdd33` |
| `trix.css` | https://fast.decentespresso.com/support/dcamp/vendor/trix.css?v=1 | `7a35d25d0204a594f9f89a6fef18f74321ee2dae3970da3ac11e22c4305536ac` |
| `all.min.css` | https://fast.decentespresso.com/css/all.min.css | `6bbba1d003e25eb103dbd53d310af4e6517da1cad3171e04f6d8b232845cb2c9` |
| `dcamp.css` | https://fast.decentespresso.com/support/dcamp/dcamp.css?v=259 | `eb98468785762ce2e43c24805b07872d5d97883b91d82a572bddedaeafed7f29` |
| `trix.js` | https://fast.decentespresso.com/support/dcamp/vendor/trix.js?v=1 | `5dcaa7c434ae9f3cf1a53651ea74bfad10cd6423c72cb86a8694969aaff67e51` |
| `emoji.js` | https://fast.decentespresso.com/js/emoji.js?v=3 | `f5248a629d3d44e964d54f22af688c68cec5cfaba8c7592be4a956d3c02e9d26` |
| `countries.js` | https://fast.decentespresso.com/js/data/countries.js?v=1 | `41db79ad2627d36dd47c47fb127e0f986088010c2d11ec6320d7ed06f3d99b00` |
| `passkeys.js` | https://decentespresso.com/js/passkeys.js?v=2 | `eec5d276b4a127d87257c41ac6bbd5103e4af15faea744c0a4ca23f6118029d4` |
| `dcamp.js` | https://fast.decentespresso.com/support/dcamp/dcamp.js?v=436 | `53aed046dfe93e0385c4758504bf12e9fa45beab19a615bfe156b0f09f6d3ebf` |
| `agent_tools.js` | https://decentespresso.com/support/dcamp/agent_tools.js?v=26 | `fa541b0c59a4c964c78926569a34569338f5d41531def6466899e94cae8f8b1d` |
