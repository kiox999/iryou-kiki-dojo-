# 医療機器道場を自分のサーバーで一般公開する手順（Google ログイン）

Claude のアーティファクトとしては今まで通り動きます。ここに書くのは、Firebase を使って
**Google アカウントでログインできる一般公開版**を出す手順です。アプリのコードは同じで、
`js/firebase-config.js` に設定を入れたときだけ Google ログインと共有データ（Firestore）に切り替わります。

## できること
- だれでも開ける（ログインしなくても講義・シナリオ・段位は使える）
- Google でログインすると：記録（点数・段位・講義の既読・復習リスト・人工呼吸器の点数・自作の症例）がアカウントに保存され、**別の端末でログインしても続きから使える**。指導者モードの部屋にも入れる
  - 端末とクラウドの両方に記録があるときは、点数は高い方、段位は合格を優先、それ以外は新しい方を残します
  - 別の人のアカウントでログインし直すと、その端末に残っていた前の人の記録は消えて、新しい人の記録に入れ替わります
- 指導者（下の「指導者を決める」で登録した人）だけ：研修医の成績の一覧、研修医の端末へのトラブル送信、蘇生モニターの共有シナリオの保存

## 1. Firebase のプロジェクトを作る（無料の Spark プランで足ります）
1. https://console.firebase.google.com で「プロジェクトを追加」（例：`iryou-kiki-dojo`）。Google アナリティクスは不要
2. 「構築」→ **Authentication** →「始める」→ ログイン方法で **Google** を有効にする
3. 「構築」→ **Firestore Database** →「データベースを作成」→ 本番モード、ロケーションは `asia-northeast1`（東京）
4. 「プロジェクトの設定」→「マイアプリ」→ ウェブ（`</>`）を追加 → 表示される `firebaseConfig` をコピー

## 2. 設定を入れる
`js/firebase-config.js` の `window.DOJO_FIREBASE=null;` を、コピーした設定に置き換えます。

```js
window.DOJO_FIREBASE={
  apiKey:"AIza....",
  authDomain:"iryou-kiki-dojo.firebaseapp.com",
  projectId:"iryou-kiki-dojo",
  appId:"1:....:web:...."
};
```
（apiKey は公開しても問題ない種類の値です。データを守るのは次の Firestore ルールです）

## 3. ルールを入れてホスティングする（Firebase Hosting の場合）
パソコンに Node.js を入れて、このフォルダで：
```
npm install -g firebase-tools
firebase login
firebase use --add            # 作ったプロジェクトを選ぶ
firebase deploy               # firestore.rules と サイトを両方公開
```
`https://<プロジェクトID>.web.app` で公開されます。

### GitHub Pages で公開する場合
- このフォルダをリポジトリに置き、Settings → Pages で公開
- ルールだけは `firebase deploy --only firestore:rules` で入れる
- Firebase の Authentication →「設定」→「承認済みドメイン」に `<ユーザー名>.github.io` を追加

## 4. 指導者を決める
1. 指導者になる人が一度 Google でログインする
2. Firebase コンソール → Authentication → ユーザー で、その人の **UID** をコピー
3. Firestore で コレクション `roles`、ドキュメント ID ＝ その UID、フィールド `role`（文字列）＝ `admin` を作る

## 気をつけること
- 一般公開すると、だれでも Google アカウントでログインして成績を保存できます（自分の分だけ）。他人の成績は指導者しか見られません
- 指導者モードの部屋コードは4けたです。院外の人が同じコードに入ることはありえるので、研修で使うときはその場でコードを変えてください（トラブルを送れるのは指導者だけです）
- 部屋の在席情報（`rooms`）は閉じ忘れで少しずつたまります。気になったらコンソールで `rooms` を消して構いません
- 医療機器の操作は一般的な機種を簡略化した教育用です。公開ページにもその旨が出ます
