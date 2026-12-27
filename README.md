# 医療機器道場

研修医が病棟・救急でよく使う医療機器（輸液・シリンジポンプ、酸素、NPPV、胸腔ドレーン、人工呼吸器、蘇生モニター、動脈ライン）を、講義・シナリオ・フリー操作で練習するための教育用シミュレータです。

- 公開ページ：https://kiox999.github.io/iryou-kiki-dojo-/
- Google でログインすると、記録が別の端末にも引き継がれます（Firebase Authentication＋Firestore）
- 教育用です。実際の診療では、薬の添付文書・機種の取扱説明書・施設の手順を優先してください

公開・設定の手順は [DEPLOY.md](DEPLOY.md)、Firestore のルールは [firestore.rules](firestore.rules) にあります。

胸部X線の画像は BodyParts3D（© ライフサイエンス統合データベースセンター、[CC 表示-継承 2.1 日本](https://creativecommons.org/licenses/by-sa/2.1/jp/)）の人体モデルを改変して作っています。この画像と、そのもとにした体積データ（`vol/`・`data/xray.json`）は同じ CC 表示-継承 2.1 日本 で提供します。
