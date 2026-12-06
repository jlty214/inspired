// 存档：把生成结果留在手机本地（IndexedDB），可以查看、删除。
(function () {
  "use strict";

  const KEY = "mirror.archive.v1";
  const MAX_ITEMS = 200;
  const TYPE_LABEL = { analyze: "人物手记", body: "身形手记", erotic: "黄文" };

  function readAll() {
    try {
      const raw = localStorage.getItem(KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function writeAll(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function put(entry) {
    try {
      const list = readAll();
      list.unshift(entry);
      writeAll(list.slice(0, MAX_ITEMS));
    } catch (e) {
      console.warn("存档失败", e);
    }
  }

  function remove(id) {
    try {
      writeAll(readAll().filter((x) => x.id !== id));
    } catch (e) {
      console.warn("删除失败", e);
    }
    return Promise.resolve();
  }

  function clearAll() {
    try {
      localStorage.removeItem(KEY);
    } catch (e) {
      console.warn("清空失败", e);
    }
    return Promise.resolve();
  }

  function listAll() {
    return Promise.resolve(readAll());
  }

  function clean(result) {
    const copy = JSON.parse(JSON.stringify(result));
    delete copy.raw_text;
    return copy;
  }

  function saveAnalyze(result) {
    if (!result) return;
    put({
      id: uid(),
      type: "analyze",
      createdAt: Date.now(),
      title: result.title || "人物视觉手记",
      summary: result.summary || "",
      narrative: result.narrative || "",
      people: result.people || [],
      tags: result.tags || [],
      scene: result.scene || "",
      notes: result.notes || "",
      mode: result.focus || "balanced",
    });
  }

  function saveBody(result) {
    if (!result || !result.sections || !result.sections.length) return;
    put({
      id: uid(),
      type: result.mode === "erotic" ? "erotic" : "body",
      createdAt: Date.now(),
      title: result.title || "身形手记",
      summary: result.summary || "",
      sections: result.sections,
      chars: result.chars || 0,
      mode: result.mode || "editorial",
      plot: result.plot || "",
    });
  }

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(ts) {
    try {
      return new Date(ts).toLocaleString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (e) {
      return "";
    }
  }

  function injectStyle() {
    if (document.getElementById("archive-style")) return;
    const style = document.createElement("style");
    style.id = "archive-style";
    style.textContent = `
      .arc-overlay{position:fixed;inset:0;background:rgba(20,18,14,.5);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:flex-end;justify-content:center}
      .arc-card{width:min(720px,100%);height:min(88dvh,760px);background:#fbf8f1;color:#241f18;border-radius:18px 18px 0 0;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -20px 50px rgba(0,0,0,.3)}
      .arc-head{display:flex;align-items:center;gap:10px;padding:16px 16px 10px;border-bottom:1px solid rgba(36,31,24,.12)}
      .arc-head h3{margin:0;font-size:17px;flex:1}
      .arc-head button{border:1px solid rgba(36,31,24,.18);background:#fff;border-radius:999px;padding:7px 12px;font-size:12px;cursor:pointer}
      .arc-body{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:10px 12px 18px}
      .arc-empty{padding:40px 12px;text-align:center;color:#8a7f6d;font-size:13px;line-height:1.8}
      .arc-item{display:flex;align-items:center;gap:10px;padding:12px 10px;border-radius:12px;border:1px solid rgba(36,31,24,.08);margin-bottom:8px;background:#fff}
      .arc-item:active{background:#f6f1e6}
      .arc-main{flex:1;min-width:0}
      .arc-title{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .arc-meta{font-size:11px;color:#8a7f6d;margin-top:3px;display:flex;gap:8px}
      .arc-badge{display:inline-block;padding:1px 6px;border-radius:6px;background:rgba(180,71,45,.1);color:#b4472d;font-size:10px}
      .arc-del{border:0;background:transparent;color:#b4472d;font-size:12px;padding:8px;cursor:pointer}
      .arc-view{padding:16px;overflow:auto;flex:1;-webkit-overflow-scrolling:touch}
      .arc-view h2{font-size:20px;margin:0 0 6px}
      .arc-view .arc-sub{font-size:12px;color:#8a7f6d;margin-bottom:14px}
      .arc-text{font-size:15px;line-height:1.9;white-space:pre-wrap;word-break:break-word}
      .arc-sec{margin-top:14px}
      .arc-sec h4{font-size:13px;letter-spacing:.08em;color:#6f6553;margin:0 0 6px;text-transform:uppercase}
      .arc-actions{display:flex;gap:8px;padding:12px 16px calc(14px + env(safe-area-inset-bottom));border-top:1px solid rgba(36,31,24,.12);background:#fbf8f1}
      .arc-actions button{flex:1;min-height:44px;border-radius:10px;border:1px solid rgba(36,31,24,.18);background:#fff;font-size:14px;cursor:pointer}
      .arc-actions button.primary{background:#b4472d;color:#fff;border-color:#b4472d}
      .arc-actions button.danger{color:#b4472d;border-color:rgba(180,71,45,.35)}
    `;
    document.head.appendChild(style);
  }

  function closeOverlay(overlay) {
    overlay.remove();
  }

  function detailView(entry, overlay, rerender) {
    const body = overlay.querySelector(".arc-body");
    const isBody = entry.type !== "analyze";
    let html = `<div class="arc-view"><h2>${esc(entry.title)}</h2>`;
    html += `<div class="arc-sub">${TYPE_LABEL[entry.type] || "存档"} · ${fmt(entry.createdAt)}`;
    if (entry.chars) html += ` · ${entry.chars} 字`;
    html += `</div>`;
    if (entry.summary) html += `<p class="arc-text">${esc(entry.summary)}</p>`;
    if (isBody) {
      (entry.sections || []).forEach((sec) => {
        html += `<div class="arc-sec">`;
        if (sec.heading) html += `<h4>${esc(sec.heading)}</h4>`;
        html += `<div class="arc-text">${esc(sec.text)}</div></div>`;
      });
    } else {
      html += `<div class="arc-text" style="margin-top:12px">${esc(entry.narrative)}</div>`;
    }
    html += `</div>`;
    body.innerHTML = html;
    body.scrollTop = 0;
  }

  function openPanel() {
    injectStyle();
    const overlay = document.createElement("div");
    overlay.className = "arc-overlay";
    overlay.innerHTML = `
      <div class="arc-card">
        <div class="arc-head"><h3>存档</h3><button type="button" data-close>关闭</button></div>
        <div class="arc-body"><div class="arc-empty">正在读取…</div></div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector("[data-close]").addEventListener("click", () => closeOverlay(overlay));
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeOverlay(overlay);
    });
    renderList(overlay);
  }

  function renderList(overlay) {
    const body = overlay.querySelector(".arc-body");
    listAll()
      .then((items) => {
        if (!items.length) {
          body.innerHTML =
            '<div class="arc-empty">还没有存档。<br>生成一份人物手记或身形手记后，会自动存到这里。</div>';
          return;
        }
        body.innerHTML =
          items
            .map(
              (it) => `
          <div class="arc-item" data-id="${esc(it.id)}">
            <div class="arc-main">
              <div class="arc-title">${esc(it.title)}</div>
              <div class="arc-meta">
                <span class="arc-badge">${TYPE_LABEL[it.type] || "存档"}</span>
                <span>${fmt(it.createdAt)}</span>
                ${it.chars ? `<span>${it.chars} 字</span>` : ""}
              </div>
            </div>
            <button class="arc-del" type="button" data-del="${esc(it.id)}">删除</button>
          </div>`
            )
            .join("") +
          '<div style="text-align:right;padding:8px 4px"><button type="button" class="arc-del" data-clear style="font-size:12px">清空全部</button></div>';

        body.querySelectorAll(".arc-item").forEach((row) => {
          row.addEventListener("click", (e) => {
            if (e.target.closest("[data-del]")) return;
            const id = row.getAttribute("data-id");
            const entry = items.find((x) => x.id === id);
            if (entry) showDetail(entry, overlay);
          });
        });

        body.querySelectorAll("[data-del]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const id = btn.getAttribute("data-del");
            if (!id) return;
            if (!confirm("删除这条存档？")) return;
            remove(id).then(() => renderList(overlay));
          });
        });

        const clear = body.querySelector("[data-clear]");
        if (clear) {
          clear.addEventListener("click", () => {
            if (!confirm("清空全部存档？无法恢复。")) return;
            clearAll().then(() => renderList(overlay));
          });
        }
      })
      .catch((err) => {
        body.innerHTML = `<div class="arc-empty">存档读取失败：${esc(err && err.message ? err.message : err)}<br>如果用了无痕模式，请关掉再试。</div>`;
      });
  }

  function showDetail(entry, overlay) {
    injectStyle();
    const detail = document.createElement("div");
    detail.className = "arc-overlay";
    detail.style.zIndex = "10001";
    detail.innerHTML = `
      <div class="arc-card">
        <div class="arc-head"><h3>${esc(entry.title)}</h3><button type="button" data-close>返回</button></div>
        <div class="arc-body"></div>
        <div class="arc-actions">
          <button type="button" class="danger" data-del>删除</button>
          <button type="button" class="primary" data-close>关闭</button>
        </div>
      </div>`;
    document.body.appendChild(detail);
    detailView(entry, detail);
    detail.querySelectorAll("[data-close]").forEach((b) =>
      b.addEventListener("click", () => {
        detail.remove();
        renderList(overlay);
      })
    );
    detail.querySelector("[data-del]").addEventListener("click", () => {
      if (!confirm("删除这条存档？")) return;
      remove(entry.id).then(() => {
        detail.remove();
        renderList(overlay);
      });
    });
    detail.addEventListener("click", (e) => {
      if (e.target === detail) {
        detail.remove();
        renderList(overlay);
      }
    });
  }

  function install() {
    const right = document.querySelector(".header-right");
    if (!right || document.getElementById("archiveBtn")) return;
    const btn = document.createElement("button");
    btn.className = "balance-btn";
    btn.id = "archiveBtn";
    btn.type = "button";
    btn.textContent = "存档";
    btn.addEventListener("click", openPanel);
    const settingsBtn = document.getElementById("settingsBtn");
    if (settingsBtn && settingsBtn.parentNode === right) {
      right.insertBefore(btn, settingsBtn);
    } else {
      right.appendChild(btn);
    }
  }

  window.PortraitArchive = {
    saveAnalyze: saveAnalyze,
    saveBody: saveBody,
    open: openPanel,
    list: listAll,
    remove: remove,
    clear: clearAll,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", install);
  } else {
    install();
  }
})();
