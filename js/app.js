/* Rice Field Bida — app shell: router, realtime ticker, offline queue */
(function () {
  "use strict";
  const { toast } = window.RFU;

  const app = {
    offline: false,
    queue: [],
  };

  /* ---------- Offline queue: xếp hàng cục bộ, đồng bộ lại chống xung đột ---------- */
  const QUEUE_METHODS = ["openTable", "closeTable", "addOrder", "cancelItem", "addScore", "undoScore", "togglePause", "transferTable", "mergeBills", "splitBill", "applyDiscount", "addSurcharge", "applyPackage"];
  const origDb = {};
  QUEUE_METHODS.forEach((m) => {
    origDb[m] = window.RFDB[m];
    window.RFDB[m] = function () {
      const args = Array.from(arguments);
      if (app.offline) {
        const snapshot = JSON.stringify(window.RFDB.getTables());
        app.queue.push({ method: m, args, snapshot, ts: Date.now() });
        if (m === "openTable") {
          toast("🔒 Bàn hiện chưa được mở do quán vẫn còn đang đóng cửa (offline), khi nào quán mở cửa (online) thì bàn sẽ được mở", "warn");
        } else {
          const label = { openTable: "mở bàn", closeTable: "chốt bill", addOrder: "gọi món", addScore: "chấm điểm", togglePause: "tạm dừng", transferTable: "chuyển bàn", mergeBills: "gộp bill", splitBill: "tách bill" }[m] || m;
          toast(`🔌 Offline — đã xếp hàng chờ: ${label}`, "warn");
        }
        return null;
      }
      return origDb[m].apply(window.RFDB, args);
    };
  });

  app.setOffline = function (on) {
    app.offline = on;
    const pill = document.getElementById("offline-pill");
    if (pill) {
      pill.textContent = on ? "🔴 Offline — xếp hàng chờ" : "🟢 Trực tuyến";
      pill.classList.toggle("off", on);
    }
    if (on) {
      const open = window.RFDB.getTables().filter((t) => t.status === "open");
      if (open.length) {
        const names = open.map((t) => t.name).join(", ");
        toast(`⚠ Quán đã đóng cửa (offline) — còn ${open.length} bàn đang mở (${names}). Các thao tác được xếp hàng chờ, sẽ tự đồng bộ khi quán mở cửa (online).`, "warn");
      }
    }
    if (!on && app.queue.length) syncQueue();
  };

  function syncQueue() {
    if (!app.queue.length) return;
    const jobs = app.queue.splice(0);
    let ok = 0, conflict = 0, failed = 0;
    jobs.forEach((job) => {
      // kiểm tra xung đột: trạng thái bàn có thay đổi từ lúc xếp hàng?
      let conflicted = false;
      try {
        const nowSnapshot = JSON.stringify(window.RFDB.getTables());
        if (job.snapshot && nowSnapshot !== job.snapshot) conflicted = true;
        if (job.method === "closeTable" || job.method === "openTable") {
          const tid = job.args[0];
          const t = window.RFDB.getTable(tid);
          if (job.method === "closeTable" && t.status !== "open") conflicted = true;
          if (job.method === "openTable" && t.status === "open") conflicted = true;
        }
        if (conflicted) {
          conflict++;
          toast(`⚠ Xung đột khi đồng bộ: ${job.method} — thao tác tại quầy đã thay đổi trạng thái bàn`, "error");
          return;
        }
        origDb[job.method].apply(window.RFDB, job.args);
        ok++;
      } catch (e) {
        failed++;
        toast(`⚠ Đồng bộ thất bại (${job.method}): ${e.message}`, "error");
      }
    });
    if (ok) toast(`🔄 Đã đồng bộ ${ok} thao tác xếp hàng`, "success");
    if (conflict || failed) toast(`${conflict + failed} thao tác cần kiểm tra lại tại quầy`, "warn");
    app.render();
  }

  /* ---------- Router ---------- */
  const routes = {
    "/floor": { title: "Sân bida", render: (el) => window.RFViewFloor.render(el) },
    "/score": { title: "Chấm điểm QR", render: (el) => window.RFViewScore.render(el) },
    "/reports": { title: "Báo cáo doanh thu", render: (el) => window.RFViewReports.render(el) },
    "/admin": { title: "Quản trị", render: (el) => window.RFViewAdmin.render(el) },
  };

  function route() {
    const hash = location.hash.replace(/^#/, "") || "/floor";

    if (hash.startsWith("/qr/")) {
      const sessionId = hash.split("/")[2];
      document.getElementById("view-title").textContent = "Chấm điểm — quét QR";
      document.querySelectorAll(".nav-item").forEach((a) => a.classList.remove("active"));
      window.RFViewScore.renderQR(document.getElementById("view"), sessionId);
      updateNavBadge();
      return;
    }

    const base = "/" + hash.replace(/^\//, "").split("/")[0];
    const r = routes[base] || routes["/floor"];
    document.getElementById("view-title").textContent = r.title;
    document.querySelectorAll(".nav-item").forEach((a) => {
      a.classList.toggle("active", a.dataset.route === base);
    });
    r.render(document.getElementById("view"));
    updateNavBadge();
  }

  function updateNavBadge() {
    const n = window.RFDB.getTables().filter((t) => t.status === "open").length;
    const badge = document.getElementById("nav-open-count");
    badge.textContent = n;
    badge.classList.toggle("hide", n === 0);
  }

  /* ---------- Realtime ticker: đồng hồ nhảy dây liên tục ---------- */
  function tick() {
    document.querySelectorAll(".table-card[data-id]").forEach((card) => {
      const t = window.RFDB.getTable(card.dataset.id);
      if (!t || t.status !== "open") return;
      const clock = card.querySelector(".table-clock");
      const fee = card.querySelector(".table-rate b");
      if (clock) clock.textContent = window.RFU.clockLabel(t);
      if (fee) fee.textContent = window.RFU.money(window.RFDB.computeTableFee(t, window.RFDB.tableElapsed(t).minutes, window.RFDB.getConfig()));
    });
    updateNavBadge();
  }
  setInterval(tick, 1000);

  /* ---------- Bộ chọn giao diện (theme) ---------- */
  const THEMES = [
    { id: "bida-xanh", name: "Mài Xanh", desc: "Bida truyền thống — nỉ xanh + vàng đồng", swatches: ["#0d3b2a", "#176b48", "#e8b54a"] },
    { id: "bida-dem", name: "Đêm Neon", desc: "Bóng đêm — glassmorphism + grid điện tử", swatches: ["#0a1430", "#1c2f66", "#5fd0ff"] },
    { id: "bida-go", name: "Gỗ Ấm", desc: "Gỗ amber — ấm cúng như quán cà phê", swatches: ["#2e2118", "#6b4c2e", "#f0a83c"] },
    { id: "bida-do", name: "Nỉ Đỏ", desc: "Billiards đỏ — nỉ đỏ đậm chất bida", swatches: ["#3d1212", "#7a2424", "#ffb84d"] },
    { id: "bida-bac", name: "Bạc Nhạt", desc: "Tông sáng — white card, điểm xám", swatches: ["#eef4ee", "#c9ddcb", "#b8862a"] },
    { id: "bida-mint", name: "Xanh Lá", desc: "Mint tươi — căng sáng, mát lành", swatches: ["#123a2e", "#237d5c", "#8fe3b0"] },
    { id: "bida-den", name: "Đen Vàng", desc: "Hoàng gia — đen kim loại + vàng", swatches: ["#121210", "#3a3a30", "#e8b54a"] },
    { id: "bida-tim", name: "Tím Đêm", desc: "Quán đêm — ánh tím lấp lánh", swatches: ["#1a0f2e", "#3d2861", "#c9a8ff"] },
  ];
  const THEME_KEY = "rfbida.theme";

  function applyTheme(id) {
    const t = THEMES.find((x) => x.id === id) || THEMES[0];
    document.documentElement.setAttribute("data-theme", t.id);
    try { localStorage.setItem(THEME_KEY, t.id); } catch (e) {}
    window.RFU.toast(`Đã chuyển giao diện: ${t.name}`, "success");
  }

  function openThemePicker() {
    const cur = document.documentElement.getAttribute("data-theme") || "bida-xanh";
    window.RFU.modal({
      title: "🎨 Giao diện — chọn phong cách bida",
      body: `<p class="muted" style="font-size:13px;margin-bottom:14px">Chọn một giao diện để trang web thêm sinh động. Thiết lập được lưu automatik.</p>
        <div class="theme-grid" id="theme-grid">
          ${THEMES.map((t) => `
            <div class="theme-card ${t.id === cur ? "active" : ""}" data-theme-id="${t.id}">
              <div class="theme-swatch">${t.swatches.map((c) => `<span style="background:${c}"></span>`).join("")}</div>
              <div class="theme-name">${t.name}</div>
              <div class="theme-desc">${t.desc}</div>
            </div>`).join("")}
        </div>`,
      footer: `<button class="btn" data-close>Đóng</button>`,
      onMount: (m, c) => {
        m.querySelector("#theme-grid").addEventListener("click", (ev) => {
          const card = ev.target.closest("[data-theme-id]");
          if (!card) return;
          const id = card.dataset.themeId;
          applyTheme(id);
          m.querySelectorAll(".theme-card").forEach((cc) => cc.classList.toggle("active", cc === card));
        });
      },
    });
  }

  /* ---------- Role select — chuyển tài khoản phải nhập đúng mật khẩu ---------- */
  let roleReady = false;
  function initRole() {
    const sel = document.getElementById("role-select");
    window.RFDB.getUsers().forEach((u) => {
      const opt = document.createElement("option");
      opt.value = u.id;
      opt.textContent = u.name + " — " + (u.role === "manager" ? "Quản lý" : "Nhân viên");
      sel.appendChild(opt);
    });
    sel.onchange = () => {
      const targetId = sel.value;
      if (targetId === window.RFDB.currentUser().id) return;
      app.loginAs(targetId);
    };
    roleReady = true;
    syncRole();
  }

  /* ---------- Đăng nhập vào tài khoản khác (phải nhập đúng mật khẩu) ---------- */
  app.loginAs = function (targetId) {
    const target = window.RFDB.getUsers().find((u) => u.id === targetId);
    if (!target) return;
    // tài khoản chưa có mật khẩu → không mở modal đăng nhập
    if (!window.RFDB.hasPassword(targetId)) {
      toast(`Tài khoản ${target.name} chưa đặt mật khẩu — vui lòng thiết lập từ Quản trị → Phân quyền`, "warn");
      syncRole();
      return;
    }
    window.RFU.modal({
      title: `🔐 Đăng nhập — ${target.name}`,
      body: `<p class="confirm-text">Chuyển sang tài khoản <b>${window.RFU.escapeHtml(target.name)}</b>. Hãy nhập đúng mật khẩu của tài khoản này.</p>
        <label class="field">Mật khẩu</label>
        <input type="password" id="login-pw" placeholder="Nhập mật khẩu" autocomplete="off">`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="login-ok">Đăng nhập</button>`,
      onMount: (m, c) => {
        const submit = () => {
          const pw = m.querySelector("#login-pw").value;
          if (!window.RFDB.verifyLogin(targetId, pw)) {
            toast("Mật khẩu sai — không đăng nhập được", "error");
            m.querySelector("#login-pw").value = "";
            m.querySelector("#login-pw").focus();
            return;
          }
          window.RFDB.setCurrentUser(targetId);
          toast(`Đã đăng nhập — ${target.name}`, "success");
          c();
          app.render();
        };
        m.querySelector("#login-ok").onclick = submit;
        m.querySelector("#login-pw").addEventListener("keydown", (e) => {
          if (e.key === "Enter") submit();
        });
      },
      onClose: () => syncRole(), // hủy/sai → chọn lại về tài khoản đang dùng
    });
  };

  function syncRole() {
    const sel = document.getElementById("role-select");
    if (!sel || !roleReady) return;
    // nạp tài khoản mới (tạo từ Quản trị) vào sidebar nếu danh sách thay đổi
    const users = window.RFDB.getUsers();
    if (sel.options.length !== users.length) {
      const curId = window.RFDB.currentUser().id;
      sel.innerHTML = "";
      users.forEach((u) => {
        const opt = document.createElement("option");
        opt.value = u.id;
        opt.textContent = u.name + " — " + (u.role === "manager" ? "Quản lý" : "Nhân viên");
        sel.appendChild(opt);
      });
      sel.value = curId;
    }
    const cur = window.RFDB.currentUser();
    sel.value = cur.id;
    const hint = document.getElementById("role-hint");
    if (hint) {
      hint.textContent = cur.role === "manager"
        ? "⚠ Quyền cao: báo cáo, tồn kho, audit, cấu hình."
        : "ℹ Chỉ thao tác bàn/order/chốt ca.";
    }
  }

  /* ---------- Offline pill ---------- */
  document.addEventListener("click", (ev) => {
    const pill = ev.target.closest("#offline-pill");
    if (pill) app.setOffline(!app.offline);
  });

  app.render = function () { route(); syncRole(); };
  window.addEventListener("hashchange", app.render);
  window.addEventListener("rfbida:dbchange", () => { /* ticker + badge tự cập nhật */ });

  document.addEventListener("DOMContentLoaded", () => {
    // áp dụng theme đã lưu
    const saved = (function () { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } })();
    document.documentElement.setAttribute("data-theme", saved || "bida-xanh");
    initRole();
    route();
  });

  document.addEventListener("click", (ev) => {
    if (ev.target.closest("#theme-btn")) openThemePicker();
  });

  window.RFAPP = app;
})();
