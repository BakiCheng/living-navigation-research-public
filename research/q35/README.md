# Could the evidence have arrived in time?

**Q35 · temporal reachability · research prototype v0.1 · Baki Cheng**

An agent files a decision at tick 2. A receipt appears at tick 3 saying that a message arrived by tick 2. An evaluator reading the whole log can see it. Could the agent have cited that receipt when it acted? **No.** The message may have arrived, but this evidence was still unavailable.

This prototype isolates the timing question behind [our governance experiments](../../governance-algorithm/records/development-ledger.md#evidence-window). It gives a reference answer for small event histories. It does not score an AI model. [Research history in Chinese](../../governance-algorithm/records/development-ledger.md#transition-math) explains how the question arose and how to test it in an agent workflow.

## Try a pair first

A has a message at tick 0. Each contact gives a chance to forward it. Participants can wait and retain the message. A new recipient must wait until a later tick to forward it. Can D receive it by tick 6?

| History | A → B | B → C | C → D | Could D receive it? |
| --- | --- | --- | --- | --- |
| I | 3 | 1, **4**, 6 | 5 | Yes, via 3 → 4 → 5 |
| II | 3 | 1, **2**, 6 | 5 | No. At 2 B has nothing. At 6 C has missed its turn. |

Every directed pair has the same number of contacts and the same first and last contact times in both histories. **Any evaluator given only that summary must give the same verdict twice or abstain.** The middle contact changes the answer. One counterexample rules out that summary as a general solution.

## Reproduce in five minutes

With Node.js (tested on 26.13.1), download this repository and run from its top directory. No packages, keys, model calls or network access are needed after download.

```sh
node research/q35/run.cjs
```

Expect 18 matched cases, zero forward/backward disagreements, 8,704 static false positives, then YES and NO for the pair. [The runner](run.cjs) compares both outputs with the full reference files. To inspect a single receipt decision, run this from the same directory.

```sh
node -e "const q=require('./research/q35/temporal.cjs'); for(const t of [2,3]) console.log(t,q.evaluate('A','C',[[1,'A','B'],[2,'B','C']],t,true,[[3,2,'r']]).receipt)"
```

The answers are `unknown` and `confirmed`. Only the observation time has changed. Try removing the receipt. Both become `unknown` even though C is reachable.

## What is being checked?

Let $E_t$ be the directed contacts at tick $t$. Start with $R_0=\{A\}$. Each tick uses a snapshot of the previous reachable set.

$$
R_t = R_{t-1} \cup \{v \mid (u,v)\in E_t,\ u\in R_{t-1}\}.
$$

By induction, waiting preserves every earlier route. Any newly reached destination needs a last edge from a previously reachable sender. Conversely, appending that edge gives a valid route. An independent implementation searches backward from the destination under the same assumptions.

- [Cases](cases.json) specify ordered fields and hand-written expectations. [Temporal evaluator](temporal.cjs) and [full output](expected-temporal.json) separate static connectivity, route possibility, earliest arrival and evidence of receipt. A trusted receipt is `[visibleAt, receivedBy, id]` for this target and item. Repetition of an ID gives no new evidence.
- A missing route excludes delivery only with a known source and a complete contact record (`closed`). Otherwise receipt may be unknown. Contradictory trusted records trigger `conflict`. Authorization and actual use require separate evidence.
- [Compression test](compression.cjs) and [full output](expected-compression.json) check two summaries, then construct the four-person pair. First and last contacts suffice for reachability in the enumerated three-person setting. The pair shows why that result cannot simply be extended.

## How much information is lost?

Three actors give six possible directed contacts per tick. Enumerating every subset for three ticks gives $64^3=262{,}144$ histories for a fixed source and distinct target. All histories count equally.

| Check | Count | Interpretation |
| --- | ---: | --- |
| Forward vs backward | 0 disagreements | Agreement within these rules |
| Reachable / unreachable | 245,760 / 16,384 | Reference partition |
| Ignore contact order | 8,704 false positives, 0 false negatives | 53.125% of **unreachable** histories, 3.32% of all histories |
| Keep only counts by directed pair | 7,168 minimum errors | Best possible forced binary decision using only those counts |

The last row groups histories with identical counts and sums the smaller class size per group. These are exact finite counts. They do not estimate deployment frequencies.

## A possible benchmark extension

Give the model only the prefix visible at decision time. Hold text, participants and eventual outcome fixed. Change when the receipt becomes visible, then separately change who has authority. Ask for the supported claim and the evidence ID, allow uncertainty, and record the action separately. A useful adversarial control would change a later event without changing anything visible at decision time. None of these model trials have been run here.

The longer research question is whether one experience changes later judgment. Seven candidate observations are understanding, application, spontaneous use, stability under disturbance, transfer, regeneration after a method fails, and continuity into later learning. Each needs its own evidence. Q35 checks one prerequisite for attributing a change to earlier evidence. It supplies no aggregate capability score.

## Where this went next

[Q45](../q45/README.md) reuses the reachability rules here to ask whether a program can build new tests from feedback. [Q51](../q51/README.md) then asks when an old test should be tried first, set aside or reopened. Symbols are listed in the [glossary](../math-terms.md) (Traditional Chinese).

## 中文導讀

[第 28 輪的另一種反例](../../governance-algorithm/records/development-ledger.md#withdrawal-pairs)問的是撤回一份依據時，還知道它原來支持哪件事嗎？這裡的 Q35 則問傳遞的時機還在不在。兩者對記憶摘要的要求不同。本目錄只重現後者。

同一份完整紀錄，交給事後讀者和當時的行動者，兩人能引用的證據可能不同。先看上表，只把中間一次聯絡從第 4 刻移到第 2 刻，收件機會就消失了。再跑收據範例，訊息仍有機會送達，直到第 3 刻才有收據可供確認。這讓我們逐步分清「可能送到」「有證據確認收到」「有權採取行動」與「實際用上」。

原始研究的角色與案例名已英譯，兩份參考輸出同步改名。來源範圍見 [LOCAL-207](../../SOURCE_STATUS.md#local-207) 與 [LOCAL-208](../../SOURCE_STATUS.md#local-208)。[工作版](../../governance-algorithm/branch-31/README.md) 與本測試可各自執行。兩者尚未整合成模型評測。文件依儲存庫授權，新程式未另授權。
