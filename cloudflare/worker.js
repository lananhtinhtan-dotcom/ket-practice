/* Người trung gian AI cho trang KET Practice (dán vào Cloudflare Workers).
   Khoá AI nằm trong mục Settings → Variables and Secrets của Worker, KHÔNG nằm ở đây.
   Biến cần đặt:
     API_KEY          (Secret)  khoá của bên bán, dạng sk-...
     FIREBASE_PROJECT (Text)    projectId của Firebase, ví dụ ket-practice-1234
     ALLOW_ORIGIN     (Text)    địa chỉ trang, ví dụ https://tentaikhoan.github.io
     MODEL            (Text)    tuỳ chọn, mặc định nghi/claude-sonnet-5.5
     BASE_URL         (Text)    tuỳ chọn, mặc định https://api.nghimmo.com
     DAILY            (Text)    tuỳ chọn, số lần dùng AI mỗi tài khoản mỗi ngày, mặc định 30
     TTS_MODEL        (Text)    tuỳ chọn, mô hình giọng đọc, mặc định @cf/deepgram/aura-2-en
     TTS_DAILY        (Text)    tuỳ chọn, số ký tự giọng đọc MỚI mỗi tài khoản mỗi ngày, mặc định 3000
   Tuỳ chọn: gắn KV namespace tên LIMIT để giới hạn số lần mỗi ngày (KV này cũng lưu sẵn âm thanh đã đọc).
   Giọng đọc AI: gắn thêm Workers AI binding tên AI (Settings → Bindings → Add → Workers AI). */
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allow = (env.ALLOW_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
    const okOrigin = allow.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': okOrigin ? origin : (allow[0] || ''),
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Vary': 'Origin'
    };
    const out = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return out({ error: 'method' }, 405);
    if (!okOrigin) return out({ error: 'origin' }, 403);
    if (!env.API_KEY || !env.FIREBASE_PROJECT) return out({ error: 'not_granted' }, 503);

    /* 1. Kiểm tra học sinh đã đăng nhập và có tên trong lớp (Firestore tự xác minh token) */
    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    let claims;
    try { claims = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return out({ error: 'auth' }, 401); }
    const email = String(claims.email || '').toLowerCase(), uid = String(claims.user_id || claims.sub || '');
    if (!email || !uid || claims.aud !== env.FIREBASE_PROJECT) return out({ error: 'auth' }, 401);
    const fsUrl = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT}/databases/(default)/documents/members/${encodeURIComponent(email)}`;
    const m = await fetch(fsUrl, { headers: { Authorization: 'Bearer ' + tok } });
    let member = m.status === 200;
    if (!member && m.status === 404) {
      const a = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT}/databases/(default)/documents/admins/${encodeURIComponent(uid)}`, { headers: { Authorization: 'Bearer ' + tok } });
      member = a.status === 200;
    }
    if (!member) return out({ error: m.status === 404 ? 'not_member' : 'auth' }, 403);

    const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

    /* Giọng đọc AI: /tts nhận {text, speaker}, trả về mp3. Câu đã đọc được lưu trong KV, lần sau không tốn lượt. */
    if (new URL(req.url).pathname.replace(/\/+$/, '').endsWith('/tts')) {
      if (!env.AI) return out({ error: 'not_granted' }, 503);
      let b;
      try { b = await req.json(); } catch (e) { return out({ error: 'bad' }, 400); }
      const text = String(b && b.text || '').replace(/\s+/g, ' ').trim();
      const SPK = ['amalthea','andromeda','apollo','arcas','aries','asteria','athena','atlas','aurora','callista','cora','cordelia','delia','draco','electra','harmonia','helena','hera','hermes','hyperion','iris','janus','juno','jupiter','luna','mars','minerva','neptune','odysseus','ophelia','orion','orpheus','pandora','phoebe','pluto','saturn','thalia','theia','vesta','zeus'];
      const speaker = SPK.includes(b && b.speaker) ? b.speaker : 'thalia';
      if (!text || text.length > 600) return out({ error: 'bad' }, 400);
      const model = env.TTS_MODEL || '@cf/deepgram/aura-2-en';
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(model + '|' + speaker + '|' + text)))].map(x => x.toString(16).padStart(2, '0')).join('');
      const key = 'tts:' + hash;
      const mp3 = { ...cors, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000' };
      if (env.LIMIT) {
        const hit = await env.LIMIT.get(key, 'arrayBuffer');
        if (hit) return new Response(hit, { headers: mp3 });
      }
      const tcap = parseInt(env.TTS_DAILY || '3000', 10);
      let tused = 0;
      if (env.LIMIT) {
        tused = parseInt(await env.LIMIT.get('tts:' + uid + ':' + day) || '0', 10);
        if (tused + text.length > tcap) return out({ error: 'rate_limited' }, 429);
      }
      let audio;
      try {
        const r = await env.AI.run(model, { text, speaker, encoding: 'mp3' });
        if (r instanceof ReadableStream) audio = await new Response(r).arrayBuffer();
        else if (r instanceof ArrayBuffer) audio = r;
        else if (r && r.body instanceof ReadableStream) audio = await new Response(r.body).arrayBuffer();
        else if (r && typeof r.audio === 'string') audio = Uint8Array.from(atob(r.audio), c => c.charCodeAt(0)).buffer;
      } catch (e) {
        const q = /quota|limit|exceed|neuron|4006/i.test(String(e && e.message));
        return out({ error: q ? 'rate_limited' : 'upstream' }, q ? 429 : 502);
      }
      if (!audio || !audio.byteLength) return out({ error: 'upstream' }, 502);
      if (env.LIMIT) {
        await env.LIMIT.put(key, audio);
        await env.LIMIT.put('tts:' + uid + ':' + day, String(tused + text.length), { expirationTtl: 3 * 86400 });
      }
      return new Response(audio, { headers: mp3 });
    }

    /* 2. Giới hạn số lần mỗi ngày (nếu có KV tên LIMIT) */
    const cap = parseInt(env.DAILY || '30', 10);
    let used = 0;
    if (env.LIMIT) {
      used = parseInt(await env.LIMIT.get(uid + ':' + day) || '0', 10);
      if (used >= cap) return out({ error: 'rate_limited' }, 429);
    }

    /* 3. Gọi AI */
    let body;
    try { body = await req.json(); } catch (e) { return out({ error: 'bad' }, 400); }
    const prompt = String(body && body.prompt || '');
    if (!prompt || prompt.length > 8000) return out({ error: 'bad' }, 400);
    const base = (env.BASE_URL || 'https://api.nghimmo.com').replace(/\/+$/, '');
    let r;
    try {
      r = await fetch(base + '/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + env.API_KEY, 'x-api-key': env.API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: env.MODEL || 'nghi/claude-sonnet-5.5', max_tokens: 2000, messages: [{ role: 'user', content: prompt + '\n\nReply with one JSON object only, no other text.' }] })
      });
    } catch (e) { return out({ error: 'upstream' }, 502); }
    if (r.status === 429) return out({ error: 'rate_limited' }, 429);
    if (!r.ok) return out({ error: 'upstream', status: r.status }, 502);
    const data = await r.json().catch(() => null);
    const text = data && Array.isArray(data.content) ? data.content.filter(c => c.type === 'text').map(c => c.text).join('')
      : data && data.choices && data.choices[0] && data.choices[0].message ? String(data.choices[0].message.content || '') : '';
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    let json;
    try { json = JSON.parse(text.slice(a, b + 1)); } catch (e) { return out({ error: 'parse' }, 502); }
    if (env.LIMIT) await env.LIMIT.put(uid + ':' + day, String(used + 1), { expirationTtl: 3 * 86400 });
    return out({ json });
  }
};
