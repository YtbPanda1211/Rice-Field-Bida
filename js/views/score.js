/* Rice Field Bida — Chấm điểm QR view */
(function () {
  "use strict";
  const { money, fmtTime, toast, modal, confirmDialog, escapeHtml, genQR } = window.RFU;

  function qrUrl(sessionId) {
    return window.location.origin + window.location.pathname + "#/qr/" + sessionId;
  }

  function activeTables() {
    return RFDB.getTables().filter((t) => t.status === "open" || (t.sessionId && RFDB.getSession(t.sessionId)));
  }

  function sessionCard(s) {
    const table = RFDB.getTable(s.tableId);
    const scores = RFDB.playerScores(s);
    const players = scores.length ? scores : [];
    const entries = s.entries.slice().reverse().map((e) => `
      <div class="entry">
        <span class="e-ts">${fmtTime(e.ts)}</span>
        <span class="e-player">${escapeHtml(e.player)}</span>
        <span class="e-delta ${e.delta > 0 ? "plus" : "minus"}">${e.delta > 0 ? "+" : ""}${e.delta}</span>
        ${s.status === "open" ? `<button class="e-undo" data-undo="${e.id}">hoàn tác</button>` : `<span class="muted" style="font-size:11px">đã khóa</span>`}
      </div>`).join("") || `<div class="sb-empty" style="padding:10px 4px">Chưa có lượt nào.</div>`;

    return `
      <div class="card card-pad session-card" data-session="${s.id}">
        <div class="session-head">
          <div class="sh-left">
            <div class="session-name">${escapeHtml(table ? table.name : s.tableId)}</div>
            <div class="session-meta">Phiên ${escapeHtml(s.id)} · ván ${s.round} · ${escapeHtml(s.mode)}</div>
          </div>
          <span class="badge ${s.status === "open" ? "badge-open" : "badge-closed"}">${s.status === "open" ? "Đang ghi điểm" : "Đã khóa"}</span>
        </div>

        ${s.status === "locked" ? `<div class="lock-banner">🔒 Phiên đã khóa sau khi chốt bill — khách sau không ghi đè được lịch sử</div>` : ""}

        <div class="session-grid">
          <div>
            <div class="score-input">
              <div class="si-title">CỘNG / TRỪ ĐIỂM</div>
              <div class="si-row">
                <select data-name-sel="${s.id}">
                  ${s.entries.map((e) => `<option>${escapeHtml(e.player)}</option>`)
                    .filter((v, i, a) => a.findIndex((x) => x === v) === i).join("") || "<option value=''>— Nhập tên —</option>"}
                </select>
                <input data-name-input="${s.id}" placeholder="Tên" style="max-width:130px">
                <input data-pts="${s.id}" type="number" value="1" style="max-width:64px" title="Điểm ±">
              </div>
              <div class="score-btns">
                <button class="plus" data-addscore="${s.id}" data-delta="1">＋ Cộng điểm</button>
                <button class="minus" data-addscore="${s.id}" data-delta="-1">－ Trừ điểm</button>
              </div>
            </div>

            <div class="tool-row" style="margin-top:10px">
              <button class="btn btn-sm" data-mode="${s.id}">🔀 Chế độ</button>
              ${s.status === "open"
                ? `<button class="btn btn-sm" data-reset="${s.id}">🔄 Reset ván</button>
                   <button class="btn btn-sm" data-rename="${s.id}">✏ Đổi tên</button>`
                : `<button class="btn btn-sm" data-unlock="${s.id}">🔓 Mở khóa</button>`}
            </div>
          </div>

          <div>
            <div class="sb-title">BẢNG DIỆN TÍCH</div>
            <div class="scoreboard">
              ${players.length ? players.map((p, i) => `
                <div class="player-row ${i === 0 ? "lead" : ""}">
                  <span class="player-rank">#${i + 1}</span>
                  <span class="player-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span>
                  <span class="player-score">${p.score > 0 ? "+" : ""}${p.score}</span>
                </div>`).join("") : `<div class="sb-empty">Chưa có điểm — dùng khung “Cộng / Trừ điểm” bên trái.</div>`}
            </div>
          </div>
        </div>

        <div class="history-box">
          <div class="history-head">LỊCH SỬ TỪNG LƯỢT (${s.entries.length}) — tra cứu khi tranh cãi</div>
          <div class="entry-list">${entries}</div>
        </div>
      </div>`;
  }

  window.RFViewScore = {
    render(el) {
      const sessions = activeTables()
        .map((t) => RFDB.getSession(t.sessionId))
        .filter((s) => s);
      el.innerHTML = `
        <div class="score-layout">
          <div class="card card-pad qr-card">
            <div class="qr-title">MÃ QR CHẤM ĐIỂM</div>
            <p class="qr-hint">Dán QR lên bàn. Khách quét → chọn tên → cộng/trừ điểm trên điện thoại. Chốt bill xong phiên tự khóa.</p>
            <select id="score-table-sel">
              ${activeTables().map((t) => `<option value="${t.id}">${t.name}</option>`).join("")}
            </select>
            <div class="qr-frame"><canvas id="qr-canvas"></canvas></div>
            <div class="qr-url" id="qr-url"></div>
            <div class="qr-actions">
              <button class="btn btn-sm" id="qr-copy">📋 Sao chép</button>
              <button class="btn btn-sm" id="qr-open">↗ Mở</button>
            </div>
          </div>
          <div id="sessions-area">
            ${sessions.map(sessionCard).join("") || `<div class="card card-pad session-card"><div class="sb-empty">Chưa có phiên chấm điểm — mở bàn tại màn hình “Sân bida” để tạo phiên QR.</div></div>`}
          </div>
        </div>`;

      function drawQR() {
        const sel = el.querySelector("#score-table-sel");
        if (!sel || !sel.value) return;
        const t = RFDB.getTable(sel.value);
        const s = t && t.sessionId ? RFDB.getSession(t.sessionId) : null;
        const urlEl = el.querySelector("#qr-url");
        const frame = el.querySelector(".qr-frame");
        if (!s) {
          frame.innerHTML = `<div class="sb-empty">Bàn này chưa có phiên QR</div>`;
          urlEl.textContent = "";
          return;
        }
        frame.innerHTML = "";
        const canvas = document.createElement("canvas");
        frame.appendChild(canvas);
        genQR(canvas, qrUrl(s.id), 190);
        urlEl.textContent = qrUrl(s.id);
      }
      drawQR();
      el.querySelector("#score-table-sel").onchange = () => { drawQR(); };
      el.querySelector("#qr-copy").onclick = () => {
        const url = el.querySelector("#qr-url").textContent;
        if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Đã sao chép địa chỉ QR", "success"));
        else toast("Môi trường không hỗ trợ clipboard — dùng “Mở” để mở trên điện thoại", "warn");
      };
      el.querySelector("#qr-open").onclick = () => window.open(el.querySelector("#qr-url").textContent, "_blank");

      el.querySelector("#sessions-area").addEventListener("click", (ev) => {
        const sCard = ev.target.closest("[data-session]");
        const s = sCard && RFDB.getSession(sCard.dataset.session);
        if (!s) return;
        const actor = "khách-qr";
        try {
          const addBtn = ev.target.closest("[data-addscore]");
          if (addBtn) {
            const delta = parseInt(addBtn.dataset.delta, 10);
            const selEl = el.querySelector(`[data-name-sel="${s.id}"]`);
            const inp = el.querySelector(`[data-name-input="${s.id}"]`);
            let name = (selEl && selEl.value) || "";
            if (inp && inp.value.trim()) name = inp.value.trim();
            if (!name && selEl) {
              const opt = selEl.options[selEl.selectedIndex];
              name = opt ? opt.textContent : "";
            }
            const pts = parseInt((el.querySelector(`[data-pts="${s.id}"]`) || {}).value || "1", 10) * delta;
            RFDB.addScore(s.id, name, pts, actor);
            toast(`${delta > 0 ? "Cộng" : "Trừ"} ${pts} điểm — ${name}`, "success");
            window.RFAPP.render();
          }
          const undo = ev.target.closest("[data-undo]");
          if (undo) {
            RFDB.undoScore(s.id, undo.dataset.undo, actor);
            toast("Đã hoàn tác 1 chạm", "success");
            window.RFAPP.render();
          }
          const mode = ev.target.closest("[data-mode]");
          if (mode) {
            modal({
              title: "Chế độ bàn",
              body: `<label class="field">Chế độ thi đấu</label>
                <select id="mode-sel"><option value="pool">Pool</option><option value="libre">Libre</option><option value="carom">Carom</option></select>`,
              footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="mode-ok">Áp dụng</button>`,
              onMount: (m, c) => {
                m.querySelector("#mode-sel").value = s.mode;
                m.querySelector("#mode-ok").onclick = () => { RFDB.setSessionMode(s.id, m.querySelector("#mode-sel").value, actor); toast("Đã đổi chế độ", "success"); c(); window.RFAPP.render(); };
              },
            });
          }
          const reset = ev.target.closest("[data-reset]");
          if (reset) {
            confirmDialog("Reset ván", "Xóa toàn bộ điểm và lên ván mới? Lịch sử lượt cũ vẫn lưu trong audit.", () => {
              RFDB.resetSession(s.id, actor, "Reset ván từ giao diện");
              toast("Đã reset ván mới", "success");
              window.RFAPP.render();
            }, "Reset");
          }
          const rename = ev.target.closest("[data-rename]");
          if (rename) {
            const names = RFDB.playerScores(s).map((p) => p.name);
            modal({
              title: "Đổi tên người chơi",
              body: names.length
                ? `<label class="field">Người chơi</label><select id="rn-who">${names.map((n) => `<option>${escapeHtml(n)}</option>`).join("")}</select>
                   <label class="field">Tên mới</label><input id="rn-new">`
                : `<label class="field">Tên</label><input id="rn-new">`,
              footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="rn-ok">Đổi tên</button>`,
              onMount: (m, c) => m.querySelector("#rn-ok").onclick = () => {
                const newName = m.querySelector("#rn-new").value.trim();
                if (!newName) { toast("Nhập tên mới", "error"); return; }
                const who = m.querySelector("#rn-who");
                if (who) {
                  s.entries.forEach((e) => { if (e.player === who.value) e.player = newName; });
                } else {
                  s.entries.push({ id: "E" + Date.now(), ts: Date.now(), player: newName, delta: 0, note: "Đổi tên" });
                }
                RFDB.persist();
                toast("Đã đổi tên người chơi", "success");
                c(); window.RFAPP.render();
              },
            });
          }
          const unlock = ev.target.closest("[data-unlock]");
          if (unlock) {
            confirmDialog("Mở khóa phiên", "Mở khóa để ghi điểm tiếp? Thao tác ghi vào audit trail với lý do.", () => {
              modal({
                title: "Mở khóa phiên — lý do bắt buộc",
                body: `<label class="field">Lý do</label><input id="unlock-reason" placeholder="VD: chốt nhầm, bàn chưa xong…">`,
                footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="unlock-ok">Mở khóa</button>`,
                onMount: (m, c2) => m.querySelector("#unlock-ok").onclick = () => {
                  const reason = m.querySelector("#unlock-reason").value.trim();
                  if (!reason) { toast("Ghi lý do", "error"); return; }
                  s.status = "open";
                  s.lockedAt = null;
                  window.RFDB.persist();
                  window.RFAPP.render();
                  toast("Đã mở khóa phiên (đã ghi lý do vào audit)", "success");
                  c2();
                },
              });
            }, "Mở khóa");
          }
        } catch (e) { toast(e.message, "error"); }
      });
    },

    /* Route cho trang quét QR (khách dùng điện thoại) */
    renderQR(el, sessionId) {
      const s = RFDB.getSession(sessionId);
      if (!s) {
        el.innerHTML = `<div class="guest-wrap">
          <div class="card card-pad guest-card" style="text-align:center">
            <div style="font-size:44px">⛔</div>
            <h2>Phiên không tồn tại</h2>
            <p class="muted">Mã QR có thể đã hết hạn hoặc bàn đã được reset. Vui lòng quét lại QR mới tại bàn.</p>
            <button class="btn btn-primary" onclick="location.hash='#/score'">Về trang quản lý</button>
          </div></div>`;
        return;
      }
      const table = RFDB.getTable(s.tableId);
      const scores = RFDB.playerScores(s);
      const entries = s.entries.slice().reverse().slice(0, 40);
      el.innerHTML = `
        <div class="guest-wrap">
          <div class="card card-pad guest-card">
            <div class="guest-head">
              <div class="gh-brand">RICE FIELD BIDA</div>
              <div class="gh-table">🎱 ${escapeHtml(table ? table.name : s.tableId)}</div>
              <div class="gh-meta">Phiên ${escapeHtml(s.id)} · Ván ${s.round} · ${escapeHtml(s.mode)}</div>
              ${s.status === "locked" ? `<div class="lock-banner" style="margin-top:12px">🔒 Phiên đã khóa sau khi chốt bill</div>` : ""}
            </div>

            ${s.status === "open" ? `
              <div class="guest-form">
                <label class="field" style="margin-top:0">Tên người chơi</label>
                <input id="q-name" placeholder="Chọn/nhập tên của bạn" list="q-names">
                <datalist id="q-names">${scores.map((p) => `<option value="${escapeHtml(p.name)}">`).join("")}</datalist>
                <label class="field">Điểm (±)</label>
                <input id="q-pts" type="number" value="1">
                <div class="score-btns">
                  <button class="plus" id="q-plus">＋ Cộng điểm</button>
                  <button class="minus" id="q-minus">－ Trừ điểm</button>
                </div>
              </div>` : ""}

            <div>
              <div class="sb-title">BẢNG DIỆN TÍCH</div>
              <div class="scoreboard">
                ${scores.length ? scores.map((p, i) => `
                  <div class="player-row ${i === 0 ? "lead" : ""}">
                    <span class="player-rank">#${i + 1}</span>
                    <span class="player-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span>
                    <span class="player-score">${p.score > 0 ? "+" : ""}${p.score}</span>
                  </div>`).join("") : `<div class="sb-empty">Chưa có điểm.</div>`}
              </div>
            </div>

            ${entries.length ? `
              <div class="history-box">
                <div class="history-head">LỊCH SỬ LUÔT (${s.entries.length})</div>
                <div class="entry-list">${entries.map((e) => `
                  <div class="entry"><span class="e-ts">${fmtTime(e.ts)}</span><span class="e-player">${escapeHtml(e.player)}</span>
                  <span class="e-delta ${e.delta > 0 ? "plus" : "minus"}">${e.delta > 0 ? "+" : ""}${e.delta}</span></div>`).join("")}</div>
              </div>` : ""}

            <p class="guest-foot">Rice Field Bida · Mọi thao tác được lưu lịch sử, chống sửa lén.</p>
          </div>
        </div>`;

      const add = (delta) => {
        try {
          const name = el.querySelector("#q-name").value.trim();
          const pts = parseInt(el.querySelector("#q-pts").value || "1", 10) * delta;
          if (!name) { toast("Chọn tên người chơi trước", "error"); return; }
          RFDB.addScore(s.id, name, pts, "khách-qr");
          toast(`${delta > 0 ? "Cộng" : "Trừ"} ${pts} điểm — ${name}`, "success");
          window.RFAPP.render();
        } catch (e) { toast(e.message, "error"); }
      };
      if (s.status === "open") {
        el.querySelector("#q-plus").onclick = () => add(1);
        el.querySelector("#q-minus").onclick = () => add(-1);
      }
    },
  };
})();
