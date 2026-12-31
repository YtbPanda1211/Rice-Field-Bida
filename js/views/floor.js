/* Rice Field Bida — Sân bida view (mở/đóng bàn, order, chốt bill, chuyển/gộp/tách) */
(function () {
  "use strict";
  const { money, fmtTime, fmtDuration, clockLabel, toast, modal, confirmDialog, escapeHtml, printBill, billHtml } = window.RFU;

  function tStatus(t) {
    if (t.status === "open") return t.pausedAt ? "pause" : "open";
    if (t.status === "closed") return "closed";
    return "idle";
  }
  const tBadge = { open: ["badge-open", "Đang tính giờ"], pause: ["badge-pause", "Tạm dừng"], closed: ["badge-closed", "Đã chốt"], idle: ["badge-idle", "Trống"] };

  function openTableCard(t) {
    const st = tStatus(t);
    const [cls, label] = tBadge[st];
    const elapsed = RFDB.tableElapsed(t);
    const runningTotal = elapsed.minutes > 0 ? RFDB.computeTableFee(t, elapsed.minutes, RFDB.getConfig()) : 0;
    const typeLabel = { pool: "Pool", carom: "Carom", vip: "VIP phòng riêng" }[t.type] || t.type;
    return `
      <div class="table-card ${st === "pause" ? "paused" : st}" data-id="${t.id}">
        <div class="table-felt">
          <div class="table-status-row">
            <div>
              <div class="table-name">${escapeHtml(t.name)}</div>
              <div class="table-type">${typeLabel} · ${money(t.rate)}/giờ</div>
            </div>
            <span class="badge ${cls}">${label}</span>
          </div>
          <div class="table-clock">${st === "idle" ? "—" : clockLabel(t)}</div>
          ${st === "open" ? `<div class="table-rate">Tiền bàn hiện tại: <b class="gold">${money(runningTotal)}</b></div>` : ""}
          ${st === "pause" ? `<div class="table-rate warn-row">⏸ Đã tạm dừng từ ${fmtTime(t.pausedAt)} — đồng hồ chưa tính</div>` : ""}
        </div>
        <div class="table-bar">
          ${st === "idle" ? `<button class="btn btn-primary btn-sm" data-act="open">🚪 Mở bàn</button>` : ""}
          ${st === "open" ? `
            <button class="btn btn-sm" data-act="pause">⏸ Tạm dừng</button>
            <button class="btn btn-sm" data-act="order">🥤 Đồ uống</button>
            <button class="btn btn-sm" data-act="close">🧾 Chốt bill</button>
            <button class="btn btn-sm btn-ghost" data-act="close-table">🚪 Đóng bàn</button>
          ` : ""}
          ${st === "pause" ? `
            <button class="btn btn-primary btn-sm" data-act="resume">▶ TIẾP TỤC</button>
            <button class="btn btn-sm" data-act="order">🥤 Đồ uống</button>
            <button class="btn btn-sm" data-act="close">🧾 Chốt bill</button>
            <button class="btn btn-sm btn-ghost" data-act="close-table">🚪 Đóng bàn</button>
          ` : ""}
          ${st === "closed" ? `
            <button class="btn btn-sm" data-act="bill">🧾 Xem bill</button>
            <button class="btn btn-sm" data-act="reopen">↩ Mở lại</button>
            <button class="btn btn-sm" data-act="new">🚪 Bàn mới</button>
          ` : ""}
        </div>
      </div>`;
  }

  function openBill(t) {
    return RFDB.getBills().find((b) => b.id === t.billId);
  }

  /* ---------- Đóng bàn: reset về Trống (bill mở sẽ chốt tự động) ---------- */
  function closeTableFlow(t, after) {
    confirmDialog("Đóng bàn",
      `Đóng bàn <b>${escapeHtml(t.name)}</b> và reset về trạng thái <b>Trống</b>?${openBill(t) ? " Bill đang mở sẽ được <b>chốt tự động</b> để giữ doanh thu." : " Bàn sẽ được đóng thẳng."}`,
      () => {
        try {
          const res = RFDB.resetTableToIdle(t.id, RFDB.currentUser().name, "Đóng bàn — reset về Trống");
          const msg = res.bill ? `Đã đóng bàn ${t.name} — bill đã chốt (${money(res.bill.total)}) và bàn về Trống` : `Đã đóng bàn ${t.name} — bàn về Trống`;
          toast(msg, "success");
          if (after) after();
          else window.RFAPP.render();
        } catch (e2) { toast(e2.message, "error"); }
      }, "Đóng bàn");
  }

  /* ---------- Order panel (listener ủy quyền gắn 1 lần, tránh double-fire) ---------- */
  function openOrderPanel(t) {
    let bodyEl, footEl;

    function build() {
      const products = RFDB.getProducts();
      const bill = openBill(t);
      const elapsed = RFDB.tableElapsed(t);
      const tableFee = RFDB.computeTableFee(t, elapsed.minutes, RFDB.getConfig());
      const itemTotal = bill.items.reduce((s, i) => s + i.price * i.qty, 0);
      const surTotal = bill.surcharges.reduce((s, i) => s + i.amount, 0);
      const total = Math.max(0, tableFee + itemTotal + surTotal - bill.discount) + (bill.packageId || 0);

      const chips = products.map((p) => `
        <button class="product-chip ${p.stock <= 0 ? "out" : ""}" data-product="${p.id}">
          <div class="pc-name">${escapeHtml(p.name)}</div>
          <div class="pc-price">${money(p.price)}</div>
          <div class="pc-stock">${p.stock > 5 ? "còn " + p.stock : p.stock > 0 ? "hết gần rồi" : "HẾT HÀNG"}</div>
        </button>`).join("");

      const lines = bill.items.map((i) => `
        <div class="bill-line">
          <div class="bl-name">${escapeHtml(i.name)}
            <span class="qty-ctrl">
              <button data-qty-minus="${i.id}">−</button>
              <span>${i.qty}</span>
              <button data-qty-plus="${i.id}">+</button>
            </span>
          </div>
          <span>${money(i.price * i.qty)}</span>
          <button class="btn btn-sm btn-ghost" data-cancel-item="${i.id}" title="Hủy món">✕</button>
        </div>`).join("") || `<div class="muted" style="padding:8px 0">Chưa gọi món nào. Chạm món bên trái để gọi ngay.</div>`;

      const surRows = bill.surcharges.map((s) => `<div class="bill-line"><span>${escapeHtml(s.label)}</span><span>${money(s.amount)}</span></div>`).join("");

      const pauseBanner = t.pausedAt
        ? `<div class="pause-banner">⏸ Bàn đang <b>tạm dừng</b> — đồng hồ chưa tính. <button class="btn btn-sm btn-primary" data-act-btn="resume">▶ TIẾP TỤC TÍNH GIỜ</button></div>`
        : "";
      bodyEl.innerHTML = `
        ${pauseBanner}
        <div class="order-layout">
          <div>
            <label class="field">MENU — chạm là gọi, cộng thẳng vào bill (tự trừ tồn kho)</label>
            <div class="product-chips">${chips}</div>
            <div class="btn-row" style="margin-top:14px">
              <button class="btn btn-sm" data-act-btn="surcharge">＋ Phụ phí (cơ xịt/bóng/tip…)</button>
              <button class="btn btn-sm" data-act-btn="discount">➖ Giảm giá (phê duyệt)</button>
              <button class="btn btn-sm" data-act-btn="package">🎟 Gói giờ trả trước</button>
              <button class="btn btn-sm" data-act-btn="split">✂ Tách bill</button>
              <button class="btn btn-sm" data-act-btn="transfer">🔁 Chuyển bàn</button>
              <button class="btn btn-sm" data-act-btn="merge">🧩 Gộp bill</button>
            </div>
          </div>
          <div>
            <label class="field">HÓA ĐƠN CỦA BÀN ${escapeHtml(t.name)}</label>
            <div class="bill-box">
              <div class="bill-line"><span>Bắt đầu</span><span>${fmtTime(bill.openTime)}</span></div>
              <div class="bill-line"><span>Đã chơi</span><span>${fmtDuration(elapsed.minutes)}</span></div>
              <div class="bill-line"><span>Tiền bàn</span><span>${money(tableFee)}</span></div>
              ${lines}${surRows}
              ${bill.discount ? `<div class="bill-line"><span>Giảm giá</span><span>− ${money(bill.discount)}</span></div>` : ""}
              ${bill.packageId ? `<div class="bill-line"><span>Gói giờ trả trước</span><span>${money(bill.packageId)}</span></div>` : ""}
              <div class="bill-total">TỔNG HIỆN TẠI<span>${money(total)}</span></div>
              <div class="muted" style="font-size:11px">Chi tiết tổng hợp được chốt khi bấm “Chốt bill”.</div>
            </div>
          </div>
        </div>`;
      footEl.innerHTML = `<button class="btn" data-close>Đóng</button>
        <button class="btn btn-ghost" data-act-btn="close-table">🚪 Đóng bàn</button>
        <button class="btn btn-primary" data-act-btn="close-bill">🧾 CHỐT BILL & THANH TOÁN</button>`;
    }

    function closePanel() {
      const root = document.getElementById("modal-root");
      if (root.classList.contains("open")) { root.classList.remove("open"); root.innerHTML = ""; }
      window.RFAPP.render();
    }

    modal({
      cls: "wide",
      title: `🥤 ${t.name} — Đồ uống & bill`,
      body: `<div class="modal-body-host"></div>`,
      footer: `<div class="modal-foot-host"></div>`,
      onMount: (m, close) => {
        bodyEl = m.querySelector(".modal-body");
        footEl = m.querySelector(".modal-foot");
        build();
        // listener ủy quyền gắn ĐÚNG 1 LẦN cho toàn bộ panel
        m.querySelector(".modal-body").addEventListener("click", (ev) => onBodyClick(ev, t, build, closePanel));
        m.querySelector(".modal-foot").addEventListener("click", (ev) => {
          const act = ev.target.closest("[data-act-btn]");
          if (!act) return;
          if (act.dataset.actBtn === "close-bill") closeBillDialog(t, closePanel);
          if (act.dataset.actBtn === "close-table") closeTableFlow(t, closePanel);
        });
      },
    });
  }

  function onBodyClick(ev, t, build, closePanel) {
    const actor = RFDB.currentUser().name;
    const rebuild = () => build();

    const chip = ev.target.closest("[data-product]");
    if (chip) {
      if (chip.classList.contains("out")) return;
      try {
        RFDB.addOrder(t.id, chip.dataset.product, 1, actor);
        toast(`Đã gọi 1 món → ${t.name} — tồn kho tự trừ`, "success");
        rebuild();
      } catch (e) { toast(e.message, "error"); }
      return;
    }

    const act = ev.target.closest("[data-act-btn]");
    if (act) {
      const a = act.dataset.actBtn;
      if (a === "resume") {
        try {
          RFDB.togglePause(t.id, RFDB.currentUser().name);
          toast("Đã tiếp tục tính giờ tại bàn", "success");
          rebuild();
          window.RFAPP.render();
        } catch (e2) { toast(e2.message, "error"); }
        return;
      }
      if (a === "close-table") {
        closeTableFlow(t, closePanel);
        return;
      }
      if (a === "surcharge") return surchargeDialog(t, rebuild);
      if (a === "discount") return discountDialog(t, rebuild);
      if (a === "package") return packageDialog(t, rebuild);
      if (a === "split") return splitDialog(t, closePanel);
      if (a === "transfer") return transferDialog(t, closePanel);
      if (a === "merge") return mergeDialog(t, closePanel);
    }

    const plus = ev.target.closest("[data-qty-plus]");
    if (plus) {
      const line = openBill(t).items.find((i) => i.id === plus.dataset.qtyPlus);
      if (!line) return;
      try { RFDB.addOrder(t.id, line.productId, 1, actor); rebuild(); } catch (e2) { toast(e2.message, "error"); }
      return;
    }
    const minus = ev.target.closest("[data-qty-minus]");
    if (minus) {
      const line = openBill(t).items.find((i) => i.id === minus.dataset.qtyMinus);
      if (!line) return;
      try { RFDB.cancelItem(t.id, line.id, 1, actor, "Trừ bớt số lượng"); rebuild(); } catch (e2) { toast(e2.message, "error"); }
      return;
    }
    const cancel = ev.target.closest("[data-cancel-item]");
    if (cancel) {
      const line = openBill(t).items.find((i) => i.id === cancel.dataset.cancelItem);
      if (!line) return;
      confirmDialog("Hủy món", `Hủy "${line.name}" và hoàn trả tồn kho?`, () => {
        try { RFDB.cancelItem(t.id, line.id, line.qty, actor, "Hủy món hoàn toàn"); toast("Đã hủy món + hoàn kho", "success"); rebuild(); }
        catch (e2) { toast(e2.message, "error"); }
      }, "Hủy món");
      return;
    }
  }

  function discountDialog(t, rebuild) {
    const cur = openBill(t);
    const total = Math.max(0, RFDB.computeTableFee(t, RFDB.tableElapsed(t).minutes, RFDB.getConfig())
      + cur.items.reduce((s, i) => s + i.price * i.qty, 0)
      + cur.surcharges.reduce((s, i) => s + i.amount, 0)
      + (cur.packageId || 0) - cur.discount);
    modal({
      title: "Giảm giá",
      body: `<label class="field">Số tiền giảm (đ)</label><input type="number" id="disc-amt" value="0" min="0" max="${total}">
        <label class="field">Lý do (bắt buộc — chống gian lận)</label><input id="disc-reason" placeholder="VD: khách quen, lỗi dịch vụ…">`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="disc-ok">Áp dụng</button>`,
      onMount: (m, c) => m.querySelector("#disc-ok").onclick = () => {
        const amt = parseInt(m.querySelector("#disc-amt").value || "0", 10);
        const reason = m.querySelector("#disc-reason").value.trim();
        if (!reason) { toast("Phải ghi lý do giảm giá", "error"); return; }
        try { RFDB.applyDiscount(t.id, amt, RFDB.currentUser().name, reason); toast("Đã áp dụng giảm giá", "success"); c(); rebuild(); }
        catch (e2) { toast(e2.message, "error"); }
      },
    });
  }

  function packageDialog(t, rebuild) {
    modal({
      title: "Gói giờ trả trước",
      body: `<label class="field">Mức gói (đ) — tính thẳng, không lệch doanh thu thực thu</label>
        <select id="pkg-sel"><option value="0">— Chưa áp gói —</option>
        <option value="100000">Gói 2h trả trước — 100.000đ</option>
        <option value="200000">Gói 4h trả trước — 200.000đ</option></select>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="pkg-ok">Áp dụng</button>`,
      onMount: (m, c) => m.querySelector("#pkg-ok").onclick = () => {
        RFDB.applyPackage(t.id, parseInt(m.querySelector("#pkg-sel").value, 10), RFDB.currentUser().name);
        toast("Đã áp gói giờ trả trước", "success");
        c(); rebuild();
      },
    });
  }

  function splitDialog(t, closePanel) {
    const cur = openBill(t);
    if (!cur.items.length) { toast("Bill trống — không tách được", "warn"); return; }
    const rows = cur.items.map((i) => `<label style="display:flex;gap:8px;align-items:center;padding:6px 0;font-weight:600"><input type="checkbox" class="split-line" value="${i.id}" style="width:auto"> ${escapeHtml(i.name)} × ${i.qty} — ${money(i.price * i.qty)}</label>`).join("");
    modal({
      title: `Tách bill — ${t.name}`,
      body: `<p class="muted">Chọn món đưa sang bill mới (tính riêng):</p>${rows}
        <label class="field">Lý do</label><input id="split-reason" placeholder="VD: khách đi riêng…">`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="split-ok">Tách bill</button>`,
      onMount: (m, c) => m.querySelector("#split-ok").onclick = () => {
        const ids = Array.from(m.querySelectorAll(".split-line:checked")).map((c2) => c2.value);
        if (!ids.length) { toast("Chọn ít nhất 1 món", "error"); return; }
        try {
          RFDB.splitBill(t.id, ids, RFDB.currentUser().name, m.querySelector("#split-reason").value.trim() || "Tách bill");
          toast("Đã tách bill mới", "success");
          c(); closePanel();
        } catch (e2) { toast(e2.message, "error"); }
      },
    });
  }

  function transferDialog(t, closePanel) {
    const others = RFDB.getTables().filter((x) => x.status !== "open" && x.id !== t.id);
    const opts = others.map((x) => `<option value="${x.id}">${x.name}</option>`).join("");
    modal({
      title: "Chuyển bàn",
      body: `<label class="field">Bàn nhận</label><select id="tf-to">${opts}</select>
        <label class="field">Cách tính giờ</label>
        <select id="tf-mode">
          <option value="keep-time">Giữ mốc giờ cũ (chuyển nguyên thời gian)</option>
          <option value="recalc">Tính lại theo giá bàn mới</option>
        </select>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="tf-ok">Chuyển bàn</button>`,
      onMount: (m, c) => m.querySelector("#tf-ok").onclick = () => {
        try {
          RFDB.transferTable(t.id, m.querySelector("#tf-to").value, m.querySelector("#tf-mode").value, RFDB.currentUser().name);
          toast("Đã chuyển bàn", "success");
          c(); closePanel();
        } catch (e2) { toast(e2.message, "error"); }
      },
    });
  }

  function mergeDialog(t, closePanel) {
    const others = RFDB.getTables().filter((x) => x.status === "open" && x.id !== t.id);
    if (!others.length) { toast("Không có bàn mở nào khác để gộp", "warn"); return; }
    const opts = others.map((x) => `<option value="${x.id}">${x.name}</option>`).join("");
    modal({
      title: "Gộp bill",
      body: `<p class="muted">Gộp toàn bộ đồ uống của bàn khác vào bill hiện tại ${t.name}:</p>
        <label class="field">Bàn cần gộp</label><select id="mg-from">${opts}</select>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="mg-ok">Gộp bill</button>`,
      onMount: (m, c) => m.querySelector("#mg-ok").onclick = () => {
        try {
          RFDB.mergeBills(t.id, m.querySelector("#mg-from").value, RFDB.currentUser().name);
          toast("Đã gộp bill", "success");
          c(); closePanel();
        } catch (e2) { toast(e2.message, "error"); }
      },
    });
  }

  function surchargeDialog(t, onDone) {
    modal({
      title: "Phụ phí riêng (tách khỏi tiền giờ)",
      body: `
        <label class="field">Mục</label>
        <select id="sc-label">
          <option>Thuê cơ xịn</option><option>Thuê bóng thi đấu</option>
          <option>Phòng riêng / karaoke</option><option>Tip / Phục vụ</option><option>Khác</option>
        </select>
        <label class="field">Số tiền (đ)</label><input type="number" id="sc-amt" value="0" min="0">`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="sc-ok">Thêm</button>`,
      onMount: (m, c) => m.querySelector("#sc-ok").onclick = () => {
        const amt = parseInt(m.querySelector("#sc-amt").value || "0", 10);
        if (amt <= 0) { toast("Nhập số tiền phụ phí", "error"); return; }
        RFDB.addSurcharge(t.id, m.querySelector("#sc-label").value, amt, RFDB.currentUser().name);
        toast("Đã thêm phụ phí", "success");
        c(); onDone();
      },
    });
  }

  /* ---------- Chốt bill ---------- */
  function closeBillDialog(t, onDone) {
    const bill = openBill(t);
    const elapsed = RFDB.tableElapsed(t);
    const tableFee = RFDB.computeTableFee(t, elapsed.minutes, RFDB.getConfig());
    const itemTotal = bill.items.reduce((s, i) => s + i.price * i.qty, 0);
    const surTotal = bill.surcharges.reduce((s, i) => s + i.amount, 0);
    const total = Math.max(0, tableFee + itemTotal + surTotal - bill.discount) + (bill.packageId || 0);
    const cust = RFDB.getCustomers();

    modal({
      cls: "wide",
      title: `🧾 Chốt bill — ${t.name}`,
      body: `
        <div class="bill-box" style="margin-bottom:14px">
          <div class="bill-line"><span>Thời gian chơi</span><span>${fmtDuration(elapsed.minutes)}</span></div>
          <div class="bill-line"><span>Tiền bàn</span><span>${money(tableFee)}</span></div>
          ${bill.items.map((i) => `<div class="bill-line"><span>${escapeHtml(i.name)} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`).join("")}
          ${bill.surcharges.map((s) => `<div class="bill-line"><span>${escapeHtml(s.label)}</span><span>${money(s.amount)}</span></div>`).join("")}
          ${bill.discount ? `<div class="bill-line"><span>Giảm giá</span><span>− ${money(bill.discount)}</span></div>` : ""}
          ${bill.packageId ? `<div class="bill-line"><span>Gói giờ trả trước</span><span>${money(bill.packageId)}</span></div>` : ""}
          <div class="bill-total">TỔNG PHẢI THANH TOÁN<span>${money(total)}</span></div>
        </div>
        <label class="field">Khách quen / công nợ (tùy chọn)</label>
        <select id="pay-customer"><option value="">— Tiền mặt/chuyển khoản bình thường —</option>
          ${cust.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}${c.phone ? " · " + c.phone : ""}${c.balance ? " (công nợ " + money(c.balance) + ")" : ""}</option>`).join("")}
        </select>
        <label class="field">Thanh toán</label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <label>Tiền mặt (đ)<input type="number" id="pay-cash" value="0" min="0"></label>
          <label>Chuyển khoản (đ)<input type="number" id="pay-transfer" value="0" min="0"></label>
        </div>
        <p class="muted" style="font-size:12px;margin-top:8px">Nếu chọn khách quen và chưa trả đủ, phần còn lại tự tính vào công nợ. Bill kèm mã chuyển khoản chống nhầm bàn.</p>`,
      footer: `<button class="btn" data-close>Hủy</button>
        <button class="btn" id="bill-print">🖨 In bill</button>
        <button class="btn btn-primary" id="bill-close">✅ CHỐT BILL</button>`,
      onMount: (m, c) => {
        m.querySelector("#bill-print").onclick = () =>
          printBill(billHtml(Object.assign({}, bill, { total }), t, { minutes: elapsed.minutes, tableFee }));
        m.querySelector("#bill-close").onclick = () => {
          const actor = RFDB.currentUser().name;
          const custId = m.querySelector("#pay-customer").value;
          const cash = parseInt(m.querySelector("#pay-cash").value || "0", 10);
          const transfer = parseInt(m.querySelector("#pay-transfer").value || "0", 10);
          const paid = cash + transfer;
          if (paid === 0 && !custId) { toast("Nhập số tiền thanh toán hoặc chọn khách quen", "error"); return; }
          if (paid > total && !custId) { toast("Tổng thanh toán vượt tổng bill", "error"); return; }
          const debt = custId ? Math.max(0, total - paid) : (paid < total ? total - paid : 0);
          try {
            const closed = RFDB.closeTable(t.id, actor, { cash, transfer, debt, customer: custId, reason: "Chốt bill" });
            toast(`Chốt bill ${t.name} thành công — tổng ${money(closed.total)}，phiên QR đã tự khóa`, "success");
            c(); onDone();
          } catch (e2) { toast(e2.message, "error"); }
        };
      },
    });
  }

  function showBill(t) {
    const bill = openBill(t);
    const elapsed = RFDB.tableElapsed(t);
    const tt = { minutes: elapsed.minutes, tableFee: bill.totals ? bill.totals.tableFee : RFDB.computeTableFee(t, elapsed.minutes, RFDB.getConfig()) };
    modal({
      cls: "wide",
      title: `🧾 Bill đã chốt — ${t.name}`,
      body: `<div class="bill-box">${billHtml(bill, t, tt)}</div>
        <p class="muted" style="margin-top:10px">Chốt lúc ${fmtTime(bill.closedTime)} · lý do: ${escapeHtml(bill.closeReason || "—")}</p>`,
      footer: `<button class="btn" data-close>Đóng</button><button class="btn btn-primary" id="print-bill">🖨 In bill</button>`,
      onMount: (m, c) => m.querySelector("#print-bill").onclick = () => printBill(billHtml(bill, t, tt)),
    });
  }

  function reopenFlow(t) {
    confirmDialog("Mở lại bill", `Mở lại bill bàn ${t.name}? Thao tác này được ghi vào audit trail.`, () => {
      modal({
        title: "Mở lại bill — lý do bắt buộc",
        body: `<label class="field">Lý do mở lại (bắt buộc, chống gian lận)</label><input id="reopen-reason" placeholder="VD: khách về muộn, chốt nhầm…">`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="reopen-ok">Mở lại</button>`,
        onMount: (m, c) => m.querySelector("#reopen-ok").onclick = () => {
          const reason = m.querySelector("#reopen-reason").value.trim();
          if (!reason) { toast("Phải ghi lý do", "error"); return; }
          try {
            RFDB.reopenBill(t.id, RFDB.currentUser().name, reason);
            toast("Đã mở lại bill", "success");
            c(); window.RFAPP.render();
          } catch (e2) { toast(e2.message, "error"); }
        },
      });
    }, "Mở lại");
  }

  window.RFViewFloor = {
    render(el) {
      const tables = RFDB.getTables();
      el.innerHTML = `
        <div class="card card-pad" style="margin-bottom:18px">
          <div class="btn-row" style="justify-content:space-between;align-items:center">
            <div>
              <b class="gold">Gương mặt sân bida</b>
              <span class="muted" style="font-size:13px;margin-left:10px">Mở bàn 1 chạm · đồng hồ nhảy dây liên tục · chốt bill ra tổng ngay</span>
            </div>
            <div class="btn-row">
              <button class="btn btn-sm" id="floor-pause-all">⏸ Tạm dừng tất cả</button>
              <button class="btn btn-sm" id="floor-alerts">⚠ Kiểm tra cảnh báo</button>
            </div>
          </div>
        </div>
        <div class="table-grid" id="table-grid">
          ${tables.map(openTableCard).join("")}
        </div>`;

      el.querySelector("#table-grid").addEventListener("click", (ev) => {
        const card = ev.target.closest(".table-card");
        if (!card) return;
        const t = RFDB.getTable(card.dataset.id);
        const act = ev.target.closest("[data-act]");
        if (!act) return;
        const actor = RFDB.currentUser().name;
        try {
          const a = act.dataset.act;
          if (a === "open") {
            RFDB.openTable(t.id, actor);
            toast(`Bàn ${t.name} đã mở — đồng hồ tính giờ chạy ngay`, "success");
            window.RFAPP.render();
          } else if (a === "pause" || a === "resume") {
            // pause: tạm dừng | resume: tiếp tục tính giờ ở chính bàn đó
            RFDB.togglePause(t.id, actor);
            toast(t.pausedAt ? "Đã tiếp tục tính giờ tại bàn" : "Đã tạm dừng giờ", "success");
            window.RFAPP.render();
          } else if (a === "close-table") {
            closeTableFlow(t);
          } else if (a === "order") {
            openOrderPanel(t);
          } else if (a === "close") {
            closeBillDialog(t, () => window.RFAPP.render());
          } else if (a === "bill") {
            showBill(t);
          } else if (a === "reopen") {
            reopenFlow(t);
          } else if (a === "new") {
            RFDB.openTable(t.id, actor);
            toast(`Bàn ${t.name} lại trống — đã mở bàn mới`, "success");
            window.RFAPP.render();
          }
        } catch (e) { toast(e.message, "error"); }
      });

      el.querySelector("#floor-pause-all").onclick = () => {
        const actor = RFDB.currentUser().name;
        RFDB.getTables().filter((t) => t.status === "open" && !t.pausedAt).forEach((t) => {
          try { RFDB.togglePause(t.id, actor); } catch (e) {}
        });
        toast("Đã tạm dừng giờ tất cả bàn đang mở", "success");
        window.RFAPP.render();
      };

      el.querySelector("#floor-alerts").onclick = () => {
        const alerts = [];
        RFDB.getTables().forEach((t) => {
          if (t.status === "open") {
            const mins = RFDB.tableElapsed(t).minutes;
            if (mins > 480) alerts.push(`⚠ Bàn ${t.name} chạy quá ${Math.floor(mins / 60)}h — kiểm tra khách chứa ý`);
          }
        });
        const audit = RFDB.auditLog().filter((a) => ["CANCEL_BILL", "DISCOUNT", "REOPEN_BILL", "SCORE", "STOCK_ADJUST", "USER_ROLE"].includes(a.action));
        if (audit.length) alerts.push(`ℹ Có ${audit.length} thao tác nhạy cảm gần đây (hủy/giảm giá/mở lại/sửa điểm) — đã lưu audit trail`);
        if (!alerts.length) alerts.push("✅ Không có cảnh báo bất thường");
        modal({ title: "Kiểm tra cảnh báo", body: alerts.map((a) => `<div style="padding:8px 0;border-bottom:1px dashed var(--line)">${escapeHtml(a)}</div>`).join("") });
      };
    },
  };
})();
