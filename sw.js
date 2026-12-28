/* dojo：オフラインでも遊べるように。PRE は最初にまとめて保存し、ほかは開いたときに保存する */
var N = 'dojo', V = N + '-6849196d0c' + '-2';
var PRE = ["./", "apps/defib.html", "apps/vent.html", "artwork/bvm-bag.webp", "artwork/bvm-mask.webp", "artwork/devices.webp", "artwork/face-f-low.webp", "artwork/face-f.webp", "artwork/face-m-low.webp", "artwork/face-m.webp", "artwork/forearm.webp", "artwork/monitor-180.png", "artwork/monitor-192.png", "artwork/monitor-512.png", "artwork/monitor-64.png", "artwork/monitor-mask.png", "artwork/niv-hand.webp", "artwork/niv-mask.webp", "artwork/nppv.svg", "artwork/rounds.webp", "artwork/share.jpg", "artwork/thorax.webp", "data/xray.json", "firebase.json", "icons/apple-touch-icon.png", "icons/favicon-64.png", "icons/favicon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.svg", "icons/og.png", "index.html", "js/aline.js", "js/applayer.js", "js/case.js", "js/core.js", "js/dan.js", "js/drain.js", "js/embed.js", "js/fb.js", "js/fbsync.js", "js/firebase-config.js", "js/inst.js", "js/learn.js", "js/more.js", "js/nppv.js", "js/nppv2.js", "js/oxygen.js", "js/pump.js", "js/selftest.js", "js/sound.js", "js/vendor/qrcode.js", "js/xray.js", "manifest.webmanifest", "/common/koubou.js"];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    return Promise.all(PRE.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf(N + '-') === 0 && k !== V && k !== N + '-rt' && k !== N + '-font'; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function put(cache, req, r) { if (r && (r.ok || r.type === 'opaque')) { var cp = r.clone(); caches.open(cache).then(function (c) { c.put(req, cp); }); } return r; }
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  /* フォントと Firebase の読み込みファイルは一度取ったら使い回す */
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com' || (u.hostname === 'www.gstatic.com' && u.pathname.indexOf('/firebasejs/') === 0)) {
    e.respondWith(caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) { return put(N + '-font', req, r); }).catch(function () { return hit; });
      return hit || net;
    }));
    return;
  }
  if (u.origin !== location.origin) return;
  if (/\.(m4a|mp3|ogg|wav|mp4)$/i.test(u.pathname)) return;
  
  /* 工房共通の部品（カシスなど）は、つながっていれば必ず最新を使う */
  if (u.pathname.indexOf('/common/') === 0 && /\.(js|css)$/.test(u.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(function (r) { return put(N + '-rt', req, r); }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
    return;
  }
  /* 画面：通信できれば最新、だめなら保存分 */
  if (req.mode === 'navigate') {
    var key = u.pathname;
    e.respondWith(fetch(req).then(function (r) { return put(V, key, r); }).catch(function () {
      return caches.match(key, { ignoreSearch: true }).then(function (h) { return h || caches.match("/iryou-kiki-dojo-/index.html"); });
    }));
    return;
  }
  /* そのほか：保存分をすぐ返し、裏で新しくする */
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) { return put(N + '-rt', req, r); }).catch(function () {
      return hit || caches.match(req, { ignoreSearch: true });
    });
    return hit || net;
  }));
});
