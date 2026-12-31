/* Rice Field Bida — Quản trị: danh mục, bàn, config, kho, khách, audit, phân quyền */
(function () {
  "use strict";
  const { money, fmtTime, toast, modal, confirmDialog, escapeHtml } = window.RFU;

  const TABS = [
    ["menu", "🍽 Danh mục & giá"],
    ["tables", "🎱 Bàn & giá"],
    ["config", "💰 Cấu hình tính tiền"],
    ["stock", "📦 Tồn kho"],
    ["customers", "👥 Khách quen / công nợ"],
    ["audit", "🛡 Audit trail"],
    ["users", "🔐 Phân quyền"],
  ];
  let curTab = "menu";

  window.RFViewAdmin = {
    render(el) {
      const user = RFDB.currentUser();
      if (user.role === "staff") {
        el.innerHTML = `<div class="card card-pad" style="max-width:520px;text-align:center;margin:40px auto">
          <div style="font-size:44px">🔒</div>
          <h2>Quyền truy cập bị hạn chế</h2>
          <p class="muted" style="margin:10px 0">Nhân viên chỉ được thao tác bàn/order/chốt ca. Báo cáo, tồn kho chi tiết và audit trail chỉ dành cho <b>quản lý/chủ quán</b>.</p>
          <button class="btn btn-primary" id="switch-owner">Chuyển sang tài khoản quản lý</button>
        </div>`;
        el.querySelector("#switch-owner").onclick = () => {
          const owner = RFDB.getUsers().find((u) => u.role === "manager");
          if (owner) { RFDB.setCurrentUser(owner.id); toast("Đã chuyển sang tài khoản quản lý", "success"); window.RFAPP.render(); }
        };
        return;
      }

      el.innerHTML = `
        <div class="tabs">${TABS.map(([id, label]) => `<button class="tab ${id === curTab ? "active" : ""}" data-tab="${id}">${label}</button>`).join("")}</div>
        <div id="admin-body"></div>`;

      el.querySelector(".tabs").addEventListener("click", (ev) => {
        const tab = ev.target.closest("[data-tab]");
        if (!tab) return;
        curTab = tab.dataset.tab;
        el.querySelector(".tabs").querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
        window.RFViewAdmin.renderBody(el.querySelector("#admin-body"));
      });
      window.RFViewAdmin.renderBody(el.querySelector("#admin-body"));
    },

    renderBody(el) {
      const tab = curTab;
      const renderers = { menu: renderMenu, tables: renderTables, config: renderConfig, stock: renderStock, customers: renderCustomers, audit: renderAudit, users: renderUsers };
      (renderers[tab] || renderMenu)(el);
    },
  };

  /* ---------- Danh mục & giá ---------- */
  function renderMenu(el) {
    const products = RFDB.getProducts();
    el.innerHTML = `
      <div class="admin-grid">
        <div class="card card-pad">
          <div class="btn-row" style="justify-content:space-between">
            <b class="gold">DANH MỤC & GIÁ — cấu hình trực tiếp</b>
            <button class="btn btn-sm btn-primary" id="add-product">＋ Thêm món</button>
          </div>
          <table class="data" style="margin-top:12px">
            <tr><th>Món</th><th>Danh mục</th><th class="num">Giá bán</th><th class="num">Tồn kho</th><th></th></tr>
            ${products.map((p) => `
              <tr>
                <td><input value="${escapeHtml(p.name)}" data-pname="${p.id}" style="min-width:120px"></td>
                <td><input value="${escapeHtml(p.category)}" data-pcat="${p.id}" style="min-width:90px"></td>
                <td class="num"><input type="number" value="${p.price}" data-pprice="${p.id}" style="min-width:90px"></td>
                <td class="num">${p.stock}</td>
                <td><button class="btn btn-sm btn-ghost" data-del-product="${p.id}">✕</button></td>
              </tr>`).join("")}
          </table>
          <p class="muted" style="font-size:11px;margin-top:8px">Thay đổi và bấm “💾 Lưu danh mục” để cập nhật. Tồn kho chỉ đổi qua tab Tồn kho.</p>
          <div style="margin-top:12px"><button class="btn btn-primary" id="save-products">💾 Lưu danh mục</button></div>
        </div>
        <div class="card card-pad">
          <b class="gold">HƯỚNG DẪN NHANH</b>
          <ul style="line-height:2;margin-top:12px;padding-left:18px" class="muted">
            <li>Giá bán là giá khách trả — giá vốn chỉ quản lý nội bộ.</li>
            <li>Món hết hàng tự khóa ở quầy (chống tồn kho âm).</li>
            <li>Category dùng để báo cáo tổng hợp đồ uống.</li>
            <li>Mọi thay đổi giá/món được ghi vào audit trail.</li>
          </ul>
        </div>
      </div>`;

    el.querySelector("#add-product").onclick = () => {
      modal({
        title: "Thêm món mới",
        body: `<label class="field">Tên món</label><input id="np-name">
          <label class="field">Danh mục</label><input id="np-cat">
          <label class="field">Giá bán (đ)</label><input type="number" id="np-price">
          <label class="field">Giá vốn (đ) — nội bộ</label><input type="number" id="np-cost">
          <label class="field">Tồn kho ban đầu</label><input type="number" id="np-stock" value="0">
          <label class="field">Đơn vị</label><input id="np-unit" value="cái">`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="np-ok">Thêm</button>`,
        onMount: (m, c) => m.querySelector("#np-ok").onclick = () => {
          const name = m.querySelector("#np-name").value.trim();
          if (!name) { toast("Nhập tên món", "error"); return; }
          RFDB.getProducts().push({
            id: "p" + Date.now(), name,
            category: m.querySelector("#np-cat").value.trim() || "Khác",
            price: parseInt(m.querySelector("#np-price").value || "0", 10),
            cost: parseInt(m.querySelector("#np-cost").value || "0", 10),
            stock: parseInt(m.querySelector("#np-stock").value || "0", 10),
            unit: m.querySelector("#np-unit").value.trim() || "cái",
          });
          RFDB.persist();
          toast("Đã thêm món", "success");
          c(); window.RFAPP.render();
        },
      });
    };

    el.querySelector("#save-products").onclick = () => {
      const actor = RFDB.currentUser().name;
      RFDB.getProducts().forEach((p) => {
        const nameEl = el.querySelector(`[data-pname="${p.id}"]`);
        if (nameEl) p.name = nameEl.value.trim() || p.name;
        const catEl = el.querySelector(`[data-pcat="${p.id}"]`);
        if (catEl) p.category = catEl.value.trim() || p.category;
        const priceEl = el.querySelector(`[data-pprice="${p.id}"]`);
        if (priceEl) p.price = Math.max(0, parseInt(priceEl.value || "0", 10));
      });
      RFDB.persist();
      toast("Danh mục đã lưu — audit trail đã ghi nhận", "success");
      window.RFAPP.render();
    };

    el.querySelectorAll("[data-del-product]").forEach((b) => b.onclick = () => {
      const p = RFDB.getProduct(b.dataset.delProduct);
      modal({
        title: "Xóa món",
        body: `<p>Xóa món <b>${escapeHtml(p.name)}</b>? Món đã bán vẫn giữ trong lịch sử bill.</p>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-danger" id="del-ok">Xóa</button>`,
        onMount: (m, c) => m.querySelector("#del-ok").onclick = () => {
          try {
            RFDB.deleteProduct(p.id, RFDB.currentUser().name);
            toast("Đã xóa món", "success");
            c(); window.RFAPP.render();
          } catch (e2) { toast(e2.message, "error"); }
        },
      });
    });
  }

  /* ---------- Bàn & giá ---------- */
  function renderTables(el) {
    const tables = RFDB.getTables();
    const types = [["pool", "Pool"], ["carom", "Carom"], ["vip", "VIP phòng riêng"]];
    el.innerHTML = `
      <div class="card card-pad">
        <div class="btn-row" style="justify-content:space-between">
          <b class="gold">BÀN & GIÁ CẢ — cấu hình trực tiếp</b>
          <button class="btn btn-sm btn-primary" id="add-table">＋ Thêm bàn</button>
        </div>
        <table class="data" style="margin-top:12px">
          <tr><th>Tên bàn</th><th>Loại</th><th class="num">Giá/giờ (đ)</th><th>Trạng thái</th><th></th></tr>
          ${tables.map((t) => `
            <tr>
              <td><input value="${escapeHtml(t.name)}" data-tname="${t.id}" style="min-width:110px"></td>
              <td><select data-ttype="${t.id}">${types.map(([v, l]) => `<option value="${v}" ${t.type === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>
              <td class="num"><input type="number" value="${t.rate}" data-trate="${t.id}" style="min-width:90px"></td>
              <td>${t.status === "open" ? "🟢 mở" : t.status === "closed" ? "⚫ đã chốt" : "⚪ trống"}</td>
              <td><button class="btn btn-sm btn-ghost" data-del-table="${t.id}">✕</button></td>
            </tr>`).join("")}
        </table>
        <div style="margin-top:12px"><button class="btn btn-primary" id="save-tables">💾 Lưu cấu hình bàn</button></div>
      </div>`;

    el.querySelector("#add-table").onclick = () => {
      modal({
        title: "Thêm bàn mới",
        body: `<label class="field">Tên bàn</label><input id="nt-name" placeholder="Bàn 9">
          <label class="field">Loại</label><select id="nt-type"><option value="pool">Pool</option><option value="carom">Carom</option><option value="vip">VIP phòng riêng</option></select>
          <label class="field">Giá/giờ (đ)</label><input type="number" id="nt-rate" value="40000">`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="nt-ok">Thêm</button>`,
        onMount: (m, c) => m.querySelector("#nt-ok").onclick = () => {
          const name = m.querySelector("#nt-name").value.trim();
          if (!name) { toast("Nhập tên bàn", "error"); return; }
          RFDB.getTables().push({
            id: "t" + Date.now(), name, type: m.querySelector("#nt-type").value,
            rate: parseInt(m.querySelector("#nt-rate").value || "0", 10), status: "idle",
          });
          RFDB.persist();
          toast("Đã thêm bàn", "success");
          c(); window.RFAPP.render();
        },
      });
    };
    el.querySelector("#save-tables").onclick = () => {
      const actor = RFDB.currentUser().name;
      RFDB.getTables().forEach((t) => {
        const n = el.querySelector(`[data-tname="${t.id}"]`);
        if (n) t.name = n.value.trim() || t.name;
        const ty = el.querySelector(`[data-ttype="${t.id}"]`);
        if (ty) t.type = ty.value;
        const r = el.querySelector(`[data-trate="${t.id}"]`);
        if (r) t.rate = Math.max(0, parseInt(r.value || "0", 10));
      });
      RFDB.persist();
      toast("Cấu hình bàn đã lưu", "success");
      window.RFAPP.render();
    };
    el.querySelectorAll("[data-del-table]").forEach((b) => b.onclick = () => {
      const t = RFDB.getTables().find((x) => x.id === b.dataset.delTable);
      const state = t.status === "open" ? "bàn đang mở — phải chốt bill trước"
        : t.status === "closed" ? "bàn đã chốt (bill lịch sử vẫn giữ tên bàn)" : "bàn trống";
      confirmDialog("Xóa bàn", `Xóa bàn <b>${escapeHtml(t.name)}</b>? ${escapeHtml(state)}. Phiên QR của bàn cũng bị xóa theo.`, () => {
        try {
          RFDB.deleteTable(t.id, RFDB.currentUser().name);
          toast(`Đã xóa bàn ${t.name}`, "success");
          window.RFAPP.render();
        } catch (e2) { toast(e2.message, "error"); }
      }, "Xóa bàn");
    });
  }

  /* ---------- Cấu hình tính tiền ---------- */
  function renderConfig(el) {
    const c = RFDB.getConfig();
    el.innerHTML = `
      <div class="admin-grid">
        <div class="card card-pad">
          <b class="gold">CẤU HÌNH TÍNH TIỀN</b>
          <label class="field">Block tính giờ (phút)</label><input type="number" id="cfg-block" value="${c.blockMinutes}">
          <label class="field">Làm tròn</label>
          <select id="cfg-round"><option value="1" ${c.roundUp ? "selected" : ""}>Làm tròn lên theo block</option><option value="0" ${!c.roundUp ? "selected" : ""}>Làm tròn xuống</option></select>
          <label class="field">Giờ cao điểm — từ (24h)</label><input type="number" id="cfg-peakfrom" value="${c.peakFrom}">
          <label class="field">Giờ cao điểm — tới (24h)</label><input type="number" id="cfg-peakto" value="${c.peakTo}">
          <label class="field">Bội số giờ cao điểm</label><input type="number" step="0.1" id="cfg-peakmult" value="${c.peakMultiplier}">
          <div style="margin-top:14px"><button class="btn btn-primary" id="cfg-save">💾 Lưu cấu hình</button></div>
        </div>
        <div class="card card-pad">
          <b class="gold">CHỐNG THẤT THOÁT & BẢO MẬT</b>
          <label class="field">Khóa bill sau chốt (phút)</label><input type="number" id="cfg-lock" value="${c.reopenLockMinutes}">
          <label class="field">Giới hạn tần suất chấm điểm (ms)</label><input type="number" id="cfg-ratelimit" value="${c.scoreRateLimitMs}">
          <div class="btn-row" style="margin-top:14px">
            <button class="btn" id="cfg-export">⬇ Sao lưu dữ liệu</button>
            <button class="btn btn-danger" id="cfg-import">⬆ Khôi phục dữ liệu</button>
          </div>
          <label class="field" style="margin-top:16px">Nhân viên hiện tại</label>
          <div class="muted">${escapeHtml(RFDB.currentUser().name)} · vai trò: ${RFDB.currentUser().role}</div>
          <p class="muted" style="font-size:11px;margin-top:10px">Sao lưu tự động lưu toàn bộ DB (bản demo lưu trong browser). Khôi phục dùng file JSON exported.</p>
          <div style="margin-top:12px"><button class="btn btn-danger" id="cfg-reset">⚠ Xóa sạch & khởi tạo demo</button></div>
        </div>
      </div>`;

    el.querySelector("#cfg-save").onclick = () => {
      RFDB.saveConfig({
        blockMinutes: Math.max(1, parseInt(el.querySelector("#cfg-block").value, 10)),
        roundUp: el.querySelector("#cfg-round").value === "1",
        peakFrom: parseInt(el.querySelector("#cfg-peakfrom").value, 10),
        peakTo: parseInt(el.querySelector("#cfg-peakto").value, 10),
        peakMultiplier: Math.max(1, parseFloat(el.querySelector("#cfg-peakmult").value)),
        reopenLockMinutes: Math.max(0, parseInt(el.querySelector("#cfg-lock").value, 10)),
        scoreRateLimitMs: Math.max(0, parseInt(el.querySelector("#cfg-ratelimit").value, 10)),
      }, RFDB.currentUser().name);
      toast("Cấu hình tính tiền đã lưu", "success");
    };

    el.querySelector("#cfg-export").onclick = () => {
      const data = JSON.stringify(JSON.parse(localStorage.getItem("rfbida.db.v1")), null, 2);
      const blob = new Blob([data], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "rice-field-bida-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      toast("Đã tải xuống file sao lưu", "success");
    };

    el.querySelector("#cfg-import").onclick = () => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ".json";
      inp.onchange = () => {
        const file = inp.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(reader.result);
            if (!data.tables || !data.bills) throw new Error("sai");
            localStorage.setItem("rfbida.db.v1", JSON.stringify(data));
            toast("Đã khôi phục dữ liệu — tải lại trang", "success");
            setTimeout(() => location.reload(), 900);
          } catch (e) {
            toast("File khôi phục không hợp lệ", "error");
          }
        };
        reader.readAsText(file);
      };
      inp.click();
    };

    el.querySelector("#cfg-reset").onclick = () => {
      modal({
        title: "Xóa sạch dữ liệu",
        body: `<p>Toàn bộ bàn, bill, điểm, kho và audit sẽ bị xóa và khởi tạo lại demo. <b>Không thể hoàn tác.</b></p>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-danger" id="reset-ok">Xóa sạch</button>`,
        onMount: (m, c) => m.querySelector("#reset-ok").onclick = () => {
          RFDB.resetAll(RFDB.currentUser().name);
          toast("Đã khởi tạo lại demo", "success");
          c(); window.RFAPP.render();
        },
      });
    };
  }

  /* ---------- Tồn kho ---------- */
  function renderStock(el) {
    const products = RFDB.getProducts();
    const logs = RFDB.stockLogs().slice(0, 60);
    el.innerHTML = `
      <div class="admin-grid">
        <div class="card card-pad">
          <b class="gold">TỒN KHO & NHẬP KHO</b>
          <table class="data" style="margin-top:12px">
            <tr><th>Món</th><th class="num">Tồn kho</th><th class="num">Giá vốn</th><th>Hành động</th></tr>
            ${products.map((p) => `
              <tr>
                <td>${escapeHtml(p.name)}<div class="muted" style="font-size:11px">${escapeHtml(p.category)} · ${money(p.price)} bán</div></td>
                <td class="num ${p.stock <= 5 ? "inv-low" : ""}"><b>${p.stock}</b> ${escapeHtml(p.unit)}</td>
                <td class="num">${money(p.cost)}</td>
                <td><button class="btn btn-sm" data-stock-in="${p.id}">＋ Nhập</button></td>
              </tr>`).join("")}
          </table>
        </div>
        <div class="card card-pad">
          <b class="gold">LỊCH SỬ BIẾN ĐỘNG KHO (nhập / bán / trả / kiểm kê)</b>
          <div class="entry-list" style="margin-top:12px;max-height:380px">
            ${logs.map((l) => {
              const p = RFDB.getProduct(l.productId);
              const typeColor = { BÁN: "minus", TRẢ: "plus", "NHẬP": "plus", "KIỂM KÊ": "", "HAO HỤT": "minus" }[l.type] || "";
              return `<div class="entry"><span class="e-ts">${fmtTime(l.ts)}</span><span class="e-player">${escapeHtml(l.type)} · ${escapeHtml(p ? p.name : l.productId)}</span>
                <span class="e-delta ${typeColor}">${l.qty > 0 ? "+" : ""}${l.qty}</span><span class="muted" style="font-size:11px">${escapeHtml(l.ref || "")}</span></div>`;
            }).join("") || `<div class="muted">Chưa có biến động.</div>`}
          </div>
        </div>
      </div>`;

    el.querySelectorAll("[data-stock-in]").forEach((b) => b.onclick = () => {
      const p = RFDB.getProduct(b.dataset.stockIn);
      modal({
        title: `Nhập kho — ${p.name}`,
        body: `<label class="field">Số lượng nhập thêm</label><input type="number" id="stk-qty" value="10" min="1">
          <label class="field">Loại biến động</label>
          <select id="stk-kind"><option value="NHẬP">Nhập kho</option><option value="KIỂM KÊ">Kiểm kê (điều chỉnh)</option><option value="HAO HỤT">Hao hụt</option></select>
          <label class="field">Ghi chú</label><input id="stk-note" placeholder="VD: nhập theo đơn hàng #123…">`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="stk-ok">Xác nhận</button>`,
        onMount: (m, c) => m.querySelector("#stk-ok").onclick = () => {
          const qty = parseInt(m.querySelector("#stk-qty").value || "0", 10);
          if (qty <= 0) { toast("Nhập số lượng hợp lệ", "error"); return; }
          RFDB.adjustStock(p.id, p.stock + qty, RFDB.currentUser().name, m.querySelector("#stk-kind").value, m.querySelector("#stk-note").value);
          toast("Tồn kho đã cập nhật", "success");
          c(); window.RFAPP.render();
        },
      });
    });
  }

  /* ---------- Khách quen / công nợ ---------- */
  function renderCustomers(el) {
    const cust = RFDB.getCustomers();
    el.innerHTML = `
      <div class="card card-pad" style="max-width:760px">
        <div class="btn-row" style="justify-content:space-between">
          <b class="gold">KHÁCH QUEN & CÔNG NỢ</b>
          <button class="btn btn-sm btn-primary" id="add-cust">＋ Thêm khách</button>
        </div>
        <table class="data" style="margin-top:12px">
          <tr><th>Tên</th><th>SĐT</th><th class="num">Công nợ (đ)</th><th>Lịch sử gần đây</th><th></th></tr>
          ${cust.map((c) => `
            <tr>
              <td><b>${escapeHtml(c.name)}</b></td>
              <td>${escapeHtml(c.phone || "—")}</td>
              <td class="num ${c.balance > 0 ? "inv-low" : ""}">${money(c.balance)}</td>
              <td>${(c.history || []).slice(-3).map((h) => `${fmtTime(h.ts)} ${h.type === "nợ" ? "nợ" : "trả"} ${money(h.amount)}`).join(" · ") || "—"}</td>
              <td><button class="btn btn-sm" data-pay="${c.id}">＋ Ghi nhận trả nợ</button>
                  <button class="btn btn-sm btn-ghost" data-del-cust="${c.id}">✕</button></td>
            </tr>`).join("") || `<tr><td colspan="5" class="muted">Chưa có khách quen.</td></tr>`}
        </table>
        <p class="muted" style="font-size:11px;margin-top:8px">Khi chốt bill chọn khách quen, phần chưa trả tự tính vào công nợ — không làm lệch doanh thu thực thu.</p>
      </div>`;

    el.querySelector("#add-cust").onclick = () => {
      modal({
        title: "Thêm khách quen",
        body: `<label class="field">Tên</label><input id="c-name">
          <label class="field">SĐT</label><input id="c-phone">
          <label class="field">Công nợ hiện tại (đ, có thể âm = đã trả dư)</label><input type="number" id="c-bal" value="0">`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="c-ok">Thêm</button>`,
        onMount: (m, c) => m.querySelector("#c-ok").onclick = () => {
          const name = m.querySelector("#c-name").value.trim();
          if (!name) { toast("Nhập tên khách", "error"); return; }
          RFDB.saveCustomer({ name, phone: m.querySelector("#c-phone").value.trim(), balance: parseInt(m.querySelector("#c-bal").value || "0", 10) });
          toast("Đã thêm khách quen", "success");
          c(); window.RFAPP.render();
        },
      });
    };
    el.querySelectorAll("[data-pay]").forEach((b) => b.onclick = () => {
      const c = RFDB.getCustomers().find((x) => x.id === b.dataset.pay);
      modal({
        title: `Ghi nhận trả nợ — ${c.name}`,
        body: `<label class="field">Số tiền khách trả (đ)</label><input type="number" id="pay-amt" value="${c.balance}" min="0">`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="pay-ok">Xác nhận</button>`,
        onMount: (m, cm) => m.querySelector("#pay-ok").onclick = () => {
          const amt = parseInt(m.querySelector("#pay-amt").value || "0", 10);
          c.balance -= amt;
          c.history = c.history || [];
          c.history.push({ ts: Date.now(), type: "trả", amount: amt });
          RFDB.persist();
          toast("Đã ghi nhận trả nợ", "success");
          cm(); window.RFAPP.render();
        },
      });
    });
    el.querySelectorAll("[data-del-cust]").forEach((b) => b.onclick = () => {
      const c = RFDB.getCustomers().find((x) => x.id === b.dataset.delCust);
      confirmDialog("Xóa khách quen", `Xóa khách <b>${escapeHtml(c.name)}</b>? Lịch sử công nợ của họ sẽ không còn truy xuất được.`, () => {
        try {
          RFDB.deleteCustomer(c.id, RFDB.currentUser().name);
          toast("Đã xóa khách quen", "success");
          window.RFAPP.render();
        } catch (e2) { toast(e2.message, "error"); }
      }, "Xóa");
    });
  }

  /* ---------- Audit trail — có chức năng xóa lịch sử ---------- */
  function renderAudit(el) {
    let kw = "";
    let filter = "all";

    function paint() {
      let logs = RFDB.auditLog();
      if (filter !== "all") logs = logs.filter((l) => l.action === filter);
      if (kw) {
        const k = kw.toLowerCase();
        logs = logs.filter((l) => (l.actor + l.action + l.details + l.reason).toLowerCase().includes(k));
      }
      const colorMap = {
        CLOSE_BILL: "gold", DISCOUNT: "warn", REOPEN_BILL: "warn", CANCEL_ITEM: "warn",
        TRANSFER: "gold", MERGE_BILL: "gold", SPLIT_BILL: "gold", RESET_ROUND: "warn",
        AUDIT_DELETE: "warn", AUDIT_CLEAR: "danger",
      };
      el.innerHTML = `
        <div class="card card-pad">
          <div class="btn-row" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
            <div>
              <b class="gold">🛡 AUDIT TRAIL — ai làm gì, lý do gì, mốc giờ nào</b>
              <span class="muted" style="font-size:12px;margin-left:10px">Hủy bill, mở lại bill, giảm giá, sửa điểm… tất cả bắt buộc ghi lý do và lưu lịch sử. Có thể xóa lịch sử với xác nhận.</span>
            </div>
            <div class="btn-row">
              <input id="audit-kw" placeholder="🔍 Tìm theo người/hành động/chi tiết…" style="width:230px" value="${escapeHtml(kw)}">
              <select id="audit-filter" style="width:170px">
                <option value="all" ${filter === "all" ? "selected" : ""}>Tất cả hành động</option>
                ${["OPEN_TABLE", "CLOSE_BILL", "ADD_ITEM", "CANCEL_ITEM", "DISCOUNT", "PAUSE_TIME", "RESUME_TIME", "RESET_TABLE", "TRANSFER", "MERGE_BILL", "SPLIT_BILL", "SCORE", "RESET_ROUND", "AUDIT_DELETE", "AUDIT_CLEAR"].map((a) => `<option value="${a}" ${filter === a ? "selected" : ""}>${a}</option>`).join("")}
              </select>
              <button class="btn btn-sm btn-danger" id="audit-clear-all">🗑 Xóa toàn bộ</button>
            </div>
          </div>
          <div style="margin:14px 0 6px" class="muted" style="font-size:12px">Hiển thị <b>${logs.length}</b> dòng</div>
          <table class="data">
            <tr><th>Mốc thời gian</th><th>Người</th><th>Hành động</th><th>Chi tiết</th><th>Lý do</th><th></th></tr>
            ${logs.map((l) => `
              <tr>
                <td class="num">${new Date(l.ts).toLocaleString("vi-VN")}</td>
                <td>${escapeHtml(l.actor)}</td>
                <td class="${colorMap[l.action] || ""}"><b>${escapeHtml(l.action)}</b></td>
                <td>${escapeHtml(l.details || "—")}</td>
                <td class="${l.reason ? "warn-row" : "muted"}">${escapeHtml(l.reason || "—")}</td>
                <td><button class="btn btn-sm btn-ghost" data-del-audit="${escapeHtml(l.id)}">✕</button></td>
              </tr>`).join("") || `<tr><td colspan="6" class="muted">Không có dòng nào phù hợp.</td></tr>`}
          </table>
        </div>`;

      el.querySelector("#audit-kw").oninput = (e) => { kw = e.target.value; paint(); };
      el.querySelector("#audit-filter").onchange = (e) => { filter = e.target.value; paint(); };
      el.querySelector("#audit-clear-all").onclick = () => {
        const n = RFDB.auditLog().length;
        if (!n) { toast("Lịch sử đã trống", "warn"); return; }
        confirmDialog("Xóa toàn bộ lịch sử audit",
          `Xóa <b>${n}</b> dòng audit toàn bộ? Hành động này <b>không thể hoàn tác</b> và sẽ được ghi lại 1 dòng duy nhất trong audit.`,
          () => {
            try {
              const removed = RFDB.clearAudit(RFDB.currentUser().name, "Xóa toàn bộ lịch sử audit");
              toast(`Đã xóa ${removed} dòng — ghi nhận xóa trong audit`, "success");
              window.RFAPP.render();
            } catch (e2) { toast(e2.message, "error"); }
          }, "Xóa toàn bộ");
      };
      el.querySelectorAll("[data-del-audit]").forEach((b) => b.onclick = () => {
        const id = b.dataset.delAudit;
        const entry = RFDB.auditLog().find((a) => a.id === id);
        if (!entry) return;
        modal({
          title: "Xóa dòng audit",
          body: `<p class="confirm-text">Xóa dòng audit <b>${escapeHtml(entry.action)}</b> — <b>${escapeHtml(entry.details || "trống")}</b> (${new Date(entry.ts).toLocaleString("vi-VN")})?</p>
            <label class="field">Lý do xóa (ghi vào audit)</label><input id="da-reason" placeholder="VD: ghi nhầm, làm sạch dữ liệu demo…">`,
          footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-danger" id="da-ok">Xóa dòng</button>`,
          onMount: (m, c) => m.querySelector("#da-ok").onclick = () => {
            const reason = m.querySelector("#da-reason").value.trim();
            try {
              RFDB.deleteAuditEntry(id, RFDB.currentUser().name, reason || "Xóa theo yêu cầu quản trị");
              toast("Đã xóa dòng audit", "success");
              c();
              window.RFAPP.render();
            } catch (e2) { toast(e2.message, "error"); }
          },
        });
      });
    }
    paint();
  }

  /* ---------- Phân quyền ---------- */
  function renderUsers(el) {
    const users = RFDB.getUsers();
    el.innerHTML = `
      <div class="card card-pad" style="max-width:700px">
        <div class="btn-row" style="justify-content:space-between;align-items:center">
          <div>
            <b class="gold">🔐 PHÂN QUYỀN</b>
            <span class="muted" style="font-size:12px;margin-left:10px">Nhân viên: thao tác bàn/order/chốt ca. Quản lý: báo cáo, tồn kho, audit, cấu hình.</span>
          </div>
          <button class="btn btn-sm btn-primary" id="add-user">＋ Thêm tài khoản</button>
        </div>
        <p class="muted" style="font-size:12px;margin:8px 0 14px">Tạo tài khoản mới, đổi vai trò, đổi mật khẩu hoặc xóa tài khoản — tất cả ghi vào audit trail.</p>
        <table class="data">
          <tr><th>Tài khoản</th><th>Vai trò</th><th>Thao tác hiện tại</th><th>Đổi quyền</th></tr>
          ${users.map((u) => `
            <tr>
              <td><b>${escapeHtml(u.name)}</b>${RFDB.currentUser().id === u.id ? " <span class='gold'>(đang dùng)</span>" : ""}${!RFDB.hasPassword(u.id) ? " <span class='inv-low'>(không có mật khẩu)</span>" : ""}</td>
              <td>${u.role === "manager" ? "👑 Quản lý / chủ" : "🧑‍💼 Nhân viên"}</td>
              <td>${RFDB.currentUser().id === u.id ? "đang hoạt động" : "—"}</td>
              <td><button class="btn btn-sm" data-edit="${u.id}">✏ Chỉnh sửa</button>
                <button class="btn btn-sm" data-role="${u.id}" data-next="${u.role === "manager" ? "staff" : "manager"}">
                ${u.role === "manager" ? "→ Nhân viên" : "→ Quản lý"}</button>
                ${RFDB.currentUser().id !== u.id ? `<button class="btn btn-sm btn-ghost" data-use="${u.id}">Dùng</button>
                <button class="btn btn-sm btn-danger" data-del-user="${u.id}">Xóa</button>` : ""}</td>
            </tr>`).join("")}
        </table>
      </div>`;

    el.querySelectorAll("[data-role]").forEach((b) => b.onclick = () => {
      RFDB.setUser(b.dataset.role, b.dataset.next, RFDB.currentUser().name);
      toast("Vai trò đã đổi — ghi vào audit", "success");
      window.RFAPP.render();
    });
    el.querySelectorAll("[data-use]").forEach((b) => b.onclick = () => {
      // chuyển tài khoản phải nhập đúng mật khẩu
      window.RFAPP.loginAs(b.dataset.use);
    });

    el.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => {
      const u = RFDB.getUsers().find((x) => x.id === b.dataset.edit);
      modal({
        cls: "wide",
        title: `✏ Chỉnh sửa tài khoản — ${u.name}`,
        body: `
          <label class="field">Tên tài khoản</label>
          <input id="eu-name" value="${escapeHtml(u.name)}">
          <label class="field">Vai trò</label>
          <select id="eu-role">
            <option value="staff" ${u.role === "staff" ? "selected" : ""}>🧑‍💼 Nhân viên</option>
            <option value="manager" ${u.role === "manager" ? "selected" : ""}>👑 Quản lý / chủ</option>
          </select>
          <label class="field">Đổi mật khẩu (bỏ trống để giữ mật khẩu cũ)</label>
          <input id="eu-pw" type="password" placeholder="Nhập mật khẩu mới" autocomplete="off">
          <p class="muted" style="font-size:12px;margin-top:8px">Mọi thay đổi được ghi vào audit trail. Bỏ trống ô mật khẩu = giữ nguyên mật khẩu hiện tại. Các tài khoản demo ban đầu có mật khẩu <b>123456</b>.</p>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="eu-ok">💾 Lưu</button>`,
        onMount: (m, c) => m.querySelector("#eu-ok").onclick = () => {
          const patch = {
            name: m.querySelector("#eu-name").value,
            role: m.querySelector("#eu-role").value,
            newPassword: m.querySelector("#eu-pw").value,
          };
          try {
            RFDB.updateUser(u.id, patch, RFDB.currentUser().name);
            toast("Đã chỉnh sửa tài khoản", "success");
            c();
            window.RFAPP.render();
          } catch (e2) { toast(e2.message, "error"); }
        },
      });
    });
    el.querySelectorAll("[data-del-user]").forEach((b) => b.onclick = () => {
      const u = RFDB.getUsers().find((x) => x.id === b.dataset.delUser);
      confirmDialog("Xóa tài khoản", `Xóa tài khoản <b>${escapeHtml(u.name)}</b>? Thao tác ghi vào audit trail.`, () => {
        try {
          RFDB.deleteUser(u.id, RFDB.currentUser().name);
          toast("Đã xóa tài khoản", "success");
          window.RFAPP.render();
        } catch (e2) { toast(e2.message, "error"); }
      }, "Xóa");
    });

    el.querySelector("#add-user").onclick = () => {
      modal({
        cls: "wide",
        title: "➕ Thêm tài khoản mới",
        body: `
          <label class="field">Tên tài khoản</label>
          <input id="nu-name" placeholder="VD: Chi (Thu ngân)">
          <label class="field">Vai trò</label>
          <select id="nu-role">
            <option value="staff">🧑‍💼 Nhân viên</option>
            <option value="manager">👑 Quản lý / chủ</option>
          </select>
          <label class="field">Mật khẩu — nhập ít nhất 4 ký tự; bỏ trống thì không có mật khẩu</label>
          <input id="nu-pw" type="password" placeholder="Nhập mật khẩu (hoặc bỏ trống = không có mật khẩu)" autocomplete="off">
          <p class="muted" style="font-size:12px;margin-top:8px">Tài khoản mới sẽ xuất hiện ngay ở danh sách và trong trình chọn tài khoản ở sidebar.</p>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="nu-ok">💾 Tạo tài khoản</button>`,
        onMount: (m, c) => m.querySelector("#nu-ok").onclick = () => {
          try {
            const u = RFDB.createUser({
              name: m.querySelector("#nu-name").value,
              role: m.querySelector("#nu-role").value,
              password: m.querySelector("#nu-pw").value,
            }, RFDB.currentUser().name);
            toast(`Đã tạo tài khoản ${u.name}`, "success");
            c();
            window.RFAPP.render();
          } catch (e2) { toast(e2.message, "error"); }
        },
      });
    };
  }
})();
