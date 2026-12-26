# 三條不同的路，能留下同一份觀察嗎？

**Helix counterexamples · geometry only · v0.1 · 2026-12-24 · Baki Cheng**

*In brief.* Seen from straight above, a point that has climbed one full turn of a spiral staircase is back where it started. Three different journeys, one of them a full turn longer, can leave the same visible record when part of the record is missing. These are geometric examples. They do not model learning, memory or any mental state. Run `node research/helix/projection-gap.cjs` and `node research/helix/spin-in-place.cjs`.

## 轉一圈回到哪裡

想像沿著旋轉樓梯走。從樓頂往下看，影子轉一圈回到原位。側面的人卻看到走樓梯的人到了上面一層。

以 $u$ 記沿樓梯走過的圈數，允許小數。用一圈升一層的理想樓梯說明。

$$
H(u)=(\cos 2\pi u,\ \sin 2\pi u,\ u),\qquad p(x,y,z)=(x,y).
$$

從正上方看，$p(H(u+1))=p(H(u))$。回到三維，$H(u+1)=H(u)+(0,0,1)$。

拓撲學的覆蓋空間與路徑提升是一個精確對照。已知這座完整延伸的螺旋樓梯、確切起點，以及連續走過的整段圓上軌跡，就能唯一接回樓梯上的路。只給前後兩張照片，或不確定腳下究竟是平地還是樓梯，就少了前提。詳見[科羅拉多州立大學講義圖 5.23](https://www.math.colostate.edu/~renzo/teaching/Topology10/Notes.pdf#page=114)與[北密西根大學路徑提升引理](https://euclid.nmu.edu/~joshthom/ma516/lectures/lecture14.html)。數學上的「提升」也容許下行或折返，沒有進步的評價。

## 反例一｜中間缺一段紀錄

[程式](projection-gap.cjs)　[結果](expected-projection-gap.json)

在 0 到 1 的時間取 201 個等距時刻。假設觀察者只能從正上方看，且四分之一到四分之三之間沒有資料。保留兩端，共 102 個可見時刻。這個缺口由研究者安排。

|走法|中間發生什麼|最後到第幾層|可見時刻與第一組的最大平面距離|
|---|---|---:|---:|
|沿樓梯等速走|持續前進|1|0|
|停下再追上|停四分之一段時間，隨後加倍走到重合|1|0|
|多走一圈|在缺段中多繞一整圈|2|約 $1.2\times10^{-15}$（浮點誤差）|

若能在結尾側看高度，就能分開第三組。要區分前兩組，結尾高度仍沒用，得取得途中讀數。

## 反例二｜原地加速，再恢復原速

[程式](spin-in-place.cjs)　[結果](expected-spin-in-place.json)

一根兩圈的螺旋繞固定的軸旋轉。一組維持原速，另一組在第 2 到第 6 刻以三倍速旋轉，再恢復原速。從第 6 刻起，兩組的每一點又重合，差距只剩浮點誤差，加速的那組實際多轉了一圈。途中若只在第 4 刻有一次交會機會，兩組能不能碰上就不同。

從正前方看，線與視線的交會處往下移了。畫在螺旋上的同一個點，高度卻始終沒變。看到交會處下降，不能推成那個點下降。

## 這裡沒有證明什麼

兩支程式只說明「只看投影，或缺了一段紀錄，會分不出哪些歷程」。時間、角速度、缺口與觀察位置都由研究者設定。樓梯的高度與去向早已由畫圖的人安排好，所以這裡不能說明新的一層如何形成，也不能把加速、升高或停頓當成認知提升的判準。沒有測人或 AI。

它接到 [Q04、Q39 與 Q45](../math-questions.md)：相同表象可由哪些不同的運動生成？

## 來源與授權

由私人研究紀錄節錄，只保留幾何部分，來源見 [LOCAL-223](../../SOURCE_STATUS.md#local-223)。程式除檔名外未更動。程式碼（`*.cjs`）以 [MIT 授權](LICENSE)公開，文件與結果資料依儲存庫的 CC BY 4.0。
