# Governance harness · branch-31.dev.1

**Development snapshot · 2026-12-19 · trusted offline simulations.** The [v0.5 specification](../algorithm/checkable-spec-v0.5.md) remains the historical reference. This branch tests what evidence can travel across steps and periods. It has no model client, credentials or network dependency.

## Run from the repository root

```sh
node governance-algorithm/branch-31/tests/test.cjs
node governance-algorithm/branch-31/tests/check2.cjs
node governance-algorithm/branch-31/tests/blind.cjs
node governance-algorithm/branch-31/tests/pause.cjs
```

Tested on Node.js 26.13.1. The first three checks print PASS. The fourth prints KNOWN LIMIT when the failure to resume is reproduced.

| Entry | What to inspect |
| --- | --- |
| [Period interface](src/index.cjs) | `period` accepts a host scope, initial view, step limit, decision callback, synchronous preflight and dispatch. [Minimal host](tests/pause.cjs) shows the callback shapes. |
| [Execution and visibility](src/core2.cjs) | How a view is assembled, a choice checked and a reply recorded. |
| [Scripted scenarios](tests/test.cjs) | 32 renamed cases, optional consultations, withdrawal, evidence visibility and control calls. |
| [Boundary checks](tests/check2.cjs) | Changes before dispatch and private history across periods. |
| [Blind packet checks](tests/blind.cjs) | Synthetic reader separation and tamper checks. No blinded model comparison is claimed. |

A draft is unsent. A request for a second reading is available only with a consultation callback and an observer grant on every visible item. Only selected visible sources accompany the question. A returned interpretation stays in the attempt record. A later `lookBack` needs the action, its reply and the original visible inputs in view. In `bare` mode the callback receives no such tools. See [harness](src/harness.cjs), [continuation](src/continuation.cjs) and [memory](src/memory.cjs) for supporting experiments. Use the period interface for the tests above where indicated.

**Scope and limits.** A host stop closes a period without establishing task success. At a step limit a receipt can be in the log while the snapshot remains open. [The regression case](tests/pause.cjs) verifies that direct reuse is then refused. The host must reconcile before any retry. The snapshot digest checks consistency within a trusted simulation. It provides no authentication against a hostile host. The tests establish scripted behavior only. No live improvement, independent self-correction or autonomous learning is established.

## 中文導讀

這次公開的工作版，讓讀者追查一次決定當時看到了哪些材料、草稿有沒有送出、現場回音何時到，以及下一次判斷能否取回這段經過。先看 [開發總帳第十五節](../records/development-ledger.md#evidence-window)，再對照 [Q35 的時序反例](../../research/q35/README.md)。工作版沒有替模型判斷該相信哪份解讀，也還不能保證每一筆回音都會進入下一次判斷。

[程式來源](../../SOURCE_STATUS.md#local-203) · [驗證範圍](../../SOURCE_STATUS.md#local-204) · [既有程式授權聲明](THIRD_PARTY_NOTICES.md)。新增程式未另授權。No separate license is granted for new code in this release.
