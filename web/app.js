/* ============================================================
   家庭购物清单 · 前端逻辑
   ============================================================ */

(function () {
  "use strict";

  // ---------- 存储 key ----------
  const KEY = {
    HOUSE: "sl_houseId",
    MEMBER_TOKEN: "sl_memberToken",
    NICK: "sl_nickname",
    HOUSE_NAME: "sl_houseName",
    HOUSE_TOKEN: "sl_houseToken", // 用于重置邀请码
    LAST_SYNC: "sl_lastSync",
  };

  const WORKER = window.API_BASE || window.WORKER_URL;

  // ---------- 本地状态 ----------
  const state = {
    view: null, // 'welcome' | 'create' | 'join' | 'main'
    houseId: null,
    memberToken: null,
    nickname: null,
    houseName: null,
    houseToken: null,
    categories: [],
    items: [],
    activeCategory: 'all',
    search: '',
    polling: null,
    lastSync: null,
    modal: null, // 'invite' | 'members' | 'history' | 'clear-confirm'
  };

  // 主界面外壳是否已渲染（用于轮询时只更新列表，不重建输入框）
  let shellRendered = false;

  // ---------- 工具 ----------
  const $ = sel => document.querySelector(sel);
  const app = () => document.getElementById("app");

  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function clearAll() {
    Object.values(KEY).forEach(k => localStorage.removeItem(k));
  }

  function toast(msg, ms = 2000) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }

  function timeAgo(iso) {
    if (!iso) return "";
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return "刚刚";
    if (m < 60) return m + " 分钟前";
    const h = Math.floor(m / 60);
    if (h < 24) return h + " 小时前";
    const d = Math.floor(h / 24);
    if (d < 7) return d + " 天前";
    return new Date(iso).toLocaleDateString("zh-CN");
  }

  // ---------- API ----------
  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json" };
    if (state.memberToken) headers["X-User-Token"] = state.memberToken;

    const res = await fetch(WORKER + path, {
      method: options.method || "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok || !data.success) {
      const err = new Error(data.message || "请求失败");
      err.code = res.status;
      throw err;
    }
    return data.data;
  }

  // ---------- 初始化 ----------
  function init() {
    state.houseId = load(KEY.HOUSE);
    state.memberToken = load(KEY.MEMBER_TOKEN);
    state.nickname = load(KEY.NICK);
    state.houseName = load(KEY.HOUSE_NAME);
    state.houseToken = load(KEY.HOUSE_TOKEN);

    if (state.houseId && state.memberToken) {
      enterMain();
    } else {
      showWelcome();
    }
  }

  // ---------- 欢迎页 ----------
  function showWelcome() {
    state.view = "welcome";
    app().innerHTML = `
      <div class="app">
        <div class="welcome">
          <div class="welcome-logo">🛒</div>
          <h1 class="welcome-title">家庭购物清单</h1>
          <p class="welcome-desc">
            一家人共用一份清单，<br/>
            随时随地添加、勾选、同步。
          </p>
          <div class="welcome-actions">
            <button class="btn btn-primary btn-block" data-action="go-create">
              🏠 创建家庭
            </button>
            <button class="btn btn-secondary btn-block" data-action="go-join">
              🔑 加入家庭
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // ---------- 创建家庭 ----------
  function showCreate() {
    state.view = "create";
    app().innerHTML = `
      <div class="app">
        <div class="card">
          <h2 class="card-title">🏠 创建家庭</h2>
          <div class="form-group">
            <label class="form-label">家庭名称</label>
            <input id="create-name" type="text" placeholder="例如：我们家" maxlength="20">
          </div>
          <div class="form-group">
            <label class="form-label">你的昵称</label>
            <input id="create-nick" type="text" placeholder="例如：小王" maxlength="10">
          </div>
          <button class="btn btn-primary btn-block" data-action="do-create">
            创建家庭
          </button>
          <p class="form-hint" style="margin-top:12px">
            创建后可以邀请家人加入，通过邀请链接进入。
          </p>
        </div>
      </div>
    `;
    $("#create-name").focus();
  }

  async function doCreate() {
    const name = $("#create-name").value.trim();
    const creator = $("#create-nick").value.trim();
    if (!name || !creator) return toast("请填写完整");

    try {
      const data = await api("/houses", {
        method: "POST",
        body: { name, creator },
      });

      save(KEY.HOUSE, data.houseId);
      save(KEY.MEMBER_TOKEN, data.memberToken);
      save(KEY.NICK, creator);
      save(KEY.HOUSE_NAME, name);
      save(KEY.HOUSE_TOKEN, data.houseToken);
      state.houseId = data.houseId;
      state.memberToken = data.memberToken;
      state.nickname = creator;
      state.houseName = name;
      state.houseToken = data.houseToken;
      enterMain();
      toast("创建成功");
    } catch (e) {
      toast(e.message);
    }
  }

  // ---------- 加入家庭 ----------
  function showJoin() {
    state.view = "join";
    app().innerHTML = `
      <div class="app">
        <div class="card">
          <h2 class="card-title">🔑 加入家庭</h2>
          <div class="form-group">
            <label class="form-label">家庭 ID</label>
            <input id="join-house" type="text" placeholder="6 位 ID" maxlength="10">
          </div>
          <div class="form-group">
            <label class="form-label">邀请码</label>
            <input id="join-token" type="text" placeholder="12 位邀请码">
          </div>
          <div class="form-group">
            <label class="form-label">你的昵称</label>
            <input id="join-nick" type="text" placeholder="例如：小王" maxlength="10">
          </div>
          <button class="btn btn-primary btn-block" data-action="do-join">
            加入家庭
          </button>
          <p class="form-hint" style="margin-top:12px">
            ID 和邀请码由房主提供。
          </p>
        </div>
      </div>
    `;
  }

  async function doJoin() {
    const houseId = $("#join-house").value.trim();
    const token = $("#join-token").value.trim();
    const name = $("#join-nick").value.trim();
    if (!houseId || !token || !name) return toast("请填写完整");

    try {
      const data = await api("/houses/" + houseId + "/join", {
        method: "POST",
        body: { token, name },
      });

      save(KEY.HOUSE, data.houseId);
      save(KEY.MEMBER_TOKEN, data.memberToken);
      save(KEY.NICK, name);
      save(KEY.HOUSE_NAME, data.houseName);
      state.houseId = data.houseId;
      state.memberToken = data.memberToken;
      state.nickname = name;
      state.houseName = data.houseName;
      enterMain();
      toast("加入成功");
    } catch (e) {
      toast(e.message);
    }
  }

  // ---------- 主清单 ----------
  async function enterMain() {
    state.view = "main";
    await refresh();
    startPolling();
  }

  async function refresh() {
    try {
      const [cats, items] = await Promise.all([
        api("/houses/" + state.houseId + "/categories"),
        api("/houses/" + state.houseId + "/items"),
      ]);
      state.categories = cats;
      state.items = items;
      state.lastSync = new Date().toISOString();
      save(KEY.LAST_SYNC, state.lastSync);
      renderMain();
    } catch (e) {
      toast(e.message);
    }
  }

  function startPolling() {
    if (state.polling) clearInterval(state.polling);
    state.polling = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearInterval(state.polling);
      else {
        state.polling = setInterval(refresh, 5000);
        refresh();
      }
    });
  }

  function renderMain() {
    const filtered = state.items.filter(item => {
      if (state.activeCategory !== "all" && item.category !== state.activeCategory) return false;
      if (state.search && !item.name.toLowerCase().includes(state.search.toLowerCase())) return false;
      return true;
    });

    const pendingCount = filtered.filter(i => !i.done).length;
    const doneCount = filtered.filter(i => i.done).length;
    const total = state.items.length;
    const doneTotal = state.items.filter(i => i.done).length;

    // 按分类分组（只显示有物品的分类）
    const grouped = {};
    for (const item of filtered) {
      if (!item.done) {
        const cat = state.categories.find(c => c.id === item.category) || { id: item.category, name: item.category || '其他', emoji: '📦' };
        if (!grouped[cat.id]) grouped[cat.id] = { cat, items: [] };
        grouped[cat.id].items.push(item);
      }
    }

    // 已完成的放最后
    const doneItems = filtered.filter(i => i.done);

    // 只渲染物品列表部分（静态外壳保持不变，避免输入框/下拉框被重置）
    const listHtml = `
        ${Object.keys(grouped).length > 0 ? `
          ${Object.values(grouped).map(({ cat, items }) => `
            <div class="section">
              <div class="section-header">
                <span>${cat.emoji} ${escapeHtml(cat.name)}</span>
                <span class="section-count">${items.length} 项</span>
              </div>
              <div class="item-list">
                ${items.map(item => renderItem(item)).join("")}
              </div>
            </div>
          `).join("")}
        ` : ''}

        ${doneItems.length > 0 ? `
          <div class="section">
            <div class="section-header">
              <span>✅ 已完成</span>
              <span class="section-count">${doneItems.length} 项</span>
            </div>
            <div class="item-list">
              ${doneItems.map(item => renderItem(item)).join("")}
            </div>
          </div>
        ` : ''}

        ${filtered.length === 0 ? `
          <div class="empty">
            <div class="empty-icon">📝</div>
            <div class="empty-title">清单空空如也</div>
            <div class="empty-desc">上面的输入框添加第一个物品吧</div>
          </div>
        ` : ''}
    `;

    // 首次渲染：构建完整外壳（含静态输入区）
    if (!shellRendered) {
      shellRendered = true;
      app().innerHTML = `
        <div class="app">
          <div class="header">
            <div class="header-title">
              🛒 <span>${escapeHtml(state.houseName || "购物清单")}</span>
            </div>
            <div class="header-actions">
              <button class="icon-btn" data-action="modal-invite" title="邀请">👥</button>
              <button class="icon-btn" data-action="modal-settings" title="设置">⚙️</button>
            </div>
          </div>

          <div class="search">
            <span class="search-icon">🔍</span>
            <input type="text" id="search-input" placeholder="搜索物品" value="${escapeAttr(state.search)}">
          </div>

          <div class="categories">
            <button class="chip ${state.activeCategory === 'all' ? 'active' : ''}" data-action="filter" data-cat="all">
              全部 ${pendingCount + doneTotal}
            </button>
            ${state.categories.map(c => `
              <button class="chip ${state.activeCategory === c.id ? 'active' : ''}" data-action="filter" data-cat="${c.id}">
                ${c.emoji} ${escapeHtml(c.name)}
              </button>
            `).join("")}
          </div>

          <div class="add-item">
            <div class="add-row">
              <input class="add-input" id="add-name" type="text" placeholder="添加物品，如：牛奶 2L">
              <select class="add-category" id="add-category">
                ${state.categories.map(c => `<option value="${c.id}">${c.emoji} ${escapeHtml(c.name)}</option>`).join("")}
              </select>
              <button class="add-btn" data-action="do-add">+</button>
            </div>
          </div>

          <div id="item-lists">${listHtml}</div>

          <div class="footer-actions">
            ${doneTotal > 0 ? `
              <button class="btn btn-secondary btn-sm" data-action="clear-done">
                🧹 清空已完成 (${doneTotal})
              </button>
            ` : ''}
            ${total > 0 ? `
              <button class="btn btn-secondary btn-sm" data-action="modal-history">
                📜 历史
              </button>
            ` : ''}
            <button class="btn btn-secondary btn-sm" data-action="logout" title="退出">
              🚪
            </button>
          </div>
        </div>
        ${renderModal()}
      `;

      // 绑定搜索（只更新列表，不重建外壳）
      const searchInput = $("#search-input");
      if (searchInput) {
        searchInput.addEventListener("input", e => {
          state.search = e.target.value;
          renderItemListOnly();
        });
      }
    } else {
      // 轮询刷新：只更新物品列表，保留输入框/下拉框状态
      const listContainer = $("#item-lists");
      if (listContainer) listContainer.innerHTML = listHtml;
    }
  }

  // 搜索时只重绘列表（不触碰输入框/下拉框）
  function renderItemListOnly() {
    const listContainer = $("#item-lists");
    if (!listContainer) return;
    const filtered = state.items.filter(item => {
      if (state.activeCategory !== "all" && item.category !== state.activeCategory) return false;
      if (state.search && !item.name.toLowerCase().includes(state.search.toLowerCase())) return false;
      return true;
    });
    const doneItems = filtered.filter(i => i.done);
    const grouped = {};
    for (const item of filtered) {
      if (!item.done) {
        const cat = state.categories.find(c => c.id === item.category) || { id: item.category, name: item.category || '其他', emoji: '📦' };
        if (!grouped[cat.id]) grouped[cat.id] = { cat, items: [] };
        grouped[cat.id].items.push(item);
      }
    }
    listContainer.innerHTML = `
        ${Object.keys(grouped).length > 0 ? `
          ${Object.values(grouped).map(({ cat, items }) => `
            <div class="section">
              <div class="section-header">
                <span>${cat.emoji} ${escapeHtml(cat.name)}</span>
                <span class="section-count">${items.length} 项</span>
              </div>
              <div class="item-list">
                ${items.map(item => renderItem(item)).join("")}
              </div>
            </div>
          `).join("")}
        ` : ''}
        ${doneItems.length > 0 ? `
          <div class="section">
            <div class="section-header">
              <span>✅ 已完成</span>
              <span class="section-count">${doneItems.length} 项</span>
            </div>
            <div class="item-list">
              ${doneItems.map(item => renderItem(item)).join("")}
            </div>
          </div>
        ` : ''}
        ${filtered.length === 0 ? `
          <div class="empty">
            <div class="empty-icon">📝</div>
            <div class="empty-title">清单空空如也</div>
            <div class="empty-desc">上面的输入框添加第一个物品吧</div>
          </div>
        ` : ''}
    `;
  }

  function renderItem(item) {
    return `
      <div class="item ${item.done ? 'done' : ''}" data-id="${item.id}">
        <div class="item-check ${item.done ? 'checked' : ''}" data-action="toggle" data-id="${item.id}">
          ${item.done ? '✓' : ''}
        </div>
        <div class="item-body">
          <div class="item-name">${escapeHtml(item.name)}</div>
          <div class="item-meta">
            ${item.qty && item.qty !== '1' ? `<span>× ${escapeHtml(item.qty)}</span>` : ''}
            ${item.note ? `<span class="item-note">💡 ${escapeHtml(item.note)}</span>` : ''}
            ${item.addedBy ? `<span>· ${escapeHtml(item.addedBy)}</span>` : ''}
            <span>· ${timeAgo(item.updated_at)}</span>
          </div>
        </div>
        <div class="item-actions">
          <button class="item-del" data-action="edit" data-id="${item.id}" title="编辑">✎</button>
          <button class="item-del" data-action="delete" data-id="${item.id}" title="删除">🗑</button>
        </div>
      </div>
    `;
  }

  // ---------- 操作 ----------
  async function doAdd() {
    const name = $("#add-name").value.trim();
    const category = $("#add-category").value;
    if (!name) return;

    try {
      await api("/houses/" + state.houseId + "/items", {
        method: "POST",
        body: { name, category, addedBy: state.nickname },
      });
      toast("已添加");
      refresh();
    } catch (e) {
      toast(e.message);
    }
  }

  async function toggleItem(id) {
    const item = state.items.find(i => i.id === id);
    if (!item) return;
    try {
      await api("/houses/" + state.houseId + "/items/" + id, {
        method: "PATCH",
        body: { done: !item.done, actor: state.nickname },
      });
      refresh();
    } catch (e) {
      toast(e.message);
    }
  }

  async function deleteItem(id) {
    if (!confirm("确定删除？")) return;
    try {
      await api("/houses/" + state.houseId + "/items/" + id, {
        method: "DELETE",
      });
      refresh();
    } catch (e) {
      toast(e.message);
    }
  }

  function editItem(id) {
    const item = state.items.find(i => i.id === id);
    if (!item) return;
    showModal("edit", `
      <div class="form-group">
        <label class="form-label">物品名</label>
        <input id="edit-name" type="text" value="${escapeAttr(item.name)}" maxlength="50">
      </div>
      <div class="form-group">
        <label class="form-label">分类</label>
        <select id="edit-category">
          ${state.categories.map(c => `<option value="${c.id}" ${c.id === item.category ? "selected" : ""}>${c.emoji} ${escapeHtml(c.name)}</option>`).join("")}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">数量</label>
        <input id="edit-qty" type="text" value="${escapeAttr(item.qty || "1")}" placeholder="1 / 2L / 半斤">
      </div>
      <div class="form-group">
        <label class="form-label">备注</label>
        <input id="edit-note" type="text" value="${escapeAttr(item.note || "")}" placeholder="如：要进口的">
      </div>
      <button class="btn btn-primary btn-block" data-action="save-edit" data-id="${id}">保存</button>
    `);
  }

  async function saveEdit(id) {
    try {
      await api("/houses/" + state.houseId + "/items/" + id, {
        method: "PATCH",
        body: {
          name: $("#edit-name").value.trim(),
          category: $("#edit-category").value,
          qty: $("#edit-qty").value.trim(),
          note: $("#edit-note").value.trim(),
        },
      });
      hideModal();
      refresh();
    } catch (e) {
      toast(e.message);
    }
  }

  async function clearDone() {
    if (!confirm("清空所有已完成的项目？")) return;
    try {
      const { deleted } = await api("/houses/" + state.houseId + "/clear-done", {
        method: "POST",
      });
      toast("已清空 " + deleted + " 项");
      refresh();
    } catch (e) {
      toast(e.message);
    }
  }

  async function logout() {
    if (!confirm("退出当前家庭？清单会保留在服务器上。")) return;
    clearAll();
    location.reload();
  }

  // ---------- 弹窗 ----------
  async function showInvite() {
    try {
      const members = await api("/houses/" + state.houseId + "/members");
      const link = location.origin + location.pathname + "#" + state.houseId + "?" + "token=" + state.houseToken;

      showModal("invite", `
        <div style="font-size:14px;color:var(--text-muted);margin-bottom:8px">
          邀请家人加入"${escapeHtml(state.houseName)}"
        </div>
        <div class="form-group">
          <label class="form-label">家庭 ID</label>
          <input type="text" value="${state.houseId}" readonly style="font-family:monospace">
        </div>
        <div class="form-group">
          <label class="form-label">邀请码</label>
          <input type="text" value="${state.houseToken}" readonly style="font-family:monospace">
        </div>
        <div class="form-group">
          <label class="form-label">或发送邀请链接</label>
          <div class="invite-link">${escapeHtml(link)}</div>
          <button class="btn btn-secondary btn-sm btn-block" data-action="copy-link" data-link="${escapeAttr(link)}">
            📋 复制邀请链接
          </button>
        </div>
        <hr style="border:none;border-top:1px solid var(--border);margin:16px 0">
        <div style="font-size:13px;color:var(--text-muted);margin-bottom:8px">
          已加入的家人：
        </div>
        ${members.map(m => `
          <div style="padding:8px 0;font-size:14px">
            🧑 ${escapeHtml(m.name)} <span style="color:var(--text-light);font-size:12px;margin-left:8px">${timeAgo(m.joined_at)}</span>
          </div>
        `).join("")}
        <hr style="border:none;border-top:1px solid var(--border);margin:16px 0">
        <button class="btn btn-secondary btn-block" data-action="reset-token" style="color:var(--danger)">
          🔒 重置邀请码（旧码失效）
        </button>
      `);
    } catch (e) {
      toast(e.message);
    }
  }

  async function resetToken() {
    if (!confirm("重置邀请码后，之前发的链接都会失效。继续？")) return;
    try {
      const { newToken } = await api("/houses/" + state.houseId + "/reset-token", {
        method: "POST",
        body: { token: state.houseToken },
      });
      state.houseToken = newToken;
      save(KEY.HOUSE_TOKEN, newToken);
      toast("已重置");
      showInvite();
    } catch (e) {
      toast(e.message);
    }
  }

  function copyLink() {
    const link = document.querySelector("[data-action='copy-link']").dataset.link;
    navigator.clipboard.writeText(link).then(
      () => toast("已复制"),
      () => {
        // fallback
        const ta = document.createElement("textarea");
        ta.value = link;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); toast("已复制"); } catch (e) { toast("复制失败，请手动复制"); }
        ta.remove();
      }
    );
  }

  async function showHistory() {
    try {
      const logs = await api("/houses/" + state.houseId + "/history?limit=50");
      showModal("history", `
        ${logs.map(l => {
          const detail = l.detail ? JSON.parse(l.detail) : {};
          const text = logText(l.action, detail);
          return `
            <div class="log-item">
              <span class="log-time">${timeAgo(l.at)}</span>
              ${l.actor ? `<span class="log-actor">${escapeHtml(l.actor)}</span>` : ""}
              ${text}
            </div>
          `;
        }).join("") || '<div class="empty"><div class="empty-desc">暂无记录</div></div>'}
      `);
    } catch (e) {
      toast(e.message);
    }
  }

  function logText(action, detail) {
    switch (action) {
      case "add": return `添加了 <b>${escapeHtml(detail.name || "")}</b>`;
      case "delete": return `删除了 <b>${escapeHtml(detail.name || "")}</b>`;
      case "done": return `勾选了 <b>${escapeHtml(detail.name || "")}</b>`;
      case "undone": return `取消了 <b>${escapeHtml(detail.name || "")}</b>`;
      case "clear_done": return `清空了 ${detail.count || 0} 个已完成项`;
      case "join": return `加入了家庭`;
      case "create": return `创建了家庭`;
      default: return action;
    }
  }

  function showSettings() {
    showModal("settings", `
      <div style="margin-bottom:16px">
        <div style="font-size:14px;color:var(--text-muted);margin-bottom:4px">家庭名称</div>
        <div style="font-size:16px;font-weight:600">${escapeHtml(state.houseName)}</div>
      </div>
      <div style="margin-bottom:16px">
        <div style="font-size:14px;color:var(--text-muted);margin-bottom:4px">你的昵称</div>
        <div style="font-size:16px;font-weight:600">${escapeHtml(state.nickname)}</div>
      </div>
      <div style="margin-bottom:16px">
        <div style="font-size:14px;color:var(--text-muted);margin-bottom:4px">房间 ID</div>
        <div style="font-size:14px;font-family:monospace">${state.houseId}</div>
      </div>
      <hr style="border:none;border-top:1px solid var(--border);margin:16px 0">
      <div style="font-size:12px;color:var(--text-light);margin-bottom:16px;line-height:1.6">
        数据存储在你的 Cloudflare Worker 上，免费额度足够一个家庭使用多年。
      </div>
      <button class="btn btn-secondary btn-block" data-action="logout" style="color:var(--danger)">
        🚪 退出
      </button>
    `);
  }

  function showModal(type, body) {
    state.modal = { type, body };
    const modalEl = document.createElement("div");
    modalEl.className = "modal";
    modalEl.id = "modal";
    modalEl.innerHTML = `
      <div class="modal-content">
        <div class="modal-close" data-action="close-modal">✕</div>
        ${body}
      </div>
    `;
    document.body.appendChild(modalEl);
    // 点空白关闭
    modalEl.addEventListener("click", e => {
      if (e.target === modalEl) hideModal();
    });
  }

  function hideModal() {
    const el = $("#modal");
    if (el) el.remove();
    state.modal = null;
  }

  function renderModal() {
    return state.modal ? `
      <div class="modal">
        <div class="modal-content">
          <div class="modal-close" data-action="close-modal">✕</div>
          ${state.modal.body}
        </div>
      </div>
    ` : "";
  }

  // ---------- 事件委托 ----------
  document.addEventListener("click", e => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    switch (action) {
      case "go-create": showCreate(); break;
      case "go-join": showJoin(); break;
      case "do-create": doCreate(); break;
      case "do-join": doJoin(); break;
      case "do-add": doAdd(); break;
      case "toggle": toggleItem(btn.dataset.id); break;
      case "edit": editItem(btn.dataset.id); break;
      case "delete": deleteItem(btn.dataset.id); break;
      case "clear-done": clearDone(); break;
      case "logout": logout(); break;
      case "modal-invite": showInvite(); break;
      case "modal-history": showHistory(); break;
      case "modal-settings": showSettings(); break;
      case "reset-token": resetToken(); break;
      case "copy-link": copyLink(); break;
      case "close-modal": hideModal(); break;
      case "save-edit": saveEdit(btn.dataset.id); break;
      case "filter":
        state.activeCategory = btn.dataset.cat;
        // 更新 chip 高亮（不重建外壳）
        document.querySelectorAll(".categories .chip").forEach(ch => {
          ch.classList.toggle("active", ch.dataset.cat === state.activeCategory);
        });
        renderItemListOnly();
        break;
    }
  });

  // 添加项回车提交
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    if (e.target.id === "add-name") doAdd();
    if (e.target.id === "create-name" || e.target.id === "create-nick") doCreate();
    if (e.target.id === "join-house" || e.target.id === "join-token" || e.target.id === "join-nick") doJoin();
  });

  // ---------- 邀请链接路由（#hash） ----------
  function checkInviteLink() {
    const hash = location.hash;
    if (!hash.startsWith("#")) return;
    // 格式: #houseId?token=xxx
    const match = hash.match(/^#([^?]+)(?:\?(.*))?$/);
    if (!match) return;
    const houseId = match[1];
    const params = new URLSearchParams(match[2] || "");
    const token = params.get("token");
    if (!houseId || !token) return;

    // 如果没有登录
    if (!state.houseId) {
      showJoin();
      // 自动填充
      setTimeout(() => {
        const h = $("#join-house");
        const t = $("#join-token");
        if (h) h.value = houseId;
        if (t) t.value = token;
        const n = $("#join-nick");
        if (n) n.focus();
      }, 50);
    }
    // 清除 hash
    history.replaceState(null, "", location.pathname);
  }

  // ---------- 工具 ----------
  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  function escapeAttr(s) {
    return escapeHtml(s);
  }

  // ---------- 启动 ----------
  checkInviteLink();
  init();

})();
