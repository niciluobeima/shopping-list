// =====================================================
// 家庭共享购物清单 · Pages Functions 路由
// 所有 /api/* 请求都会进入这里（同域，无 CORS 问题）
// 绑定：D1 (env.DB)
// =====================================================

const PRESET_CATEGORIES = [
  { id: 'veg',    name: '蔬菜', emoji: '🥬', sort: 10 },
  { id: 'fruit',  name: '水果', emoji: '🍎', sort: 20 },
  { id: 'meat',   name: '肉',   emoji: '🥩', sort: 30 },
  { id: 'fish',   name: '鱼禽蛋', emoji: '🐟', sort: 40 },
  { id: 'daily',  name: '日用', emoji: '🥛', sort: 50 },
  { id: 'clean',  name: '清洁', emoji: '🧽', sort: 60 },
  { id: 'snack',  name: '零食', emoji: '🍪', sort: 70 },
  { id: 'other',  name: '其他', emoji: '📦', sort: 90 },
];

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const method = request.method;
  const segs = (context.params.path || []).map(decodeURIComponent);
  // segs 示例：['houses', 'xxx', 'items'] → /api/houses/xxx/items

  // CORS 预检（同域下一般不会触发，保留以防万一）
  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-User-Token',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  try {
    // 健康检查
    if (segs[0] === 'health' && method === 'GET') {
      return jsonResponse({ status: 'ok', service: 'shopping-list', ts: Date.now() });
    }

    // --- 房间操作 ---
    if (segs[0] === 'houses') {
      const houseId = segs[1] || '';
      const section = segs[2] || '';
      const itemId = segs[3] || '';

      // 创建家庭：POST /api/houses
      if (!houseId && method === 'POST') {
        return await createHouse(request, env);
      }
      if (!houseId) {
        return jsonResponse({ success: false, message: '缺少家庭 ID' }, 400);
      }

      if (section === 'join' && method === 'POST') {
        return await joinHouse(request, env, houseId);
      }
      if (section === 'reset-token' && method === 'POST') {
        return await resetToken(request, env, houseId);
      }
      if (section === 'members' && method === 'GET') {
        return await getMembers(env, houseId);
      }
      if (section === 'history' && method === 'GET') {
        return await getHistory(env, houseId, url);
      }
      if (section === 'stats' && method === 'GET') {
        return await getStats(env, houseId);
      }
      if (section === 'categories') {
        if (method === 'GET') return await getCategories(env, houseId);
        if (method === 'POST') return await addCategory(request, env, houseId);
      }
      if (section === 'items') {
        if (method === 'GET') return await getItems(env, houseId, url);
        if (method === 'POST') return await addItem(request, env, houseId);
        if (method === 'PATCH' && itemId) return await updateItem(request, env, houseId, itemId);
        if (method === 'DELETE' && itemId) return await deleteItem(env, houseId, itemId);
      }
      if (section === 'clear-done' && method === 'POST') {
        return await clearDone(env, houseId);
      }
    }

    return jsonResponse({ success: false, message: `Route not found: ${method} /${segs.join('/')}` }, 404);
  } catch (e) {
    console.error('API error:', e);
    return jsonResponse({ success: false, message: '服务异常，请稍后重试' }, 500);
  }
}

// =====================================================
// 房间相关
// =====================================================

async function createHouse(request, env) {
  const data = await request.json().catch(() => ({}));
  const name = (data.name || '').trim();
  const creator = (data.creator || '').trim();
  if (!name || !creator) {
    return jsonResponse({ success: false, message: '缺少 name 或 creator' }, 400);
  }

  const houseId = nanoid(6);
  const token = nanoid(12);
  const now = isoNow();

  await env.DB.prepare(
    "INSERT INTO houses (id, name, token, created_at, created_by) VALUES (?, ?, ?, ?, ?)"
  ).bind(houseId, name, token, now, creator).run();

  // 写入预置分类
  for (const cat of PRESET_CATEGORIES) {
    await env.DB.prepare(
      "INSERT INTO categories (id, house_id, name, emoji, sort) VALUES (?, ?, ?, ?, ?)"
    ).bind(cat.id + '_' + houseId.slice(0, 4), houseId, cat.name, cat.emoji, cat.sort).run();
  }

  // 创建者自动成为第一个成员
  const memberId = nanoid(8);
  const memberToken = nanoid(12);
  await env.DB.prepare(
    "INSERT INTO members (id, house_id, name, token, joined_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(memberId, houseId, creator, memberToken, now).run();

  await writeHistory(env, houseId, 'create', { name, creator });

  return jsonResponse({
    success: true,
    data: { houseId, houseToken: token, memberToken },
  });
}

async function joinHouse(request, env, houseId) {
  const data = await request.json().catch(() => ({}));
  const { token, name } = data;
  if (!token || !name) {
    return jsonResponse({ success: false, message: '缺少 token 或 name' }, 400);
  }

  const house = await env.DB.prepare(
    "SELECT * FROM houses WHERE id = ?"
  ).bind(houseId).first();

  if (!house) {
    return jsonResponse({ success: false, message: '房间不存在' }, 404);
  }
  if (house.token !== token) {
    return jsonResponse({ success: false, message: '邀请码错误' }, 403);
  }

  const memberId = nanoid(8);
  const memberToken = nanoid(12);
  const now = isoNow();

  await env.DB.prepare(
    "INSERT INTO members (id, house_id, name, token, joined_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(memberId, houseId, name.trim(), memberToken, now).run();

  await writeHistory(env, houseId, 'join', { name: name.trim() });

  return jsonResponse({
    success: true,
    data: { houseId, memberToken, houseName: house.name },
  });
}

async function resetToken(request, env, houseId) {
  const data = await request.json().catch(() => ({}));
  const oldToken = data.token;
  const house = await env.DB.prepare(
    "SELECT * FROM houses WHERE id = ?"
  ).bind(houseId).first();

  if (!house) return jsonResponse({ success: false, message: '房间不存在' }, 404);
  if (house.token !== oldToken) {
    return jsonResponse({ success: false, message: '权限不足' }, 403);
  }

  const newToken = nanoid(12);
  await env.DB.prepare("UPDATE houses SET token = ? WHERE id = ?")
    .bind(newToken, houseId).run();

  return jsonResponse({ success: true, data: { newToken } });
}

async function getMembers(env, houseId) {
  const members = await env.DB.prepare(
    "SELECT id, name, joined_at FROM members WHERE house_id = ? ORDER BY joined_at ASC"
  ).bind(houseId).all();
  return jsonResponse({ success: true, data: members.results });
}

// =====================================================
// 分类相关
// =====================================================

async function getCategories(env, houseId) {
  const cats = await env.DB.prepare(
    "SELECT id, name, emoji, sort FROM categories WHERE house_id = ? ORDER BY sort ASC, name ASC"
  ).bind(houseId).all();
  return jsonResponse({ success: true, data: cats.results });
}

async function addCategory(request, env, houseId) {
  const data = await request.json().catch(() => ({}));
  const name = (data.name || '').trim();
  const emoji = data.emoji || '📦';
  if (!name) return jsonResponse({ success: false, message: '分类名不能为空' }, 400);

  const id = nanoid(8);
  const house = await env.DB.prepare("SELECT id FROM houses WHERE id = ?").bind(houseId).first();
  if (!house) return jsonResponse({ success: false, message: '房间不存在' }, 404);

  await env.DB.prepare(
    "INSERT INTO categories (id, house_id, name, emoji, sort) VALUES (?, ?, ?, ?, ?)"
  ).bind(id, houseId, name, emoji, 80).run();

  return jsonResponse({ success: true, data: { id, name, emoji } });
}

// =====================================================
// 项目相关
// =====================================================

async function getItems(env, houseId, url) {
  const since = url.searchParams.get('since') || null;

  let query = `SELECT * FROM items WHERE house_id = ?`;
  const binds = [houseId];

  if (since) {
    query += " AND updated_at > ?";
    binds.push(since);
  }
  query += " ORDER BY done ASC, category ASC, updated_at DESC";

  const result = await env.DB.prepare(query).bind(...binds).all();
  return jsonResponse({ success: true, data: result.results });
}

async function addItem(request, env, houseId) {
  const data = await request.json().catch(() => ({}));
  const name = (data.name || '').trim();
  if (!name) return jsonResponse({ success: false, message: '物品名不能为空' }, 400);
  if (name.length > 50) return jsonResponse({ success: false, message: '物品名过长' }, 400);

  const house = await env.DB.prepare("SELECT id FROM houses WHERE id = ?").bind(houseId).first();
  if (!house) return jsonResponse({ success: false, message: '房间不存在' }, 404);

  const id = nanoid(8);
  const now = isoNow();

  await env.DB.prepare(
    `INSERT INTO items (id, house_id, name, category, qty, note, done, added_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).bind(
    id,
    houseId,
    name,
    data.category || 'other',
    data.qty || '1',
    data.note || '',
    data.addedBy || '',
    now
  ).run();

  await writeHistory(env, houseId, 'add', { itemId: id, name, category: data.category }, data.addedBy);

  return jsonResponse({ success: true, data: { id, name, category: data.category, qty: data.qty, note: data.note, addedBy: data.addedBy, done: 0, updatedAt: now } });
}

async function updateItem(request, env, houseId, itemId) {
  const data = await request.json().catch(() => ({}));
  const now = isoNow();

  const item = await env.DB.prepare(
    "SELECT * FROM items WHERE id = ? AND house_id = ?"
  ).bind(itemId, houseId).first();
  if (!item) return jsonResponse({ success: false, message: '项目不存在' }, 404);

  const fields = [];
  const binds = [];

  if (data.name !== undefined) {
    if (!String(data.name).trim()) return jsonResponse({ success: false, message: '物品名不能为空' }, 400);
    fields.push("name = ?"); binds.push(String(data.name).trim());
  }
  if (data.category !== undefined) { fields.push("category = ?"); binds.push(data.category); }
  if (data.qty !== undefined) { fields.push("qty = ?"); binds.push(String(data.qty)); }
  if (data.note !== undefined) { fields.push("note = ?"); binds.push(String(data.note)); }
  if (data.done !== undefined) {
    const done = data.done ? 1 : 0;
    fields.push("done = ?"); binds.push(done);
    fields.push("done_at = ?"); binds.push(done ? now : null);
  }
  fields.push("updated_at = ?"); binds.push(now);

  if (fields.length === 0) return jsonResponse({ success: false, message: '无有效更新' }, 400);

  binds.push(itemId, houseId);
  await env.DB.prepare(
    `UPDATE items SET ${fields.join(', ')} WHERE id = ? AND house_id = ?`
  ).bind(...binds).run();

  if (data.done !== undefined) {
    const action = data.done ? 'done' : 'undone';
    await writeHistory(env, houseId, action, { itemId, name: item.name }, data.actor);
  }

  const updated = await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(itemId).first();
  return jsonResponse({ success: true, data: updated });
}

async function deleteItem(env, houseId, itemId) {
  const item = await env.DB.prepare(
    "SELECT * FROM items WHERE id = ? AND house_id = ?"
  ).bind(itemId, houseId).first();
  if (!item) return jsonResponse({ success: false, message: '项目不存在' }, 404);

  await env.DB.prepare("DELETE FROM items WHERE id = ? AND house_id = ?")
    .bind(itemId, houseId).run();

  await writeHistory(env, houseId, 'delete', { itemId, name: item.name });

  return jsonResponse({ success: true, data: { itemId } });
}

async function clearDone(env, houseId) {
  const result = await env.DB.prepare(
    "DELETE FROM items WHERE house_id = ? AND done = 1"
  ).bind(houseId).run();

  const deleted = result.meta && result.meta.changes ? result.meta.changes : 0;
  if (deleted > 0) {
    await writeHistory(env, houseId, 'clear_done', { count: deleted });
  }

  return jsonResponse({ success: true, data: { deleted } });
}

// =====================================================
// 历史 / 统计
// =====================================================

async function getHistory(env, houseId, url) {
  const limit = parseInt(url.searchParams.get('limit') || '50', 10);
  const result = await env.DB.prepare(
    "SELECT action, detail, actor, at FROM history WHERE house_id = ? ORDER BY at DESC LIMIT ?"
  ).bind(houseId, limit).all();
  return jsonResponse({ success: true, data: result.results });
}

async function getStats(env, houseId) {
  const [pending, done, total] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) as n FROM items WHERE house_id = ? AND done = 0").bind(houseId).first(),
    env.DB.prepare("SELECT COUNT(*) as n FROM items WHERE house_id = ? AND done = 1").bind(houseId).first(),
    env.DB.prepare("SELECT COUNT(*) as n FROM items WHERE house_id = ?").bind(houseId).first(),
  ]);

  const byCategory = await env.DB.prepare(
    `SELECT category, COUNT(*) as count FROM items
     WHERE house_id = ? AND updated_at > datetime('now', '-7 days')
     GROUP BY category`
  ).bind(houseId).all();

  return jsonResponse({
    success: true,
    data: {
      pending: pending.n,
      done: done.n,
      total: total.n,
      byCategory: byCategory.results,
    }
  });
}

async function writeHistory(env, houseId, action, detail, actor = '') {
  const now = isoNow();
  await env.DB.prepare(
    "INSERT INTO history (house_id, action, detail, actor, at) VALUES (?, ?, ?, ?, ?)"
  ).bind(houseId, action, JSON.stringify(detail), actor, now).run();
}

// =====================================================
// 工具函数
// =====================================================

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-User-Token',
      'Cache-Control': 'no-cache',
    },
  });
}

function isoNow() {
  return new Date().toISOString();
}

function nanoid(size = 8) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const arr = new Uint8Array(size);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < size; i++) {
    out += chars[arr[i] % chars.length];
  }
  return out;
}