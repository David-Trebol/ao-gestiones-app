// Simulador mínimo de Supabase (Auth + PostgREST + Functions + Storage) para probar la interfaz en local
const B64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const USER = { id: '11111111-1111-1111-1111-111111111111', email: 'admin@ao-gestiones.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const TOKEN = `${B64({ alg: 'HS256', typ: 'JWT' })}.${B64({ sub: USER.id, email: USER.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 36000 })}.sig`;

exports.PASSWORD = 'ClaveSegura123';
exports.createMock = () => {
  const db = {
    profiles: [{ id: USER.id, email: USER.email, display_name: 'David', role: 'admin', active: true, created_at: new Date().toISOString() }],
    years: [], manufacturers: [], orders: [], suppliers: [], order_history: [],
    // Archivos subidos: 'bucket/ruta' → { buf, type }
    storage: {},
  };
  const calls = [];
  const pk = { years: 'year' };
  const applyFilters = (rows, params) => {
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)) continue;
      const [op, ...rest] = v.split('.'); const val = rest.join('.');
      // compara como número si los dos lo son y, si no, como texto (fechas ISO)
      const cmp = (x, y) => { const a = Number(x), b = Number(y); return !isNaN(a) && !isNaN(b) && x !== '' && y !== '' ? a - b : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0; };
      const list = op === 'in' ? val.replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/^"|"$/g, '')) : null;
      rows = rows.filter(r => {
        const x = r[k];
        if (op === 'eq') return String(x) === val;
        if (op === 'neq') return String(x) !== val;
        if (op === 'gte') return x != null && cmp(x, val) >= 0;
        if (op === 'gt') return x != null && cmp(x, val) > 0;
        if (op === 'in') return list.includes(String(x));
        if (op === 'like') {
          const re = new RegExp('^' + val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*') + '$');
          return re.test(String(x));
        }
        return true;
      });
    }
    return rows;
  };
  // Saca el archivo de un envío multipart (así sube supabase-js un Blob)
  const fileFromMultipart = (buf, contentType) => {
    const bm = /boundary="?([^";]+)"?/i.exec(contentType || '');
    if (!bm || !buf) return null;
    const sep = Buffer.from('--' + bm[1]);
    let pos = buf.indexOf(sep);
    while (pos !== -1) {
      const next = buf.indexOf(sep, pos + sep.length);
      if (next === -1) break;
      const part = buf.subarray(pos + sep.length + 2, next - 2);
      const headEnd = part.indexOf('\r\n\r\n');
      const head = part.subarray(0, headEnd).toString();
      if (/filename=/i.test(head)) return { buf: Buffer.from(part.subarray(headEnd + 4)), type: (/content-type:\s*([^\r\n]+)/i.exec(head) || [])[1] || 'application/octet-stream' };
      pos = next;
    }
    return null;
  };
  const handler = async (route) => {
    const req = route.request(); const url = new URL(req.url()); const method = req.method(); const path = url.pathname;
    const raw = req.postData();
    const body = raw ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : null;
    calls.push(`${method} ${path}${decodeURIComponent(url.search)}`);
    const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
    const json = (status, data, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { ...cors, ...headers }, body: JSON.stringify(data) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (path === '/auth/v1/token') {
      if (body?.password !== exports.PASSWORD) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', code: 'invalid_credentials' });
      return json(200, { access_token: TOKEN, token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: 'r', user: USER });
    }
    if (path === '/auth/v1/user') return json(200, USER);
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    if (path.startsWith('/functions/v1/setup-admin')) return json(200, { needsSetup: false });
    if (path.startsWith('/functions/v1/extract-order')) return json(503, { error: 'La lectura con IA aún no está activada: falta configurar la clave de IA en el servidor.' });
    const sm = path.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
    if (sm) {
      const key = `${sm[1]}/${decodeURIComponent(sm[2])}`;
      if (method === 'POST' || method === 'PUT') {
        if (method === 'POST' && db.storage[key] && req.headers()['x-upsert'] !== 'true') return json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
        const ct = req.headers()['content-type'] || '';
        // Playwright no deja leer el contenido de un Blob enviado en multipart: si no llega, se apunta igual
        // y al descargarlo se sirve el archivo que la prueba indique en mock.uploadFallback
        const raw = req.postDataBuffer();
        const part = fileFromMultipart(raw, ct);
        const file = (part && part.buf.length ? part : null) || (!raw || !raw.length || ct.startsWith('multipart/') ? { buf: null, type: 'application/octet-stream', bodyHidden: true, rawLength: raw ? raw.length : 0 } : { buf: raw || Buffer.alloc(0), type: ct || 'application/octet-stream' });
        db.storage[key] = file;
        return json(200, { Key: key, Id: key });
      }
      if (method === 'GET') {
        const o = db.storage[key];
        if (!o) return json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
        const fb = o.buf ? null : api.uploadFallback;
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': fb ? fb.type : o.type }, body: o.buf || (fb ? fb.buf : Buffer.alloc(0)) });
      }
      return json(405, {});
    }
    // Funciones del servidor (bloqueo de edición). mock.lockHolder = { name, since } simula que otra persona edita.
    const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (rpc) {
      api.rpcCalls.push(rpc[1]);
      if (rpc[1] === 'lock_order_for_edit') {
        const hld = api.lockHolder;
        return json(200, [hld ? { ok: false, holder_name: hld.name, holder_since: hld.since || new Date().toISOString() } : { ok: true, holder_name: null, holder_since: null }]);
      }
      if (rpc[1] === 'unlock_order_for_edit') return route.fulfill({ status: 204, headers: cors });
      if (rpc[1] === 'keepalive') return json(200, new Date().toISOString());
      return json(404, { message: 'rpc not mocked ' + rpc[1] });
    }
    const m = path.match(/^\/rest\/v1\/(\w+)/);
    if (!m) return json(404, { message: 'not mocked ' + path });
    const table = m[1]; const params = [...url.searchParams.entries()];
    const h = req.headers(); const prefer = h['prefer'] || ''; const single = (h['accept'] || '').includes('vnd.pgrst.object');
    const rows = db[table];
    if (method === 'GET' || method === 'HEAD') {
      let out = applyFilters(rows, params);
      const order = url.searchParams.get('order');
      if (order) {
        const keys = order.split(',').map(x => { const [col, dir] = x.split('.'); return { col, desc: dir === 'desc' }; });
        out = [...out].sort((a, b) => {
          for (const { col, desc } of keys) { const d = a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0; if (d) return desc ? -d : d; }
          return 0;
        });
      }
      // .range() y .limit(): offset y limit
      const off = Number(url.searchParams.get('offset') || 0); const lim = url.searchParams.get('limit');
      const total = out.length;
      if (off || lim) out = out.slice(off, lim ? off + Number(lim) : undefined);
      const sel = url.searchParams.get('select');
      if (sel && sel !== '*') { const cols = sel.split(',').map(c => c.trim()); out = out.map(r => Object.fromEntries(cols.map(c => [c, r[c]]))); }
      // con «count=exact» (como Supabase) el total es el de todas las filas, no solo las de esta página
      const headers = { 'content-range': prefer.includes('count=exact') ? `${off}-${Math.max(off + out.length - 1, 0)}/${total}` : `0-${Math.max(out.length - 1, 0)}/${out.length}` };
      if (method === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, ...headers } });
      if (single) return out.length === 1 ? json(200, out[0]) : (out.length === 0 && (h['accept'] || '').includes('nulls=stripped') ? json(200, null) : json(406, { code: 'PGRST116', message: 'no rows' }));
      return json(200, out, headers);
    }
    if (method === 'POST') {
      const items = Array.isArray(body) ? body : [body]; const created = [];
      for (const it of items) {
        const key = pk[table] || 'id';
        if (rows.some(r => r[key] === it[key])) { if (prefer.includes('ignore-duplicates')) continue; return json(409, { code: '23505', message: 'duplicate key' }); }
        if (table === 'orders' && rows.some(r => r.reference_number === it.reference_number)) return json(409, { code: '23505', message: 'duplicate reference' });
        if (table === 'manufacturers' && rows.some(r => r.code.toUpperCase() === String(it.code).toUpperCase())) return json(409, { code: '23505', message: 'duplicate code' });
        const row = { created_at: new Date().toISOString(), ...(table === 'orders' ? { updated_at: new Date().toISOString() } : {}), ...(table === 'manufacturers' ? { active_years: [] } : {}), ...it };
        rows.push(row); created.push(row);
      }
      if (!prefer.includes('return=representation')) return route.fulfill({ status: 201, headers: cors });
      return json(201, single ? created[0] : created);
    }
    if (method === 'PATCH') {
      const target = applyFilters(rows, params);
      target.forEach(r => {
        if (table === 'orders') db.order_history.push({ id: db.order_history.length + 1, order_id: r.id, action: 'update', snapshot: JSON.parse(JSON.stringify(r)), changed_by: USER.id, changed_by_name: 'David', changed_at: new Date().toISOString() });
        Object.assign(r, body); if (table === 'orders') r.updated_at = new Date().toISOString();
      });
      if (!prefer.includes('return=representation')) return route.fulfill({ status: 204, headers: cors });
      return json(200, single ? target[0] : target);
    }
    if (method === 'DELETE') {
      const target = new Set(applyFilters(rows, params));
      if (table === 'manufacturers' && [...target].some(mf => db.orders.some(o => o.manufacturer_id === mf.id))) return json(409, { code: '23503', message: 'fk' });
      // Como el disparador del servidor: al borrar un pedido queda una copia completa en el historial (Papelera)
      if (table === 'orders') [...target].forEach(r => db.order_history.push({ id: db.order_history.length + 1, order_id: r.id, action: 'delete', snapshot: JSON.parse(JSON.stringify(r)), changed_by: USER.id, changed_by_name: 'David', changed_at: new Date().toISOString() }));
      db[table] = rows.filter(r => !target.has(r));
      return route.fulfill({ status: 204, headers: cors });
    }
    return json(405, {});
  };
  const api = { db, calls, handler, uploadFallback: null, lockHolder: null, rpcCalls: [] };
  return api;
};

/**
 * Tiempo real simulado: responde al protocolo de supabase-js (Phoenix, vsn 2.0.0: [join_ref, ref, tema, evento, datos])
 * y deja enviar cambios de tablas como haría Supabase. Uso: const rt = await routeRealtime(ctx); rt.change('orders', 'UPDATE', fila)
 */
exports.routeRealtime = async ctx => {
  const rt = { sockets: [], joined: [], received: [] };
  await ctx.routeWebSocket(/\/realtime\/v1\/websocket/, ws => {
    rt.sockets.push(ws);
    ws.onMessage(msg => {
      let m; try { m = JSON.parse(String(msg)); } catch { return; }
      const [joinRef, ref, topic, event, payload] = Array.isArray(m) ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
      rt.received.push(event);
      const reply = (status, response) => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status, response }]));
      if (event === 'phx_join') {
        const pc = (payload?.config?.postgres_changes || []).map((b, i) => ({ ...b, id: 100 + i }));
        rt.joined.push({ ws, topic, pc });
        return reply('ok', { postgres_changes: pc });
      }
      if (event === 'access_token') return;
      return reply('ok', {});
    });
  });
  rt.change = (table, type, record, old) => {
    let n = 0;
    for (const j of rt.joined) {
      const ids = j.pc.filter(b => b.table === table && (b.event === '*' || b.event === type)).map(b => b.id);
      if (!ids.length) continue;
      const data = { schema: 'public', table, commit_timestamp: new Date().toISOString(), type, columns: [{ name: 'id', type: 'text' }], record: record || {}, old_record: old || {}, errors: null };
      j.ws.send(JSON.stringify([null, null, j.topic, 'postgres_changes', { ids, data }]));
      n++;
    }
    return n;
  };
  rt.closeAll = () => { for (const ws of rt.sockets) ws.close(); rt.sockets = []; rt.joined = []; };
  return rt;
};
