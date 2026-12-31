/* Rice Field Bida — Báo cáo / tổng hợp doanh thu */
(function () {
  "use strict";
  const { money, fmtTime, escapeHtml } = window.RFU;

  window.RFViewReports = {
    render(el) {
      const r = RFDB.getReports();
      const maxHour = Math.max(1, ...r.hourly);
      const hourlyHtml = r.hourly.map((v, h) => `
        <div class="bar-col">
          <div class="bar-fill" style="height:${(v / maxHour) * 140}px" title="${h}h — ${money(v)}"></div>
          <div class="bar-label">${h}</div>
        </div>`).join("");

      const perTableRows = Object.entries(r.perTable).sort((a, b) => b[1] - a[1]).map(([tid, v]) => {
        const t = RFDB.getTable(tid);
        return `<tr><td>${t ? escapeHtml(t.name) : escapeHtml(tid)}</td><td class="num gold">${money(v)}</td></tr>`;
      }).join("") || `<tr><td colspan="2" class="muted">Chưa có giao dịch hôm nay</td></tr>`;

      const dayRows = r.days.map((d) => `
        <tr>
          <td>${escapeHtml(new Date(d.date + " 12:00").toLocaleDateString("vi-VN"))}</td>
          <td class="num">${d.count}</td>
          <td class="num">${money(d.table)}</td>
          <td class="num">${money(d.items)}</td>
          <td class="num">${money(d.surcharge)}</td>
          <td class="num">${money(d.discount)}</td>
          <td class="num gold"><b>${money(d.revenue)}</b></td>
          <td class="num">${money(d.cash + d.transfer)}</td>
          <td class="num">${d.debt ? money(d.debt) : "—"}</td>
        </tr>`).join("") || `<tr><td colspan="9" class="muted">Chưa có dữ liệu</td></tr>`;

      const catRows = Object.entries(r.categoryQty).sort((a, b) => b[1] - a[1]).map(([c, q]) => `
        <tr><td>${escapeHtml(c)}</td><td class="num">${q}</td></tr>`).join("") || `<tr><td colspan="2" class="muted">Chưa bán đồ uống</td></tr>`;

      el.innerHTML = `
        <div class="stat-grid">
          <div class="stat"><div class="s-label">DOANH THU NGÀY HÔM NAY</div><div class="s-value">${money(r.totalRevenue)}</div><div class="s-sub">${r.billCount} bill đã chốt</div></div>
          <div class="stat"><div class="s-label">Tiền bàn</div><div class="s-value">${money(r.totalTable)}</div><div class="s-sub">${r.openTables} bàn đang mở</div></div>
          <div class="stat"><div class="s-label">Tiền đồ uống</div><div class="s-value">${money(r.totalItems)}</div><div class="s-sub">${Object.values(r.categoryQty).reduce((a, b) => a + b, 0)} món đã bán</div></div>
          <div class="stat"><div class="s-label">Phụ phí / Giảm giá</div><div class="s-value">${money(r.totalSurcharge - r.totalDiscount)}</div><div class="s-sub">${money(r.totalSurcharge)} phụ · ${money(r.totalDiscount)} giảm</div></div>
          <div class="stat"><div class="s-label">Tồn kho hiện tại (giá vốn)</div><div class="s-value">${money(r.inventoryValue)}</div><div class="s-sub">${r.lowStock.length} món gần hết</div></div>
        </div>

        <div class="report-grid">
          <div class="card card-pad">
            <label class="field">DOANH THU THEO GIỜ — khung giờ cao điểm rõ ràng</label>
            <div class="bar-chart">${hourlyHtml}</div>
            <div class="muted" style="font-size:11px">Thanh cao nhất là giờ đông khách nhất, dùng để tối ưu giá bàn cao điểm.</div>
          </div>
          <div class="card card-pad">
            <label class="field">TOP BÀN CÓ DOANH THU CAO</label>
            <table class="data">
              <tr><th>Bàn</th><th class="num">Doanh thu</th></tr>
              ${perTableRows}
            </table>
          </div>
        </div>

        <div class="card card-pad" style="margin-bottom:18px">
          <label class="field">LỊCH SỬ 7 NGÀY GẦN ĐÂY — snapshot rõ ràng tiền mặt/chuyển khoản/công nợ</label>
          <table class="data">
            <tr><th>Ngày</th><th class="num">Bill</th><th class="num">Tiền bàn</th><th class="num">Đồ uống</th><th class="num">Phụ phí</th><th class="num">Giảm giá</th><th class="num">Tổng</th><th class="num">Thu thực tế</th><th class="num">Công nợ</th></tr>
            ${dayRows}
          </table>
        </div>

        <div class="report-grid">
          <div class="card card-pad">
            <label class="field">BÁN ĐỒ UỐNG THEO DANH MỤC</label>
            <table class="data">
              <tr><th>Danh mục</th><th class="num">Số lượng</th></tr>
              ${catRows}
            </table>
          </div>
          <div class="card card-pad">
            <label class="field">CẢNH BÁO TỒN KHO</label>
            ${r.lowStock.length ? r.lowStock.map((p) => `
              <div class="bill-line"><span>${escapeHtml(p.name)} <span class="inv-low">· còn ${p.stock} ${p.unit}</span></span><span class="muted">${money(p.price)}/${p.unit}</span></div>`).join("")
              : `<div class="muted">Không có món nào dưới ngưỡng. Tồn kho đang ổn.</div>`}
            ${r.lowStock.length ? `<div style="margin-top:12px"><a href="#/admin" class="btn btn-sm">⚙ Vào Quản trị xem biến động kho</a></div>` : ""}
          </div>
        </div>

        <p class="muted" style="font-size:12px;margin-top:14px">Toàn bộ dữ liệu tổng hợp tách khỏi log giao dịch gốc, không nghẽn và không sai số khi quán đông.</p>`;
    },
  };
})();
