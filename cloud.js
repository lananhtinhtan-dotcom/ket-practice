/* Nối trang với Firebase: đăng nhập Google + lưu tiến độ lớp trên Firestore.
   Trang gốc gọi claude.use('user' | 'db'); file này giả lập hai thứ đó bằng Firebase.
   Giọng Claude, AI và micro Claude không có ở đây nên trang tự dùng bản của trình duyệt. */
(function(){
  'use strict';
  const CFG = window.APP_FIREBASE;
  if (window.claude || !CFG || !CFG.apiKey) return;
  const V = '10.14.1', BASE = 'https://www.gstatic.com/firebasejs/' + V + '/';
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  let state = { user: null, member: false, admin: false, err: '' };
  /* Tài khoản do cô tạo: tên đăng nhập + mật khẩu, không cần Gmail. Tên đăng nhập được đổi thành một địa chỉ nội bộ (không có hộp thư thật). */
  const HSD = '@hs.ket-practice.firebaseapp.com';
  const toEm = s => { s = String(s || '').trim().toLowerCase(); return s.includes('@') ? s : s + HSD; };
  const isHS = em => String(em || '').toLowerCase().endsWith(HSD);
  const uName = em => isHS(em) ? String(em).slice(0, -HSD.length) : em;
  let pwOpen = false, pwMsg = '';

  const ready = load('firebase-app-compat.js')
    .then(() => Promise.all([load('firebase-auth-compat.js'), load('firebase-firestore-compat.js')]))
    .then(() => {
      firebase.initializeApp(CFG);
      const auth = firebase.auth(), fs = firebase.firestore();
      return auth.getRedirectResult().catch(() => {}).then(() => new Promise(res => {
        const off = auth.onAuthStateChanged(async u => {
          off();
          state.user = u;
          if (u) {
            const em = String(u.email || '').toLowerCase();
            try { state.admin = (await fs.doc('admins/' + u.uid).get()).exists; } catch (e) { state.admin = false; }
            try { state.member = state.admin || (await fs.doc('members/' + em).get()).exists; }
            catch (e) { state.member = false; }
            if (state.member) fs.doc('users/' + u.uid).set({ name: u.displayName || em.split('@')[0], last: Date.now() }, { merge: true }).catch(() => {});
            else state.err = 'Tài khoản ' + uName(u.email || '') + ' chưa được cô thêm vào lớp. Tiến độ vẫn lưu trên máy này.';
          }
          res({ auth, fs });
        });
      }));
    })
    .catch(e => { state.err = 'Chưa tải được Firebase. Kiểm tra mạng rồi tải lại trang.'; return null; });

  const USER = fs => ({
    canEdit: async () => state.admin,
    id: async () => state.user.uid,
    profiles: async ids => {
      const out = {};
      await Promise.all(ids.map(id => fs.doc('users/' + id).get().then(d => { if (d.exists) out[id] = { name: d.data().name }; }).catch(() => {})));
      return out;
    }
  });

  /* AI chấm bài: gửi đề + bài làm tới người trung gian Cloudflare, kèm token đăng nhập */
  const AI = auth => ({
    json: async prompt => {
      const u = auth.currentUser; if (!u) throw Object.assign(new Error('auth'), { code: 'not_granted' });
      const tok = await u.getIdToken();
      let r;
      try { r = await fetch(String(window.APP_AI_URL).replace(/\/+$/, '') + '/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ prompt: String(prompt) }) }); }
      catch (e) { throw Object.assign(new Error('net'), { code: 'network' }); }
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.json) throw Object.assign(new Error(d.error || 'ai'), { code: d.error === 'rate_limited' ? 'rate_limited' : d.error === 'not_granted' ? 'not_granted' : 'ai' });
      return d.json;
    }
  });

  window.claude = {
    use: async name => {
      const fb = await ready;
      if (!fb || !state.user || !state.member) return null;
      if (name === 'user') return USER(fb.fs);
      if (name === 'db') return fb.fs;
      if (name === 'sample' && window.APP_AI_URL) return AI(fb.auth);
      throw new Error('not available');
    }
  };

  /* Giọng đọc AI (Cloudflare Workers AI): trả về Blob mp3, hoặc {err} nếu chưa dùng được */
  window.KET_TTS = async (text, speaker) => {
    const fb = await ready;
    if (!fb || !state.user || !state.member || !window.APP_AI_URL || !fb.auth.currentUser) return { err: 'auth' };
    const tok = await fb.auth.currentUser.getIdToken();
    let r;
    try { r = await fetch(String(window.APP_AI_URL).replace(/\/+$/, '') + '/tts', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ text: String(text), speaker: String(speaker || '') }) }); }
    catch (e) { return { err: 'network' }; }
    if (r.ok && /audio/.test(r.headers.get('Content-Type') || '')) return r.blob();
    const d = await r.json().catch(() => ({}));
    return { err: d.error || 'tts' };
  };

  /* Nút đăng nhập / đăng xuất */
  function signIn() {
    ready.then(fb => {
      if (!fb) return;
      const p = new firebase.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      fb.auth.signInWithPopup(p).then(() => location.reload()).catch(e => {
        if (e && /popup/.test(e.code || '')) fb.auth.signInWithRedirect(p);
      });
    });
  }
  const pwErr = c => /operation-not-allowed/.test(c) ? 'Cô chưa bật đăng nhập bằng mật khẩu trong Firebase.'
    : /too-many/.test(c) ? 'Thử sai nhiều lần quá. Đợi vài phút rồi thử lại.'
    : /network/.test(c) ? 'Mất mạng. Kiểm tra mạng rồi thử lại.' : 'Sai tên đăng nhập hoặc mật khẩu.';
  function signInPw() {
    const u = document.getElementById('fbu'), p = document.getElementById('fbp');
    const name = String(u && u.value || '').trim(), pw = String(p && p.value || '');
    if (!name || !pw) { pwMsg = 'Nhập tên đăng nhập và mật khẩu cô đưa.'; paint(); return; }
    ready.then(fb => {
      if (!fb) return;
      fb.auth.signInWithEmailAndPassword(toEm(name), pw).then(() => location.reload())
        .catch(e => { pwMsg = pwErr(String(e && e.code || '')); paint(); const q = document.getElementById('fbp'); if (q) q.focus(); });
    });
  }
  function changePw() {
    ready.then(async fb => {
      const u = fb && fb.auth.currentUser; if (!u) return;
      const a = prompt('Mật khẩu mới (ít nhất 6 ký tự):'); if (a === null) return;
      if (a.length < 6) { alert('Mật khẩu cần ít nhất 6 ký tự.'); return; }
      if (prompt('Nhập lại mật khẩu mới:') !== a) { alert('Hai lần nhập không giống nhau.'); return; }
      u.updatePassword(a).then(() => alert('Đã đổi mật khẩu. Lần sau đăng nhập bằng mật khẩu mới.'))
        .catch(e => alert(/recent-login/.test(String(e && e.code)) ? 'Để đổi mật khẩu, em đăng xuất, đăng nhập lại rồi đổi ngay.' : 'Chưa đổi được. Thử lại sau.'));
    });
  }
  function signOut() {
    ready.then(async fb => {
      if (!fb) return;
      /* trang lưu nốt bài lên lớp và xoá bài trên máy trước khi đăng xuất */
      try { if (typeof window.KET_LEAVE === 'function' && !(await window.KET_LEAVE())) return; } catch (e) {}
      fb.auth.signOut().then(() => location.reload());
    });
  }
  function paint() {
    let b = document.getElementById('fbbar');
    if (!b) {
      b = document.createElement('div'); b.id = 'fbbar'; document.body.appendChild(b);
      b.addEventListener('click', e => { const a = e.target.closest('[data-fb]'); if (!a) return; const k = a.dataset.fb;
        if (k === 'in') signIn(); else if (k === 'pwo') { pwOpen = !pwOpen; pwMsg = ''; paint(); const q = document.getElementById('fbu'); if (q) q.focus(); }
        else if (k === 'pw') signInPw(); else if (k === 'cpw') changePw(); else signOut(); });
      b.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('#fbpw')) { e.preventDefault(); signInPw(); } });
    }
    const u = state.user;
    b.innerHTML = u
      ? '<span>' + esc(u.displayName || uName(u.email || '')) + '</span>' + (isHS(u.email) ? '<button data-fb="cpw" class="fbg">Đổi mật khẩu</button>' : '') + '<button data-fb="out">Đăng xuất</button>' + (state.err ? '<em>' + esc(state.err) + '</em>' : '')
      : '<button data-fb="in">🔑 Đăng nhập bằng Google</button><button data-fb="pwo" class="fbg">👤 Tên đăng nhập</button>' +
        (pwOpen ? '<div id="fbpw"><input id="fbu" placeholder="Tên đăng nhập" autocomplete="username" autocapitalize="none" spellcheck="false"><input id="fbp" type="password" placeholder="Mật khẩu" autocomplete="current-password"><button data-fb="pw">Đăng nhập</button></div>' : '') +
        (pwMsg ? '<em>' + esc(pwMsg) + '</em>' : state.err ? '<em>' + esc(state.err) + '</em>' : '');
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = document.createElement('style');
  st.textContent = '#fbbar{position:fixed;right:12px;bottom:12px;z-index:50;display:flex;flex-wrap:wrap;gap:8px;align-items:center;max-width:min(92vw,420px);background:var(--card,#fff);color:inherit;border-radius:14px;padding:8px 10px;box-shadow:0 4px 18px #0002;font-size:13px}#fbbar button{border:0;border-radius:999px;padding:7px 14px;background:#6a4fb0;color:#fff;font:inherit;font-weight:700;cursor:pointer}#fbbar em{flex-basis:100%;font-style:normal;color:#b5473a}.fbadd{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.fbadd input{flex:1;min-width:220px;padding:9px 12px;border-radius:10px;border:1.5px solid #ccc;font:inherit}.fbadd button,.fbml button{border:0;border-radius:999px;padding:7px 14px;background:#6a4fb0;color:#fff;font:inherit;font-weight:700;cursor:pointer}.fbml{padding-left:18px}.fbml li{margin:6px 0}.fbml button{background:#eee;color:#333;padding:3px 10px;margin-left:6px}#fbbar .fbg{background:#eee;color:#333}#fbpw{flex-basis:100%;display:flex;gap:6px;flex-wrap:wrap}#fbpw input{flex:1;min-width:120px;padding:8px 10px;border-radius:10px;border:1.5px solid #ccc;font:inherit}.fbnew{margin:14px 0 6px;padding:12px;border-radius:12px;background:#f4f0ff}.fbnew input{min-width:150px}.fbok{padding:10px 12px;border-radius:10px;background:#e7f7ec;margin:8px 0}.fbok b{font-size:16px}.fbbad{color:#b5473a}.fbml small{color:#777}@media print{#fbbar{display:none}}';
  document.head.appendChild(st);
  /* Trang quản trị: thêm / bỏ email học sinh trong lớp */
  let mem = null, mk = { msg: '', ok: null, busy: false };
  async function memLoad(fs) { try { mem = (await fs.collection('members').get()).docs.map(d => d.id).sort(); } catch (e) { mem = []; } }
  const easyPw = () => { const w = ['meo', 'cho', 'tho', 'ca', 'chim', 'gau', 'sao', 'hoa', 'mua', 'nang']; const r = n => Math.floor(Math.random() * n); return w[r(w.length)] + '-' + (1000 + r(9000)); };
  function memPaint() {
    const ver = String(mem && mem.length) + '|' + (mem || []).join() + '|' + mk.msg + '|' + mk.busy;
    const box = document.getElementById('fbmem'); if (!box || box.dataset.v === ver) return;
    box.dataset.v = ver;
    const ok = mk.ok ? '<div class="fbok">✅ Đã tạo tài khoản cho <b>' + esc(mk.ok.name) + '</b><br>Tên đăng nhập: <b>' + esc(mk.ok.user) + '</b> · Mật khẩu: <b>' + esc(mk.ok.pw) + '</b><br><span class="note">Ghi lại hai dòng này đưa cho bé. Trang không lưu mật khẩu, tải lại trang là dòng này mất.</span></div>' : '';
    box.innerHTML = '<div class="fbnew"><b>Tạo tài khoản cho bé chưa có Gmail</b><div class="fbadd"><input id="fbnn" placeholder="Tên của bé (vd: Vân)" autocomplete="off"><input id="fbnu" placeholder="Tên đăng nhập (vd: van.nguyen)" autocomplete="off" autocapitalize="none" spellcheck="false"><input id="fbnp" placeholder="Mật khẩu, ít nhất 6 ký tự" autocomplete="new-password" value="' + easyPw() + '"><button data-fbm="mk"' + (mk.busy ? ' disabled' : '') + '>' + (mk.busy ? 'Đang tạo…' : 'Tạo tài khoản') + '</button></div>' +
      '<p class="note" style="margin:0">Tên đăng nhập chỉ dùng chữ không dấu, số, dấu chấm, gạch ngang. Bé đăng nhập bằng nút “👤 Tên đăng nhập” ở góc dưới. Bé quên mật khẩu: xem cách đặt lại trong README.</p>' +
      (mk.msg ? '<p class="fbbad">' + esc(mk.msg) + '</p>' : '') + ok + '</div>' +
      '<b>Hoặc thêm email Google có sẵn</b><div class="fbadd"><input id="fbem" type="email" placeholder="email Google của học sinh hoặc phụ huynh" autocomplete="off"><button data-fbm="add">Thêm vào lớp</button></div>' +
      (mem === null ? '<p class="note">Đang tải danh sách…</p>' : mem.length ? '<ul class="fbml">' + mem.map(m => '<li>' + (isHS(m) ? '👤 ' + esc(uName(m)) + ' <small>(tên đăng nhập)</small>' : esc(m)) + ' <button data-fbm="del" data-em="' + esc(m) + '">Bỏ</button></li>').join('') + '</ul>' : '<p class="note">Lớp chưa có ai. Thêm email ở trên.</p>');
  }
  /* Tạo tài khoản bằng một phiên Firebase phụ, để cô không bị đăng xuất */
  async function makeKid(fb) {
    if (mk.busy) return;
    const v = id => String((document.getElementById(id) || {}).value || '').trim();
    const name = v('fbnn'), user = v('fbnu').toLowerCase(), pw = v('fbnp');
    const again = m => { mk.msg = m; mk.ok = null; const box = document.getElementById('fbmem'); if (box) box.dataset.v = ''; memPaint(); };
    if (!name) return again('Nhập tên của bé.');
    if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(user)) return again('Tên đăng nhập cần 3–30 ký tự: chữ không dấu, số, dấu chấm hoặc gạch ngang, không có khoảng trắng.');
    if (pw.length < 6) return again('Mật khẩu cần ít nhất 6 ký tự.');
    const em = user + HSD;
    mk.busy = true; again('');
    let app2 = firebase.apps.find(a => a.name === 'taohs'); if (!app2) app2 = firebase.initializeApp(CFG, 'taohs');
    const a2 = app2.auth();
    try {
      await a2.setPersistence(firebase.auth.Auth.Persistence.NONE);
      const cred = await a2.createUserWithEmailAndPassword(em, pw);
      const nu = cred.user.uid;
      await cred.user.updateProfile({ displayName: name }).catch(() => {});
      await a2.signOut().catch(() => {});
      const old = await fb.fs.doc('members/' + em).get().then(d => d.exists ? d.data() : null).catch(() => null);
      await fb.fs.doc('members/' + em).set({ added: Date.now(), uid: nu, name, pw: true });
      /* Tạo lại tài khoản cũ (sau khi xoá trong Firebase vì bé quên mật khẩu): chuyển tiến độ sang tài khoản mới */
      if (old && old.uid && old.uid !== nu) {
        const sd = await fb.fs.doc('students/' + old.uid).get().catch(() => null);
        if (sd && sd.exists) { await fb.fs.doc('students/' + nu).set(sd.data()); await fb.fs.doc('students/' + old.uid).delete().catch(() => {}); }
      }
      mk.busy = false; mk.msg = ''; mk.ok = { name, user, pw };
      await memLoad(fb.fs); const box = document.getElementById('fbmem'); if (box) box.dataset.v = ''; memPaint();
    } catch (e) {
      mk.busy = false; await a2.signOut().catch(() => {});
      const c = String(e && e.code || '');
      again(/email-already-in-use/.test(c) ? 'Tên đăng nhập này đã có người dùng. Chọn tên khác, hoặc xem cách đặt lại mật khẩu trong README.'
        : /operation-not-allowed/.test(c) ? 'Chưa bật kiểu đăng nhập Email/Password trong Firebase (Authentication → Sign-in method).'
        : /weak-password/.test(c) ? 'Mật khẩu yếu quá, chọn mật khẩu dài hơn.'
        : /network/.test(c) ? 'Mất mạng. Thử lại sau.' : 'Chưa tạo được (' + c + '). Thử lại sau.');
    }
  }
  ready.then(fb => {
    if (!fb || !state.admin) return;
    memLoad(fb.fs).then(memPaint);
    new MutationObserver(memPaint).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', async e => {
      const b = e.target.closest('[data-fbm]'); if (!b) return;
      if (b.dataset.fbm === 'mk') { await makeKid(fb); return; }
      if (b.dataset.fbm === 'add') {
        const inp = document.getElementById('fbem'), em = String(inp && inp.value || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { alert('Email chưa đúng.'); return; }
        await fb.fs.doc('members/' + em).set({ added: Date.now() }).catch(() => alert('Chưa thêm được. Thử lại sau.'));
      } else if (confirm('Bỏ ' + uName(b.dataset.em) + ' khỏi lớp? Tiến độ đã lưu của em đó vẫn còn.')) {
        await fb.fs.doc('members/' + b.dataset.em).delete().catch(() => {});
      } else return;
      await memLoad(fb.fs); const box = document.getElementById('fbmem'); if (box) box.dataset.v = ''; memPaint();
    });
  });
  ready.then(() => { if (document.body) paint(); else addEventListener('DOMContentLoaded', paint); });
})();
