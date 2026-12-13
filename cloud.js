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
            else state.err = 'Tài khoản ' + (u.email || '') + ' chưa được cô thêm vào lớp. Tiến độ vẫn lưu trên máy này.';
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
  function signOut() { ready.then(fb => fb && fb.auth.signOut().then(() => location.reload())); }
  function paint() {
    let b = document.getElementById('fbbar');
    if (!b) {
      b = document.createElement('div'); b.id = 'fbbar'; document.body.appendChild(b);
      b.addEventListener('click', e => { const a = e.target.closest('[data-fb]'); if (!a) return; a.dataset.fb === 'in' ? signIn() : signOut(); });
    }
    const u = state.user;
    b.innerHTML = u
      ? '<span>' + esc(u.displayName || u.email || '') + '</span><button data-fb="out">Đăng xuất</button>' + (state.err ? '<em>' + esc(state.err) + '</em>' : '')
      : '<button data-fb="in">🔑 Đăng nhập để lưu lên lớp</button>' + (state.err ? '<em>' + esc(state.err) + '</em>' : '');
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = document.createElement('style');
  st.textContent = '#fbbar{position:fixed;right:12px;bottom:12px;z-index:50;display:flex;flex-wrap:wrap;gap:8px;align-items:center;max-width:min(92vw,420px);background:var(--card,#fff);color:inherit;border-radius:14px;padding:8px 10px;box-shadow:0 4px 18px #0002;font-size:13px}#fbbar button{border:0;border-radius:999px;padding:7px 14px;background:#6a4fb0;color:#fff;font:inherit;font-weight:700;cursor:pointer}#fbbar em{flex-basis:100%;font-style:normal;color:#b5473a}.fbadd{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.fbadd input{flex:1;min-width:220px;padding:9px 12px;border-radius:10px;border:1.5px solid #ccc;font:inherit}.fbadd button,.fbml button{border:0;border-radius:999px;padding:7px 14px;background:#6a4fb0;color:#fff;font:inherit;font-weight:700;cursor:pointer}.fbml{padding-left:18px}.fbml li{margin:6px 0}.fbml button{background:#eee;color:#333;padding:3px 10px;margin-left:6px}@media print{#fbbar{display:none}}';
  document.head.appendChild(st);
  /* Trang quản trị: thêm / bỏ email học sinh trong lớp */
  let mem = null;
  async function memLoad(fs) { try { mem = (await fs.collection('members').get()).docs.map(d => d.id).sort(); } catch (e) { mem = []; } }
  function memPaint() {
    const box = document.getElementById('fbmem'); if (!box || box.dataset.v === String(mem && mem.length) + '|' + (mem || []).join()) return;
    box.dataset.v = String(mem && mem.length) + '|' + (mem || []).join();
    box.innerHTML = '<div class="fbadd"><input id="fbem" type="email" placeholder="email Google của học sinh hoặc phụ huynh" autocomplete="off"><button data-fbm="add">Thêm vào lớp</button></div>' +
      (mem === null ? '<p class="note">Đang tải danh sách…</p>' : mem.length ? '<ul class="fbml">' + mem.map(m => '<li>' + esc(m) + ' <button data-fbm="del" data-em="' + esc(m) + '">Bỏ</button></li>').join('') + '</ul>' : '<p class="note">Lớp chưa có ai. Thêm email ở trên.</p>');
  }
  ready.then(fb => {
    if (!fb || !state.admin) return;
    memLoad(fb.fs).then(memPaint);
    new MutationObserver(memPaint).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', async e => {
      const b = e.target.closest('[data-fbm]'); if (!b) return;
      if (b.dataset.fbm === 'add') {
        const inp = document.getElementById('fbem'), em = String(inp && inp.value || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { alert('Email chưa đúng.'); return; }
        await fb.fs.doc('members/' + em).set({ added: Date.now() }).catch(() => alert('Chưa thêm được. Thử lại sau.'));
      } else if (confirm('Bỏ ' + b.dataset.em + ' khỏi lớp? Tiến độ đã lưu của em đó vẫn còn.')) {
        await fb.fs.doc('members/' + b.dataset.em).delete().catch(() => {});
      } else return;
      await memLoad(fb.fs); const box = document.getElementById('fbmem'); if (box) box.dataset.v = ''; memPaint();
    });
  });
  ready.then(() => { if (document.body) paint(); else addEventListener('DOMContentLoaded', paint); });
})();
