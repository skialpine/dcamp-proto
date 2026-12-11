# dcamp baseline

See the [native parity audit log](native-audits.md) for reviewed commits, candidate gaps, and the checkpoint for the next iOS and Android sweep.

## iOS and iPadOS

Current shipped reference: [dcamp iOS v1.41](https://github.com/johnbuckman/dcamp-ios/releases/tag/v1.41), commit `e0091bad5b2a2be46f6aa26b1e8316009bde29b2`. Its source adds Search filters, Mac text size in My settings, and a revised reaction display since the pinned test run. Use the shipped release for new comparisons. The current reference source built on the iOS 26.4 simulator. All 150 unit tests and the seven selected Search and Reactions UI tests passed.

Previously tested SwiftUI revision: `ef647bd0e865a13a9be4d702ad338324ccc69edb` in the sibling `dcamp-ios` checkout. XcodeGen input: `project.yml` and its included configurations at that revision. Scheme: `Dcamp` for iOS and Mac Catalyst. Installed Xcode: 27.2 (27B52).

## Android

Current shipped reference: [dcamp Android v0.5.5](https://github.com/johnbuckman/dcamp-android/releases/tag/v0.5.5), commit `e83e9590bbc67010d966dd7be8de9364f947aa89`, version code 21. The APK linked by [Decent's download page](https://decentespresso.com/downloads) matched its GitHub SHA-256 digest. It installed and cold-launched on the API 36 emulator as `com.decentespresso.dcamp`, alongside the prototype. Signed-in comparisons are pending.

## SPA source snapshot

These are the deployed entry document and its directly referenced scripts and styles, captured without modification. The snapshot is for source comparison. Account-dependent behavior still needs to be verified against the live service with the applicable roles and feature flags.

| File | Source | SHA-256 |
| --- | --- | --- |
| `index.html` | https://decentespresso.com/dcamp/ | `82f0f7e5e16068aa528cb72f5861d6744afd6c4cc1ae5a325e78d26430125136` |
| `trix.css` | https://fast.decentespresso.com/support/dcamp/vendor/trix.css?v=1 | `7a35d25d0204a594f9f89a6fef18f74321ee2dae3970da3ac11e22c4305536ac` |
| `all.min.css` | https://fast.decentespresso.com/css/all.min.css | `6bbba1d003e25eb103dbd53d310af4e6517da1cad3171e04f6d8b232845cb2c9` |
| `dcamp.css` | https://fast.decentespresso.com/support/dcamp/dcamp.css?v=257 | `a2ddee56485c2435f371cc85703ab2a8c4e4a1e6041b8e10bd3a5554b8dc4d0f` |
| `trix.js` | https://fast.decentespresso.com/support/dcamp/vendor/trix.js?v=1 | `5dcaa7c434ae9f3cf1a53651ea74bfad10cd6423c72cb86a8694969aaff67e51` |
| `emoji.js` | https://fast.decentespresso.com/js/emoji.js?v=3 | `f5248a629d3d44e964d54f22af688c68cec5cfaba8c7592be4a956d3c02e9d26` |
| `countries.js` | https://fast.decentespresso.com/js/data/countries.js?v=1 | `41db79ad2627d36dd47c47fb127e0f986088010c2d11ec6320d7ed06f3d99b00` |
| `dcamp.js` | https://fast.decentespresso.com/support/dcamp/dcamp.js?v=430 | `98a3685659ae415f33ea72e7cedcf50e0deee12f77cc5e022e5468c52a1adaad` |
| `agent_tools.js` | https://decentespresso.com/support/dcamp/agent_tools.js?v=26 | `fa541b0c59a4c964c78926569a34569338f5d41531def6466899e94cae8f8b1d` |
