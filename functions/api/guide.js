// MyJyotish guide — Cloudflare Pages Function.
// Secrets/bindings: GEMINI_KEY (secret), OWNER_KEY (secret, optional), LIMITS (KV binding, optional).
const MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.8-flash-lite', 'gemini-flash-lite-latest'];
const DEVICE_LIMIT = 5;   // guide answers per device per day
const IP_LIMIT = 40;      // guide answers per network per day (stops clearing storage to get more)
const IP_TOTAL = 150;     // all guide calls (answers, summaries, translations) per network per day
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin') || '';
  if (!/^https:\/\/([a-z0-9-]+\.)?myjyotish\.pages\.dev$/.test(origin)) return new Response('Forbidden', { status: 403 });
  let body; try { body = await request.json() } catch { return new Response('Bad request', { status: 400 }) }
  const msgs = (body.messages || []).slice(-12).filter(m => m && typeof m.content === 'string');
  if (!msgs.length || JSON.stringify(msgs).length > 60000) return new Response('Bad request', { status: 400 });

  // ---- server-side daily limit ----
  const owner = env.OWNER_KEY && request.headers.get('X-MJ-Owner') === env.OWNER_KEY;
  if (env.LIMITS && !owner) {
    const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // IST date
    const ip = request.headers.get('CF-Connecting-IP') || 'x';
    const dev = (request.headers.get('X-MJ-Device') || 'anon').slice(0, 64);
    const isAnswer = body.kind === 'answer';
    const keys = [`mj:t:${day}:${ip}`].concat(isAnswer ? [`mj:d:${day}:${dev}`, `mj:i:${day}:${ip}`] : []);
    const caps = [IP_TOTAL].concat(isAnswer ? [DEVICE_LIMIT, IP_LIMIT] : []);
    const vals = await Promise.all(keys.map(k => env.LIMITS.get(k)));
    for (let i = 0; i < keys.length; i++) if ((+vals[i] || 0) >= caps[i]) return json({ text: '', err: 'daily_limit' }, 429);
    await Promise.all(keys.map((k, i) => env.LIMITS.put(k, String((+vals[i] || 0) + 1), { expirationTtl: 172800 })));
  }

  const contents = msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  let j = {}, text = '';
  for (const MODEL of MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${env.GEMINI_KEY}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents, generationConfig: { temperature: 0.4, maxOutputTokens: 1500 } })
    });
    j = await r.json().catch(() => ({}));
    text = j?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    if (text) break;
  }
  return json(text ? { text } : { text: '', err: (j?.error?.message || j?.candidates?.[0]?.finishReason || 'no reply').slice(0, 200), hasKey: !!env.GEMINI_KEY }, text ? 200 : 502);
}
