# Repository instructions

When work on the prototype or a parity review reveals an opportunity to improve the shared dcamp SPA, record it in [SPA-improvements.md](SPA-improvements.md). Update an existing entry when it covers the same issue. Include the observed behavior, a proposed code change naming the relevant file, function, or selector where possible, and how to verify it.

Whenever the hosted SPA changes, review every backlog entry against the new snapshot as part of refreshing the baseline. Compare the published HTML, scripts, and styles by content hash, even if their version strings are unchanged. Update affected entries and code proposals, add any new gaps, and record which fixes are confirmed upstream and which still need runtime verification. Record the reviewed snapshot in the backlog and commit the backlog review with the baseline refresh.

Keep the prototype on the current deployed SPA. Defer implementing tracked SPA improvements until the user explicitly asks to take one on.

## Prototype parity testing

Use the hosted SPA as the web benchmark and the current shipped iOS and Android apps as native benchmarks. Pin each reference version in [the baseline record](baseline/README.md). Record reference behavior and prototype verification separately in the parity matrix.

Prioritize fixes that close known user-visible gaps with the reference apps. Use the parity matrix to pick the next batch based on member impact. Count parity progress when a behavior gap is closed. Add a test when it can expose or prevent a concrete regression in an important workflow.

Verify common code once in a representative environment and reuse that evidence across apps. Repeat a check on another platform only when a native integration, materially different runtime or layout, or observed discrepancy gives a strong reason to expect different behavior. Use the smallest check that exercises that difference.

After the batch passes local checks, build and install one physical iPhone update and update `/Applications/dcamp Prototype.app` from the same source revision. Verify the Mac bundle signature and startup. Give the user one short checklist for remaining hardware-dependent checks, such as touch gestures Device Hub could not reproduce, real network changes, or notification delivery. Continue independent work while those checks are pending. Use intercepted fixtures for posts, messages, and uploads until the user has a real reason to perform the corresponding production action.

Use Simulator UUIDs with `xcrun simctl` for simulator installs and launches. A physical iPhone can share its name with a simulator, so avoid passing simulator names to Tauri's device launcher. For a physical update, build a signed standalone IPA with `tauri ios build`, then install it in place with `xcrun devicectl` targeting the intended physical device by UDID.

Commit each completed batch after its local checks pass. Record any platform or hardware verification still pending in the parity matrix.

## Pre-commit parity check and code audit

For requested simplification work, use the project’s [code-simplifier skill](.agents/skills/code-simplifier/SKILL.md) to make and verify behavior-preserving edits. Then use the audit step below to review the resulting changes.

Before auditing a proposed commit, verify that the work moves the current goal forward. For parity work, identify the user-visible gap and demonstrate the improved behavior with the smallest relevant check. Treat tests and documentation as supporting evidence for the behavior change. If the work does not improve user-visible parity, reassess the approach or select a higher-impact gap before starting the audit. Apply the user's stated goal to commits they explicitly request for other work.

Before each commit that includes code changes, run the project’s [audit-code skill](.agents/skills/audit-code/SKILL.md) on the exact set of changes intended for that commit, including new files. If code changes after the audit, rerun the audit on the updated set before committing.
