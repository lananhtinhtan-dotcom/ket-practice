/* Người trung gian AI cho trang KET Practice (dán vào Cloudflare Workers).
   Khoá AI nằm trong mục Settings → Variables and Secrets của Worker, KHÔNG nằm ở đây.
   Biến cần đặt:
     API_KEY          (Secret)  khoá của bên bán, dạng sk-...
     FIREBASE_PROJECT (Text)    projectId của Firebase, ví dụ ket-practice-1234
     ALLOW_ORIGIN     (Text)    địa chỉ trang, ví dụ https://tentaikhoan.github.io
     MODEL            (Text)    tuỳ chọn, mặc định nghi/claude-sonnet-5.5
     BASE_URL         (Text)    tuỳ chọn, mặc định https://api.nghimmo.com
     DAILY            (Text)    tuỳ chọn, số lần dùng AI mỗi tài khoản mỗi ngày, mặc định 30
   Tuỳ chọn: gắn KV namespace tên LIMIT để giới hạn số lần mỗi ngày. */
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

    /* 2. Giới hạn số lần mỗi ngày (nếu có KV tên LIMIT) */
    const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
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
