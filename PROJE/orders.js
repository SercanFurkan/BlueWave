// orders.js
(function () {
  function escapeHTML(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function parseDate(d) {
    // d may be 'YYYY-MM-DD' or other; Date parsing is ok for ISO
    const dt = new Date(d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  function nightsBetween(checkin, checkout) {
    const a = parseDate(checkin);
    const b = parseDate(checkout);
    if (!a || !b) return 0;
    const ms = b.getTime() - a.getTime();
    const days = Math.round(ms / (1000 * 60 * 60 * 24));
    return Math.max(0, days);
  }

  function formatMoney(n) {
    const num = Number(n || 0);
    return `$${num.toLocaleString("en-US")}`;
  }

  function ensureCustomer() {
    const auth = window.DataService?.getAuthUser?.() || null;
    if (!auth) {
      const returnUrl = encodeURIComponent("orders.html");
      window.location.href = `login.html?returnUrl=${returnUrl}`;
      return null;
    }
    if (auth.role !== "customer") {
      // admin users don't have "my orders" in a meaningful way
      window.location.href = "admin.html";
      return null;
    }
    return auth;
  }

  async function render() {
    const auth = ensureCustomer();
    if (!auth) return;

    const listEl = document.getElementById("ordersList");
    const countEl = document.getElementById("ordersCount");

    const [all, yachts] = await Promise.all([
      window.DataService?.getBookingsByUser?.(auth.id),
      window.DataService?.getYachts?.(),
    ]);

    const yachtMap = new Map((yachts || []).map((y) => [String(y.id), y]));
    // newest first
    const bookings = all.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    countEl.textContent = `${bookings.length} booking(s)`;

    listEl.innerHTML = "";
    if (!bookings.length) {
      listEl.innerHTML = `<div style="color:#9ca3af; padding:10px 0;">You don't have any bookings yet.</div>`;
      return;
    }

    bookings.forEach((b) => {
      const statusRaw = String(b.status || "pending").toLowerCase();
      const status = (["pending","approved","rejected","cancelled"].includes(statusRaw)) ? statusRaw : "pending";
      const yacht = yachtMap.get(String(b.yachtId || "")) || null;

      const yachtName = b.yachtName || yacht?.name || "Unknown Yacht";
      const type = yacht?.type || "—";
      const location = yacht?.location || "—";
      const price = Number(yacht?.price || 0);

      const nights = Number(b.nights || 0) || nightsBetween(b.checkin, b.checkout);
      const total = Number(b.total || 0) || (price ? price * nights : 0);

      const row = document.createElement("div");
      row.style.padding = "14px";
      row.style.border = "1px solid rgba(255,255,255,0.08)";
      row.style.borderRadius = "14px";
      row.style.background = "rgba(0,0,0,0.18)";

      row.innerHTML = `
        <div style="display:flex; justify-content:space-between; gap:14px; flex-wrap:wrap;">
          <div>
            <div style="color:#fff; font-weight:700; font-size:18px;">${escapeHTML(yachtName)}</div>
            <div style="color:#9ca3af; font-size:13px; margin-top:6px;">
              ${escapeHTML(b.checkin || "-")} → ${escapeHTML(b.checkout || "-")}
              · ${nights} night(s)
              · ${escapeHTML(type)} · ${escapeHTML(location)}
            </div>
            <div style="color:#e5e7eb; margin-top:8px;">
              <strong>Total:</strong> ${formatMoney(total)}
              <span style="color:#9ca3af; font-size:13px;"> ${price ? `(${formatMoney(price)} / night)` : ""}</span>
            </div>
            <div style="color:#9ca3af; font-size:13px; margin-top:6px; display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <span style="color:#9ca3af;"><strong>Status:</strong></span>
              <span class="status-badge status-${escapeHTML(status)}">${escapeHTML(status.charAt(0).toUpperCase() + status.slice(1))}</span>
              ${b.guests ? ` · <strong>Guests:</strong> ${Number(b.guests)}` : ""}
            </div>
            <div style="color:#6b7280; font-size:12px; margin-top:6px;">booking id: ${escapeHTML(b.id)}</div>
          </div>

          <div style="display:flex; gap:10px; align-items:flex-start;">
            <button class="btn-secondary" data-view="${escapeHTML(b.yachtId || "")}">View Yacht</button>
            <button class="btn-primary" data-cancel="${escapeHTML(b.id)}">Cancel</button>
          </div>
        </div>
      `;

      row.querySelector(`[data-view="${b.yachtId || ""}"]`)?.addEventListener("click", () => {
        // Go to yachts page (user can search manually). If you want, we can add a direct highlight later.
        window.location.href = "yachts.html";
      });

      row.querySelector(`[data-cancel="${b.id}"]`)?.addEventListener("click", async () => {
        if (!confirm("Cancel this booking?")) return;
        const res = await window.DataService?.cancelBooking?.(b.id, auth.id);
        if (!res || res.ok === false) await window.DataService?.deleteBooking?.(b.id);
        window.Toast?.success?.("Booking cancelled.");
        render();
      });

      listEl.appendChild(row);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    // mobile menu
    const mobileToggle = document.getElementById("mobileMenuToggle");
    const mobileMenu = document.getElementById("mobileMenu");
    if (mobileToggle && mobileMenu) {
      mobileToggle.addEventListener("click", () => mobileMenu.classList.toggle("open"));
    }

    render();

    // Keep in sync if bookings are changed in another tab
    window.addEventListener("storage", (e) => {
      if (e.key === "bw_bookings" || e.key === "bw_bookings_touch") render();
    });

    // BroadcastChannel (more reliable than storage events in some browsers)
    let ch = null;
    if ("BroadcastChannel" in window) {
      try {
        ch = new BroadcastChannel("bw_updates");
        ch.onmessage = (msg) => {
          if (msg?.data?.type === "bookings_changed") render();
        };
        window.addEventListener("beforeunload", () => {
          try { ch.close(); } catch {}
        });
      } catch {
        // ignore
      }
    }

    // Fallback: lightweight polling while the tab is visible (covers edge cases)
    setInterval(() => {
      if (document.visibilityState === "visible") render();
    }, 2000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") render();
    });
  });
})();
