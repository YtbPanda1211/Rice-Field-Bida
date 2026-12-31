/* ============================================================
   Rice Field Bida — Data Layer (mock backend / DB)
   Lưu cục bộ (localStorage) mô phỏng backend: bảng dữ liệu riêng,
   transaction atomic khi chốt bill, audit trail bắt buộc.
   ============================================================ */
(function () {
  "use strict";
  const LS_KEY = "rfbida.db.v1";

  const seedProducts = [
    { id: "p1", name: "Nước ngọt Coca", category: "Nước ngọt", price: 15000, cost: 9000, unit: "chai", stock: 40 },
    { id: "p2", name: "Nước ngọt Sprite", category: "Nước ngọt", price: 15000, cost: 9000, unit: "chai", stock: 36 },
    { id: "p3", name: "Nước ép trái cây", category: "Nước ngọt", price: 25000, cost: 14000, unit: "ly", stock: 20 },
    { id: "p4", name: "Trà đá", category: "Trà", price: 8000, cost: 3000, unit: "ly", stock: 100 },
    { id: "p5", name: "Cà phê sữa đá", category: "Cà phê", price: 15000, cost: 7000, unit: "ly", stock: 80 },
    { id: "p6", name: "Cà phê đen đá", category: "Cà phê", price: 12000, cost: 5500, unit: "ly", stock: 60 },
    { id: "p7", name: "Bia Hà Nội", category: "Bia", price: 25000, cost: 16000, unit: "chai", stock: 48 },
    { id: "p8", name: "Bia SAN MIGUEL", category: "Bia", price: 45000, cost: 32000, unit: "chai", stock: 24 },
    { id: "p9", name: "Khoai tây chiên", category: "Đồ ăn", price: 35000, cost: 18000, unit: "khẩu phần", stock: 30 },
    { id: "p10", name: "Thim muối", category: "Đồ ăn", price: 5000, cost: 1500, unit: "khẩu phần", stock: 60 },
  ];

  const seedTables = [
    { id: "t1", name: "Bàn 1", type: "pool", rate: 40000, status: "idle" },
    { id: "t2", name: "Bàn 2", type: "pool", rate: 40000, status: "idle" },
    { id: "t3", name: "Bàn 3", type: "pool", rate: 45000, status: "idle" },
    { id: "t4", name: "Bàn 4", type: "pool", rate: 45000, status: "idle" },
    { id: "t5", name: "Bàn 5", type: "carom", rate: 60000, status: "idle" },
    { id: "t6", name: "Bàn 6", type: "carom", rate: 60000, status: "idle" },
    { id: "t7", name: "Phòng VIP 7", type: "vip", rate: 120000, status: "idle" },
    { id: "t8", name: "Phòng VIP 8", type: "vip", rate: 150000, status: "idle" },
  ];

  function nowTs() { return Date.now(); }

  // hash đơn giản (demo) — production cần hashing thật (bcrypt/argon2) ở backend
  function hashPw(pw) {
    let h = 5381;
    for (let i = 0; i < String(pw).length; i++) h = ((h << 5) + h + String(pw).charCodeAt(i)) >>> 0;
    return "h" + h.toString(16);
  }

  function defaultDb() {
    return {
      products: JSON.parse(JSON.stringify(seedProducts)),
      tables: JSON.parse(JSON.stringify(seedTables)),
      bills: [],          // mọi hóa đơn (mở + đã chốt)
      sessions: [],       // phiên chấm điểm theo bàn
      stockLogs: [],      // biến động kho
      audit: [],          // audit trail
      customers: [],      // khách quen / công nợ
      users: [
        { id: "u1", name: "Minh (Thu ngân)", role: "staff" },
        { id: "u2", name: "Hùng (Thu ngân)", role: "staff" },
        { id: "u3", name: "Anh Trưởng quỹ", role: "manager" },
      ],
      passwords: {
        u1: hashPw("123456"), u2: hashPw("123456"), u3: hashPw("123456"),
      }, // mật khẩu demo mặc định: 123456
      config: {
        blockMinutes: 15,        // tính theo block 15 phút, làm tròn lên
        roundUp: true,
        peakFrom: 19,            // giờ cao điểm từ
        peakTo: 24,
        peakMultiplier: 1.5,
        sessionsPerTable: 1,     // mỗi bàn 1 phiên QR
        scoreRateLimitMs: 800,   // giới hạn tần suất chấm điểm
        reopenLockMinutes: 30,   // thời gian khóa sau chốt
      },
      counters: { bill: 1, session: 1, stockLog: 1 },
      version: 1,
      currentUserId: "u1",
    };
  }

  let db = load();

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = defaultDb();
        // merge để đảm bảo field mới không bị thiếu
        const merged = Object.assign(base, parsed, {
          config: Object.assign(base.config, parsed.config || {}),
          counters: Object.assign(base.counters, parsed.counters || {}),
        });
        // không tự cấp mật khẩu mặc định: tài khoản chưa có mật khẩu thì trống
        if (!merged.passwords) merged.passwords = {};
        return merged;
      }
    } catch (e) { /* corrupted -> reseed */ }
    return defaultDb();
  }

  function persist() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(db)); } catch (e) {}
    // dispatch event cho các view cập nhật realtime
    window.dispatchEvent(new CustomEvent("rfbida:dbchange", { detail: { version: db.version++ } }));
  }

  /* ---------- helpers ---------- */
  function nextId(prefix) {
    db.counters[prefix] = (db.counters[prefix] || 0) + 1;
    return prefix + String(db.counters[prefix]).padStart(3, "0");
  }

  function audit(actor, action, details, reason) {
    db.audit.unshift({
      id: nextId("AUD"), ts: nowTs(), actor, action, details: details || "", reason: reason || "",
    });
    if (db.audit.length > 500) db.audit.length = 500;
  }

  /* ---------- Xóa lịch sử audit ---------- */
  function deleteAuditEntry(id, actor, reason) {
    const i = db.audit.findIndex((a) => a.id === id);
    if (i < 0) throw new Error("Dòng audit không tồn tại");
    const removed = db.audit[i];
    db.audit.splice(i, 1);
    audit(actor, "AUDIT_DELETE", `Xóa dòng audit: ${removed.action} — ${removed.details || "(trống)"}`, reason || "Xóa theo yêu cầu quản trị");
    persist();
    return removed;
  }

  function clearAudit(actor, reason) {
    const n = db.audit.length;
    db.audit = [];
    audit(actor, "AUDIT_CLEAR", `Xóa toàn bộ lịch sử audit — ${n} dòng`, reason || "Xóa theo yêu cầu quản trị");
    persist();
    return n;
  }

  function logStock(type, productId, qty, ref) {
    db.stockLogs.unshift({
      ts: nowTs(), type, productId, qty, ref: ref || "",
    });
    if (db.stockLogs.length > 500) db.stockLogs.length = 500;
  }

  function sumItems(items) { return (items || []).reduce((s, i) => s + i.price * i.qty, 0); }
  function sumSurcharges(surcharges) { return (surcharges || []).reduce((s, i) => s + i.amount, 0); }

  /* ---------- Tables ---------- */
  function getTables() { return db.tables; }
  function getTable(id) { return db.tables.find((t) => t.id === id); }

  function deleteTable(tableId, actor) {
    const t = getTable(tableId);
    if (!t) throw new Error("Bàn không tồn tại");
    if (t.status === "open") throw new Error("Bàn đang mở — phải chốt bill trước mới được xóa");
    const bill = db.bills.find((b) => b.id === t.billId);
    if (bill && bill.status === "open") throw new Error("Bill đang mở — chốt bill trước");
    db.tables = db.tables.filter((x) => x.id !== tableId);
    // xoá phiên QR gắn với bàn
    db.sessions = db.sessions.filter((s) => s.tableId !== tableId);
    audit(actor, "DELETE_TABLE", `Xóa bàn ${t.name}`, "Quản trị → Bàn & giá");
    persist();
  }

  function openTable(tableId, actor, opts) {
    const t = getTable(tableId);
    if (!t) throw new Error("Không tìm thấy bàn");
    if (t.status === "open") throw new Error("Bàn đã đang mở, đừng mở trùng");
    t.status = "open";
    t.startTime = nowTs();
    t.pauseAccum = 0;
    t.pausedAt = null;
    t.billId = nextId("B");
    const bill = {
      id: t.billId, tableId, tableName: t.name, openTime: t.startTime,
      status: "open", items: [], surcharges: [], discount: 0,
      payment: null, closedTime: null, closeReason: "", customer: null,
      version: 1, packageId: null,
    };
    db.bills.unshift(bill);
    // phiên QR mới gắn theo vòng đời bàn
    const session = {
      id: nextId("S"), tableId, status: "open",
      mode: t.type === "carom" ? "carom" : "pool",
      round: 1, entries: [], createdAt: nowTs(), lockedAt: null,
    };
    db.sessions.unshift(session);
    t.sessionId = session.id;
    audit(actor, "OPEN_TABLE", `Mở bàn ${t.name}`, (opts && opts.reason) || "");
    persist();
    return { bill, session };
  }

  function closeTable(tableId, actor, opts) {
    const t = getTable(tableId);
    if (!t) throw new Error("Không tìm thấy bàn");
    if (t.status !== "open") throw new Error("Bàn không ở trạng thái mở");
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    if (!bill) throw new Error("Không tìm thấy hóa đơn mở của bàn");

    // ===== atomic close: khóa giao dịch =====
    const snapshotVersion = bill.version;
    bill._closing = true; // mutex mô phỏng lock
    try {
      // giải pause nếu đang tạm dừng
      if (t.pausedAt) { t.pauseAccum += nowTs() - t.pausedAt; t.pausedAt = null; }
      const elapsedMs = nowTs() - t.startTime - t.pauseAccum;
      const minutes = elapsedMs / 60000;
      const fee = computeTableFee(t, minutes, db.config);
      const pkg = bill.packageId || 0;
      bill.totals = { minutes, tableFee: fee, itemTotal: sumItems(bill.items), surchargeTotal: sumSurcharges(bill.surcharges), packageAmount: pkg };
      bill.total = bill.totals.tableFee + bill.totals.itemTotal + bill.totals.surchargeTotal + pkg - bill.discount;
      if (bill.total < 0) bill.total = 0;
      bill.status = "closed";
      bill.closedTime = nowTs();
      bill.closeReason = (opts && opts.reason) || "";
      bill.customer = opts && opts.customer ? opts.customer : bill.customer;
      bill.payment = { cash: opts.cash || 0, transfer: opts.transfer || 0, debt: opts.debt || 0, discount: bill.discount };
      if (bill.customer && opts.debt) {
        const c = db.customers.find((c) => c.id === bill.customer);
        if (c) { c.balance += opts.debt; c.history = c.history || []; c.history.push({ ts: nowTs(), type: "nợ", amount: opts.debt, billId: bill.id }); }
      }
      bill.version += 1;
      t.status = "closed";
      t.closedAt = nowTs();
      // khóa phiên QR sau chốt
      const s = db.sessions.find((s) => s.id === t.sessionId);
      if (s) { s.status = "locked"; s.lockedAt = nowTs(); }
      audit(actor, "CLOSE_BILL", `Chốt bill bàn ${t.name}: ${bill.total}đ`, (opts && opts.reason) || "");
      persist();
      return bill;
    } finally {
      bill._closing = false;
    }
  }

  function computeTableFee(t, minutes, cfg) {
    const hour = t.rate;
    const blocks = cfg.roundUp
      ? Math.ceil(minutes / cfg.blockMinutes)
      : Math.floor(minutes / cfg.blockMinutes);
    let base = (blocks / (60 / cfg.blockMinutes)) * hour;
    // giờ cao điểm
    const now = new Date();
    const h = now.getHours() + now.getMinutes() / 60;
    if (h >= cfg.peakFrom || h < cfg.peakTo % 24) base *= cfg.peakMultiplier;
    return Math.round(base / 1000) * 1000;
  }

  function tableElapsed(t) {
    if (t.status !== "open") return { minutes: 0, running: false };
    let end = nowTs();
    if (t.pausedAt) end = t.pausedAt;
    const minutes = Math.max(0, (end - t.startTime - t.pauseAccum)) / 60000;
    return { minutes, running: !t.pausedAt };
  }

  /* Đóng bàn: chốt bill (nếu đang mở) và reset bàn về trạng thái Trống */
  function resetTableToIdle(tableId, actor, reason) {
    const t = getTable(tableId);
    if (!t) throw new Error("Không tìm thấy bàn");
    if (t.status === "idle") throw new Error("Bàn đang ở trạng thái Trống");
    if (t.status === "closed") throw new Error("Bàn đã chốt — dùng “Mở lại” hoặc “Bàn mới”");
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    const hadBill = !!bill;
    // nếu có bill mở → chốt tự động, giữ doanh thu
    if (bill) {
      if (t.pausedAt) { t.pauseAccum += nowTs() - t.pausedAt; t.pausedAt = null; }
      const minutes = Math.max(0, (nowTs() - t.startTime - t.pauseAccum)) / 60000;
      const fee = computeTableFee(t, minutes, db.config);
      const pkg = bill.packageId || 0;
      bill.totals = { minutes, tableFee: fee, itemTotal: sumItems(bill.items), surchargeTotal: sumSurcharges(bill.surcharges), packageAmount: pkg };
      bill.total = bill.totals.tableFee + bill.totals.itemTotal + bill.totals.surchargeTotal + pkg - bill.discount;
      if (bill.total < 0) bill.total = 0;
      bill.status = "closed";
      bill.closedTime = nowTs();
      bill.closeReason = (reason || "Đóng bàn — reset về Trống");
      bill.payment = { cash: 0, transfer: 0, debt: 0, discount: bill.discount, paymentLabel: "Đóng bàn — chưa thu" };
      bill.autoClosed = true;
      bill.version += 1;
      const s = db.sessions.find((s) => s.id === t.sessionId);
      if (s) { s.status = "locked"; s.lockedAt = nowTs(); }
    }
    // reset bàn về Trống
    t.status = "idle";
    t.billId = null;
    t.sessionId = null;
    t.startTime = null;
    t.pauseAccum = 0;
    t.pausedAt = null;
    t.closedAt = nowTs();
    audit(actor, "RESET_TABLE", `Đóng bàn ${t.name} → Trống${hadBill ? " (bill đã chốt tự động)" : ""}`, reason || "");
    persist();
    return { table: t, bill: bill || null };
  }

  function togglePause(tableId, actor) {
    const t = getTable(tableId);
    if (!t || t.status !== "open") throw new Error("Bàn không mở");
    if (t.pausedAt) {
      t.pauseAccum += nowTs() - t.pausedAt;
      t.pausedAt = null;
      audit(actor, "RESUME_TIME", `Tạm dừng xong — bàn ${t.name}`);
    } else {
      t.pausedAt = nowTs();
      audit(actor, "PAUSE_TIME", `Tạm dừng giờ bàn ${t.name}`);
    }
    persist();
  }

  /* ---------- Orders / inventory ---------- */
  function addOrder(tableId, productId, qty, actor) {
    const t = getTable(tableId);
    if (!t || t.status !== "open") throw new Error("Bàn chưa mở");
    const p = db.products.find((p) => p.id === productId);
    if (!p) throw new Error("Không tìm thấy món");
    if (p.stock < qty) throw new Error(`Tồn kho chỉ còn ${p.stock} — không đủ bán (chống tồn kho âm)`);
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    if (!bill) throw new Error("Không tìm thấy hóa đơn");
    const line = bill.items.find((i) => i.productId === productId);
    if (line) line.qty += qty;
    else bill.items.push({ productId, name: p.name, price: p.price, qty, addedAt: nowTs() });
    p.stock -= qty;
    logStock("BÁN", productId, -qty, `bàn ${t.name} · bill ${bill.id}`);
    audit(actor, "ADD_ITEM", `Bàn ${t.name} + ${qty} ${p.name}`);
    persist();
    return bill;
  }

  function cancelItem(tableId, lineId, qty, actor, reason) {
    const t = getTable(tableId);
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    const line = bill.items.find((i) => i.id === lineId);
    if (!line) throw new Error("Món không tồn tại");
    const q = Math.min(qty, line.qty);
    const p = db.products.find((p) => p.id === line.productId);
    line.qty -= q;
    if (line.qty <= 0) bill.items = bill.items.filter((i) => i.id !== lineId);
    if (p) { p.stock += q; logStock("TRẢ", p.id, q, `bàn ${t.name} · hủy món`); }
    audit(actor, "CANCEL_ITEM", `Bàn ${t.name} − ${q} ${line.name}`, reason || "");
    persist();
  }

  function addSurcharge(tableId, label, amount, actor) {
    const t = getTable(tableId);
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    bill.surcharges.push({ id: nextId("A"), label, amount });
    audit(actor, "SURCHARGE", `Bàn ${t.name} + phụ phí ${label} ${amount}đ`);
    persist();
  }

  function applyDiscount(tableId, amount, actor, reason) {
    const t = getTable(tableId);
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    if (amount < 0 || amount > billRunningTotal(bill)) throw new Error("Mức giảm giá không hợp lệ");
    bill.discount = amount;
    audit(actor, "DISCOUNT", `Bàn ${t.name} giảm giá ${amount}đ`, reason || "");
    persist();
  }

  function applyPackage(tableId, packagePrice, actor) {
    const t = getTable(tableId);
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    bill.packageId = packagePrice;
    audit(actor, "PACKAGE", `Bàn ${t.name} áp gói giờ trả trước ${packagePrice}đ`);
    persist();
  }

  function billRunningTotal(bill) {
    const table = getTable(bill.tableId);
    const fee = table ? computeTableFee(table, tableElapsed(table).minutes, db.config) : 0;
    return fee + sumItems(bill.items) + sumSurcharges(bill.surcharges) + (bill.packageId || 0) - bill.discount;
  }

  function reopenBill(tableId, actor, reason) {
    const t = getTable(tableId);
    if (t.status !== "closed") throw new Error("Bàn không ở trạng thái đã chốt");
    const bill = db.bills.find((b) => b.id === t.billId);
    if (!bill) throw new Error("Không tìm thấy bill");
    if (nowTs() - t.closedAt < db.config.reopenLockMinutes * 60000)
      throw new Error("Bill đang ở chế độ khóa — vui lòng chờ hoặc dùng hoàn tác có lý do");
    bill.status = "open";
    bill.closedTime = null;
    t.status = "open";
    t.startTime = nowTs();
    t.pauseAccum = 0;
    audit(actor, "REOPEN_BILL", `Mở lại bill bàn ${t.name}`, reason || "");
    persist();
  }

  /* ---------- Transfer / merge / split ---------- */
  function transferTable(fromId, toId, mode, actor) {
    // mode: keep-time (giữ mốc giờ) | recalc (tính lại theo giá bàn mới)
    const from = getTable(fromId), to = getTable(toId);
    if (!from || !to) throw new Error("Bàn không tồn tại");
    if (to.status === "open") throw new Error("Bàn nhận đã đang mở");
    const fromBill = db.bills.find((b) => b.id === from.billId && b.status === "open");
    const elapsed = tableElapsed(from);
    to.status = "open";
    to.startTime = mode === "keep-time" ? from.startTime : nowTs();
    to.pauseAccum = mode === "keep-time" ? from.pauseAccum : 0;
    to.pausedAt = null;
    to.billId = fromBill.id;
    fromBill.tableId = to.id;
    fromBill.tableName = to.name;
    if (mode === "recalc") { fromBill.items = fromBill.items; }
    from.status = "idle";
    from.billId = null;
    audit(actor, "TRANSFER", `Chuyển bàn ${from.name} → ${to.name} (${mode === "keep-time" ? "giữ mốc giờ" : "tính lại giá"})`);
    persist();
  }

  function mergeBills(keepTableId, giveTableId, actor) {
    const keep = getTable(keepTableId), give = getTable(giveTableId);
    const keepBill = db.bills.find((b) => b.id === keep.billId && b.status === "open");
    const giveBill = db.bills.find((b) => b.id === give.billId && b.status === "open");
    if (!keepBill || !giveBill) throw new Error("Cần 2 bill đang mở để gộp");
    keepBill.items.push(...giveBill.items.map((i) => Object.assign({}, i, { id: nextId("L") })));
    keepBill.surcharges.push(...giveBill.surcharges);
    giveBill.status = "closed";
    giveBill.closedTime = nowTs();
    giveBill.closeReason = "Gộp vào bill " + keep.name;
    give.status = "idle";
    give.billId = null;
    audit(actor, "MERGE_BILL", `Gộp bill ${give.name} → ${keep.name}`);
    persist();
  }

  function splitBill(tableId, lineIds, actor, reason) {
    const t = getTable(tableId);
    const bill = db.bills.find((b) => b.id === t.billId && b.status === "open");
    const moving = bill.items.filter((i) => lineIds.includes(i.id));
    if (!moving.length) throw new Error("Chọn ít nhất 1 món để tách");
    bill.items = bill.items.filter((i) => !lineIds.includes(i.id));
    const newBill = {
      id: nextId("B"), tableId: t.id, tableName: t.name + " (tách)", openTime: nowTs(),
      status: "open", items: moving.map((i) => Object.assign({}, i, { id: nextId("L") })),
      surcharges: [], discount: 0, payment: null, closedTime: null, version: 1, splitFrom: bill.id,
    };
    db.bills.unshift(newBill);
    audit(actor, "SPLIT_BILL", `Tách bill bàn ${t.name} — ${moving.length} món`, reason || "");
    persist();
    return newBill;
  }

  /* ---------- Customers ------------- */
  function findCustomer(q) {
    q = (q || "").trim();
    if (!q) return null;
    return db.customers.find((c) => c.name === q || c.phone === q) ||
      db.customers.find((c) => c.name.includes(q) || (c.phone || "").includes(q));
  }
  function saveCustomer(c) {
    if (c.id) {
      const i = db.customers.findIndex((x) => x.id === c.id);
      if (i >= 0) db.customers[i] = c;
    } else {
      c.id = nextId("K");
      c.balance = c.balance || 0;
      c.history = c.history || [];
      db.customers.push(c);
    }
    audit("system", "CUSTOMER", `Thêm/cập nhật khách quen ${c.name}`);
    persist();
    return c;
  }
  function getCustomers() { return db.customers; }

  /* ---------- Score sessions (QR) ---------- */
  function getSession(id) { return db.sessions.find((s) => s.id === id); }
  function getSessionByTable(tableId) { return db.sessions.find((s) => s.tableId === tableId); }

  function addScore(sessionId, player, delta, actor, note) {
    const s = getSession(sessionId);
    if (!s) throw new Error("Phiên không tồn tại");
    if (s.status !== "open") throw new Error("Phiên đã khóa — khách sau không ghi đè được lịch sử");
    // giới hạn tần suất chống spam
    const last = s.entries[s.entries.length - 1];
    if (last && nowTs() - last.ts < db.config.scoreRateLimitMs)
      throw new Error("Quá nhanh — vui lòng chờ một chút (chống spam)");
    if (!player || !player.trim()) throw new Error("Chọn tên người chơi trước khi cộng/trừ");
    if (delta === 0) throw new Error("Điểm phải khác 0");
    s.entries.push({ id: nextId("E"), ts: nowTs(), player: player.trim(), delta, note: note || "" });
    audit(actor || "guest", "SCORE", `Bàn ${s.tableId} +/- ${delta} (${player})`);
    persist();
    return s;
  }

  function undoScore(sessionId, entryId, actor) {
    const s = getSession(sessionId);
    const i = s.entries.findIndex((e) => e.id === entryId);
    if (i < 0) throw new Error("Dòng điểm không tồn tại");
    if (s.status !== "open") throw new Error("Phiên đã khóa — không hoàn tác");
    const removed = s.entries.splice(i, 1)[0];
    audit(actor || "guest", "UNDO_SCORE", `Hoàn tác lượt ${removed.player} ${removed.delta}đ`);
    persist();
    return s;
  }

  function resetSession(sessionId, actor, reason) {
    const s = getSession(sessionId);
    s.entries = [];
    s.round += 1;
    audit(actor || "guest", "RESET_ROUND", `Reset ván ${s.round - 1} — bàn ${s.tableId}`, reason || "");
    persist();
  }

  function setSessionMode(sessionId, mode, actor) {
    const s = getSession(sessionId);
    s.mode = mode;
    audit(actor || "guest", "SET_MODE", `Chuyển chế độ bàn ${s.tableId} → ${mode}`);
    persist();
  }

  function playerScores(s) {
    if (typeof s === "string") s = getSession(s);
    if (!s) return [];
    const map = {};
    s.entries.forEach((e) => { map[e.player] = (map[e.player] || 0) + e.delta; });
    return Object.entries(map).map(([name, score]) => ({ name, score }))
      .sort((a, b) => b.score - a.score);
  }

  /* ---------- Inventory management ---------- */
  function getProducts() { return db.products; }
  function getProduct(id) { return db.products.find((p) => p.id === id); }
  function adjustStock(productId, newStock, actor, kind, note) {
    const p = getProduct(productId);
    const delta = newStock - p.stock;
    p.stock = newStock;
    logStock(kind || "KIỂM KÊ", productId, delta, note || "");
    audit(actor, "STOCK_ADJUST", `${p.name}: ${delta > 0 ? "+" : ""}${delta} (còn ${newStock})`, note || "");
    persist();
  }

  function deleteProduct(productId, actor) {
    const i = db.products.findIndex((p) => p.id === productId);
    if (i < 0) throw new Error("Món không tồn tại");
    const p = db.products[i];
    db.products.splice(i, 1);
    audit(actor, "DELETE_PRODUCT", `Xóa món ${p.name}`, "Quản trị → Danh mục & giá");
    persist();
  }

  function deleteCustomer(customerId, actor) {
    const i = db.customers.findIndex((c) => c.id === customerId);
    if (i < 0) throw new Error("Khách không tồn tại");
    const c = db.customers[i];
    db.customers.splice(i, 1);
    audit(actor, "DELETE_CUSTOMER", `Xóa khách quen ${c.name}`, "Quản trị → Khách quen");
    persist();
  }

  function deleteUser(userId, actor) {
    const i = db.users.findIndex((u) => u.id === userId);
    if (i < 0) throw new Error("Tài khoản không tồn tại");
    if (userId === db.currentUserId) throw new Error("Không xóa được tài khoản đang hoạt động");
    const u = db.users[i];
    if (db.users.length <= 1) throw new Error("Cần giữ ít nhất 1 tài khoản");
    db.users.splice(i, 1);
    audit(actor, "DELETE_USER", `Xóa tài khoản ${u.name}`, "Quản trị → Phân quyền");
    persist();
  }

  /* ---------- Config / users ---------- */
  function getConfig() { return db.config; }
  function saveConfig(patch, actor) {
    Object.assign(db.config, patch);
    audit(actor, "CONFIG", "Cập nhật cấu hình tính tiền/quản lý");
    persist();
  }
  function getUsers() { return db.users; }
  function setUser(id, role, actor) {
    const u = db.users.find((u) => u.id === id);
    if (u) { u.role = role; audit(actor, "USER_ROLE", `Thay đổi vai trò ${u.name} → ${role}`); persist(); }
  }

  /* ---------- Tạo tài khoản mới ---------- */
  function createUser(data, actor) {
    const name = String(data.name || "").trim();
    if (!name) throw new Error("Tên tài khoản không được bỏ trống");
    if (db.users.some((u) => u.name === name)) throw new Error("Đã có tài khoản trùng tên này");
    const role = data.role || "staff";
    if (!["staff", "manager"].includes(role)) throw new Error("Vai trò không hợp lệ");
    let pw = data.password !== undefined && data.password !== null ? String(data.password).trim() : "";
    // trống = không có mật khẩu; nhập thì phải ít nhất 4 ký tự
    if (pw && pw.length < 4) throw new Error("Mật khẩu phải ít nhất 4 ký tự");
    const u = { id: nextId("U"), name, role };
    db.users.push(u);
    db.passwords[u.id] = pw ? hashPw(pw) : null; // null = không có mật khẩu
    audit(actor, "USER_CREATE", `Tạo tài khoản mới ${u.name} (${role === "manager" ? "Quản lý" : "Nhân viên"})`, "Quản trị → Phân quyền");
    persist();
    return u;
  }

  /* ---------- Auth ---------- */
  function verifyLogin(userId, pw) {
    const u = db.users.find((x) => x.id === userId);
    if (!u) return false;
    const stored = db.passwords[userId];
    if (!stored) return false; // tài khoản chưa đặt mật khẩu → không đăng nhập được
    const ok = stored === hashPw(pw || "");
    audit(ok ? u.name : "vô danh", ok ? "LOGIN" : "LOGIN_FAILED",
      `${ok ? "Đăng nhập thành công" : "Đăng nhập thất bại"} — tài khoản ${u.name}`, "");
    persist();
    return ok;
  }

  function updateUser(userId, patch, actor) {
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new Error("Tài khoản không tồn tại");
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new Error("Tên tài khoản không được bỏ trống");
      u.name = name;
    }
    if (patch.role !== undefined) {
      if (!["staff", "manager"].includes(patch.role)) throw new Error("Vai trò không hợp lệ");
      u.role = patch.role;
    }
    if (patch.newPassword !== undefined && patch.newPassword !== null && String(patch.newPassword).length > 0) {
      const pw = String(patch.newPassword);
      if (pw.length < 4) throw new Error("Mật khẩu phải ít nhất 4 ký tự");
      db.passwords[userId] = hashPw(pw);
    }
    const changed = ["Tên", "Vai trò", "Mật khẩu"].filter((k) => {
      if (k === "Tên") return patch.name !== undefined;
      if (k === "Vai trò") return patch.role !== undefined;
      return patch.newPassword && String(patch.newPassword).length > 0;
    }).join(", ");
    audit(actor, "USER_UPDATE", `Chỉnh sửa tài khoản ${u.name} — ${changed}`, "Quản trị → Phân quyền");
    persist();
    return u;
  }
  function hasPassword(userId) {
    const p = db.passwords[userId];
    return !!p;
  }
  function currentUser() { return db.users.find((u) => u.id === db.currentUserId) || db.users[0]; }
  function setCurrentUser(id) { db.currentUserId = id; persist(); }

  /* ---------- Reports ---------- */
  function getReports() {
    const closed = db.bills.filter((b) => b.status === "closed");
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const byDate = {};
    let totalRevenue = 0, totalTable = 0, totalItems = 0, totalSurcharge = 0, totalDiscount = 0;
    const perTable = {};
    const hourly = new Array(24).fill(0);
    const categoryQty = {};
    closed.forEach((b) => {
      if (b.closedTime < todayMs) return;
      const dayKey = new Date(b.closedTime).toDateString();
      const agg = byDate[dayKey] || { date: dayKey, count: 0, revenue: 0, table: 0, items: 0, surcharge: 0, discount: 0, cash: 0, transfer: 0, debt: 0 };
      const tableFee = (b.totals && b.totals.tableFee) || 0;
      const itemTotal = (b.totals && b.totals.itemTotal) || 0;
      const surchargeTotal = (b.totals && b.totals.surchargeTotal) || 0;
      const total = b.total || 0;
      agg.count += 1; agg.revenue += total; agg.table += tableFee; agg.items += itemTotal;
      agg.surcharge += surchargeTotal; agg.discount += (b.payment && b.payment.discount) || 0;
      agg.cash += (b.payment && b.payment.cash) || 0;
      agg.transfer += (b.payment && b.payment.transfer) || 0;
      agg.debt += (b.payment && b.payment.debt) || 0;
      totalRevenue += total; totalTable += tableFee; totalItems += itemTotal;
      totalSurcharge += surchargeTotal; totalDiscount += (b.payment && b.payment.discount) || 0;
      if (b.tableId) perTable[b.tableId] = (perTable[b.tableId] || 0) + total;
      const h = new Date(b.closedTime).getHours();
      hourly[h] += total;
      (b.totals && b.totals.itemQtyByCat ? b.totals.itemQtyByCat : null);
      b.items.forEach((i) => {
        const p = getProduct(i.productId);
        const cat = p ? p.category : "Khác";
        categoryQty[cat] = (categoryQty[cat] || 0) + i.qty;
      });
      byDate[dayKey] = agg;
    });
    const days = Object.values(byDate).sort((a, b) => a.date < b.date ? -1 : 1).slice(-7);
    return {
      totalRevenue, totalTable, totalItems, totalSurcharge, totalDiscount,
      billCount: closed.filter((b) => b.closedTime >= todayMs).length,
      openTables: db.tables.filter((t) => t.status === "open").length,
      days, perTable, hourly, categoryQty,
      inventoryValue: db.products.reduce((s, p) => s + p.stock * p.cost, 0),
      lowStock: db.products.filter((p) => p.stock <= 5),
    };
  }

  function billCode(billId) {
    // mã bill ngắn để in/quét chuyển khoản, chống nhầm bàn
    let h = 5381;
    for (let i = 0; i < billId.length; i++) h = ((h << 5) + h + billId.charCodeAt(i)) >>> 0;
    return "RFB-" + billId.replace(/\D/g, "").padStart(4, "0") + "-" + String(h % 9000 + 1000);
  }

  function resetAll(actor) {
    const fresh = defaultDb();
    Object.keys(fresh).forEach((k) => { db[k] = fresh[k]; });
    audit(actor || "system", "RESET_ALL", "Khởi tạo lại toàn bộ dữ liệu demo");
    persist();
  }

  window.RFDB = {
    openTable, closeTable, resetTableToIdle, togglePause, tableElapsed, computeTableFee,
    addOrder, cancelItem, addSurcharge, applyDiscount, applyPackage,
    reopenBill, transferTable, mergeBills, splitBill,
    findCustomer, saveCustomer, getCustomers,
    getSession, getSessionByTable, addScore, undoScore, resetSession, setSessionMode, playerScores,
    getProducts, getProduct, adjustStock, deleteProduct, deleteCustomer, deleteUser, deleteTable,
    getConfig, saveConfig, getUsers, setUser, updateUser, verifyLogin, createUser, hasPassword, currentUser, setCurrentUser,
    getReports, billCode, getTables, getTable, getBills: () => db.bills,
    deleteAuditEntry, clearAudit,
    auditLog: () => db.audit, stockLogs: () => db.stockLogs, resetAll, persist,
  };
})();
