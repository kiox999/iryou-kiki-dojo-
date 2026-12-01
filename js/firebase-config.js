/* 一般公開版の Firebase 設定（Google ログイン＋Firestore）。
   Claude のアーティファクトの中では使われない（window.claude があるときは js/fb.js が何もしない）。
   apiKey はブラウザに公開して問題ない種類の値。データは firestore.rules で守る。 */
window.DOJO_FIREBASE={
  apiKey:"AIzaSyBUET6ulMQorTwfAIC-QKmDMsCZ9-gfsDg",
  authDomain:"iryou-kiki-dojo.firebaseapp.com",
  projectId:"iryou-kiki-dojo",
  storageBucket:"iryou-kiki-dojo.firebasestorage.app",
  messagingSenderId:"653617974715",
  appId:"1:653617974715:web:20ee0a9083c38d9490089e"
};
