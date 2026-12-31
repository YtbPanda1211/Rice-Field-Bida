/* Rice Field Bida — UI utilities */
(function () {
  "use strict";

  function money(v) {
    return "đ" + Math.round(v || 0).toLocaleString("vi-VN");
  }

  function fmtTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  }

  function fmtDuration(minutes) {
    const m = Math.floor(minutes);
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h) return h + "h " + r + "m";
    return m + "m";
  }

  function clockLabel(t) {
    const el = RFDB.tableElapsed(t);
    return fmtDuration(el.minutes) + (el.running ? "" : " (td)");
  }

  function toast(msg, type) {
    const root = document.getElementById("toast-root");
    const el = document.createElement("div");
    el.className = "toast toast-" + (type || "info");
    el.innerHTML = msg;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add("show"));
    setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 400);
    }, 3200);
  }

  function modal(opts) {
    const root = document.getElementById("modal-root");
    root.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop"></div>
      <div class="modal ${opts.cls || ""}" role="dialog">
        <header class="modal-head">
          <h3>${opts.title || ""}</h3>
          <button class="modal-x" data-close>×</button>
        </header>
        <div class="modal-body">${opts.body || ""}</div>
        ${opts.footer ? `<footer class="modal-foot">${opts.footer}</footer>` : ""}
      </div>`;
    root.classList.add("open");
    const close = () => { root.classList.remove("open"); root.innerHTML = ""; if (opts.onClose) opts.onClose(); };
    root.querySelector("#modal-backdrop").onclick = close;
    const modalEl = root.querySelector(".modal");
    modalEl.addEventListener("click", (ev) => { if (ev.target.closest("[data-close]")) close(); });
    if (opts.onMount) opts.onMount(modalEl, close);
    return close;
  }

  function confirmDialog(title, message, onYes, yesLabel) {
    modal({
      title, body: `<p class="confirm-text">${message}</p>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-danger" id="cf-yes">${yesLabel || "Chắc chắn"}</button>`,
      onMount: (m, close) => {
        m.querySelector("#cf-yes").onclick = () => { close(); onYes(); };
      },
    });
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function genQR(canvasEl, text, size) {
    try {
      QRCode.toCanvas(canvasEl, text, { width: size || 200, margin: 1, color: { dark: "#0b3d2e", light: "#ffffff" } }, () => {});
    } catch (e) { /* fallback */ }
  }

  function printBill(html) {
    const w = window.open("", "_blank");
    if (!w) { toast("Cửa sổ bị chặn — hãy cho phép popup để in bill", "warn"); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bill</title>
      <style>body{font-family:monospace;padding:24px;width:280px}h2{text-align:center;margin:0}
      .row{display:flex;justify-content:space-between}.muted{color:#888}hr{border:none;border-top:1px dashed #ccc}
      .total{font-weight:bold;font-size:1.2em}.code{text-align:center;font-size:.8em;margin-top:10px}</style></head>
      <body>${html}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 250);
  }

  function billHtml(bill, table, reportTotals) {
    const tt = reportTotals || {};
    const rows = bill.items.map((i) => `<div class="row"><span>${escapeHtml(i.name)} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`).join("");
    const sur = bill.surcharges.map((s) => `<div class="row"><span>${escapeHtml(s.label)}</span><span>${money(s.amount)}</span></div>`).join("");
    return `<h2>RICE FIELD BIDA</h2>
      <p class="muted">${escapeHtml(bill.tableName)} · Bill ${escapeHtml(bill.id)}</p>
      <p class="muted">Bắt đầu: ${escapeHtml(new Date(bill.openTime).toLocaleString("vi-VN"))}</p>
      <hr>
      <div class="row"><span>Tiền bàn ${tt.minutes ? "(" + tt.minutes.toFixed(0) + "phút)" : ""}</span><span>${money(tt.tableFee)}</span></div>
      ${rows}${sur}
      ${bill.discount ? `<div class="row"><span>Giảm giá</span><span>− ${money(bill.discount)}</span></div>` : ""}
      ${bill.packageId ? `<div class="row"><span>Gói giờ trả trước</span><span>${money(bill.packageId)}</span></div>` : ""}
      <hr><div class="row total"><span>TỔNG</span><span>${money(bill.total)}</span></div>
      <p class="muted">${bill.payment ? "Thanh toán: " + escapeHtml(bill.payment.paymentLabel || "") : ""}</p>
      <p class="code">MÃ BILL: ${escapeHtml(RFDB.billCode(bill.id))}<br>(chuyển khoản ghi mã này để tránh nhầm bàn)</p>`;
  }

  window.RFU = { money, fmtTime, fmtDuration, clockLabel, toast, modal, confirmDialog, escapeHtml, genQR, printBill, billHtml };
})();
