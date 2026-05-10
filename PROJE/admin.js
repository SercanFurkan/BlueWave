// =========================
// Admin Panel (API mode)
// =========================
// Bu sürüm localStorage'dan veri okumaz.
// Tüm yachts/bookings işlemleri DataService -> fetch('/api/...') üzerinden gider.

// ---------- Auth gate ----------
function ensureAdmin() {
  const auth = window.DataService?.getAuthUser?.() || null;
  const flagOk = localStorage.getItem("bw_admin_logged_in") === "true"; // optional legacy flag

  if (!auth || auth.role !== "admin") {
    if (!auth) localStorage.removeItem("bw_admin_logged_in");
    window.location.href = "login.html";
    return false;
  }

  if (auth.role === "admin" && !flagOk) localStorage.setItem("bw_admin_logged_in", "true");
  window.__BW_ADMIN_AUTH__ = auth;
  return true;
}

// ---------- Helpers ----------
function escapeHTML(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatMoney(n) {
  const num = Number(n || 0);
  return `$${num.toLocaleString("en-US")}`;
}

// ---------- Contact Messages ----------
async function fetchContactMessages(limit = 200) {
  const url = `api/contact_messages.php?limit=${encodeURIComponent(String(limit))}`;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return { ok: false, message: data.message || `Failed to load messages (${res.status})`, items: [] };
    }
    const items = data.items || data.messages || data.data || [];
    return { ok: true, items: Array.isArray(items) ? items : [] };
  } catch (e) {
    return { ok: false, message: "Network error while loading messages.", items: [] };
  }
}

async function deleteContactMessage(id) {
  const url = `api/contact_messages.php?id=${encodeURIComponent(String(id))}`;
  try {
    // Try DELETE first
    let res = await fetch(url, { method: "DELETE", headers: { Accept: "application/json" }, credentials: "same-origin" });
    let data = await res.json().catch(() => ({}));

    // Some shared hosting setups block DELETE; fallback to POST {action:"delete"}
    if (!res.ok) {
      res = await fetch("api/contact_messages.php", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
        credentials: "same-origin",
      });
      data = await res.json().catch(() => ({}));
    }

    if (!res.ok || data.ok === false) return { ok: false, message: data.message || `Delete failed (${res.status})` };
    return { ok: true };
  } catch {
    return { ok: false, message: "Network error while deleting message." };
  }
}

async function renderContactMessages() {
  const listEl = document.getElementById("contactMsgList");
  const countEl = document.getElementById("contactMsgCount");
  if (!listEl || !countEl) return;

  listEl.innerHTML = `<div style="color:#9ca3af;">Loading…</div>`;
  const r = await fetchContactMessages(200);
  if (!r.ok) {
    listEl.innerHTML = `<div style="color:#9ca3af;">${escapeHTML(r.message || "Failed to load")}</div>`;
    countEl.textContent = "";
    return;
  }

  const items = r.items || [];
  countEl.textContent = `${items.length} message(s).`;
  listEl.innerHTML = "";

  if (!items.length) {
    listEl.innerHTML = `<div style="color:#9ca3af;">No messages yet.</div>`;
    return;
  }

  items.forEach((m) => {
    const row = document.createElement("div");
    row.style.padding = "12px";
    row.style.border = "1px solid rgba(255,255,255,0.08)";
    row.style.borderRadius = "12px";
    row.style.background = "rgba(0,0,0,0.18)";

    const created = m.created_at || m.createdAt || m.date || "";
    const ip = m.ip || "";
    const ua = m.user_agent || m.userAgent || "";

    row.innerHTML = `
      <div style="display:flex; justify-content:space-between; gap:12px; align-items:flex-start;">
        <div style="min-width:0;">
          <div style="color:#fff; font-weight:600;">${escapeHTML(m.name || "")}</div>
          <div style="color:#93c5fd; font-size:13px; margin-top:4px; word-break:break-word;">${escapeHTML(m.email || "")}</div>
          <div style="color:#e5e7eb; margin-top:8px; white-space:pre-wrap;">${escapeHTML(m.message || "")}</div>

          <div style="color:#6b7280; font-size:12px; margin-top:10px; display:flex; gap:10px; flex-wrap:wrap;">
            ${created ? `<span>🕒 ${escapeHTML(created)}</span>` : ""}
            ${ip ? `<span>IP: ${escapeHTML(ip)}</span>` : ""}
            ${ua ? `<span title="${escapeHTML(ua)}">UA: ${escapeHTML(ua).slice(0, 60)}${String(ua).length > 60 ? "…" : ""}</span>` : ""}
            ${m.id != null ? `<span>id: ${escapeHTML(m.id)}</span>` : ""}
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:8px; min-width:120px;">
          <button class="btn-primary" data-delmsg="${escapeHTML(m.id)}">Delete</button>
        </div>
      </div>
    `;

    row.querySelector(`[data-delmsg="${m.id}"]`)?.addEventListener("click", async () => {
      if (!confirm("Delete this message?")) return;
      const del = await deleteContactMessage(m.id);
      if (!del.ok) {
        window.Toast?.error?.(del.message || "Delete failed");
        return;
      }
      window.Toast?.success?.("Message deleted ✅");
      await renderContactMessages();
    });

    listEl.appendChild(row);
  });
}

// Notify other tabs/pages (e.g., My Orders / Yachts page) that data changed.
function notifyDataChanged(type) {
  try {
    const key = type === "yachts" ? "bw_yachts_touch" : "bw_bookings_touch";
    localStorage.setItem(key, String(Date.now()));
  } catch {}

  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel("bw_updates");
      ch.postMessage({ type: `${type}_changed`, at: Date.now() });
      ch.close();
    }
  } catch {}
}

// ---------- Render ----------
async function renderYachts() {
  const listEl = document.getElementById("adminYachtList");
  const countEl = document.getElementById("yachtCount");
  if (!listEl || !countEl) return;

  const yachts = await window.DataService.getYachts();
  countEl.textContent = `${yachts.length} yacht(s) in database.`;
  listEl.innerHTML = "";

  if (!yachts.length) {
    listEl.innerHTML = `<div style="color:#9ca3af;">No yachts yet. Add one above.</div>`;
    return;
  }

  yachts.forEach((y) => {
    const row = document.createElement("div");
    row.style.padding = "12px";
    row.style.border = "1px solid rgba(255,255,255,0.08)";
    row.style.borderRadius = "12px";
    row.style.background = "rgba(0,0,0,0.18)";
    row.innerHTML = `
      <div style="display:flex; justify-content:space-between; gap:10px; align-items:flex-start;">
        <div>
          <div style="color:#fff; font-weight:600;">${escapeHTML(y.name)}</div>
          <div style="color:#9ca3af; font-size:13px; margin-top:4px;">
            ${escapeHTML(y.location)} · ${escapeHTML(y.type)} · ${Number(y.guests)} guests · ${Number(y.cabins)} cabins
          </div>
          <div style="color:#e5e7eb; margin-top:6px;">${formatMoney(y.price)} / night</div>
          <div style="color:#6b7280; font-size:12px; margin-top:4px;">id: ${escapeHTML(y.id)}</div>
        </div>

        <div style="display:flex; flex-direction:column; gap:8px; min-width:120px;">
          <button class="btn-secondary" data-edit="${escapeHTML(y.id)}">Edit (later)</button>
          <button class="btn-primary" data-delete="${escapeHTML(y.id)}">Delete</button>
        </div>
      </div>
    `;

    row.querySelector(`[data-delete="${y.id}"]`)?.addEventListener("click", async () => {
      if (!confirm(`Delete yacht: ${y.name}?`)) return;

      const delRes = await window.DataService.deleteYacht(y.id);
      if (!delRes?.ok) {
        window.Toast?.error?.(delRes?.message || "Delete failed");
        return;
      }

      // Optional cleanup: delete bookings that reference this yacht
      try {
        const bookings = await window.DataService.getBookings();
        const related = (bookings || []).filter((b) => String(b.yachtId) === String(y.id));
        for (const b of related) {
          await window.DataService.deleteBooking(b.id);
        }
      } catch {
        // ignore
      }

      notifyDataChanged("yachts");
      notifyDataChanged("bookings");
      await renderYachts();
      await renderBookings();
      window.Toast?.success?.("Yacht deleted ✅");
    });

    row.querySelector(`[data-edit="${y.id}"]`)?.addEventListener("click", () => {
      window.Toast?.info?.("Edit will be added next (update form + save). For now: delete + add again.");
    });

    listEl.appendChild(row);
  });
}

async function renderBookings() {
  const listEl = document.getElementById("adminBookingList");
  const countEl = document.getElementById("bookingCount");
  if (!listEl || !countEl) return;

  const bookings = await window.DataService.getBookings();
  countEl.textContent = `${bookings.length} booking(s) in database.`;
  listEl.innerHTML = "";

  if (!bookings.length) {
    listEl.innerHTML = `<div style="color:#9ca3af;">No bookings yet.</div>`;
    return;
  }

  const statusPill = (statusRaw) => {
    const s = String(statusRaw || "pending").toLowerCase();
    const norm = (["approved", "rejected", "cancelled", "pending"].includes(s)) ? s : "pending";
    const label = norm.charAt(0).toUpperCase() + norm.slice(1);
    return `<span class="status-badge status-${norm}">${escapeHTML(label)}</span>`;
  };

  bookings
    .slice()
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .forEach((b) => {
      const status = String(b.status || "pending").toLowerCase();
      const canDecide = status === "pending";

      const row = document.createElement("div");
      row.style.padding = "12px";
      row.style.border = "1px solid rgba(255,255,255,0.08)";
      row.style.borderRadius = "12px";
      row.style.background = "rgba(0,0,0,0.18)";

      row.innerHTML = `
        <div style="display:flex; justify-content:space-between; gap:10px;">
          <div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <div style="color:#fff; font-weight:600;">${escapeHTML(b.yachtName || "Unknown Yacht")}</div>
              ${statusPill(status)}
            </div>
            <div style="color:#9ca3af; font-size:13px; margin-top:4px;">
              ${escapeHTML(b.checkin || "-")} → ${escapeHTML(b.checkout || "-")}
              · ${Number(b.nights || 0)} night(s)
            </div>
            <div style="color:#e5e7eb; margin-top:6px;"><strong>Total:</strong> ${formatMoney(b.total)}</div>
            <div style="color:#9ca3af; margin-top:6px; font-size:13px;">
              <strong>Customer:</strong> ${escapeHTML(b.customerEmail || "—")}
            </div>
            <div style="color:#6b7280; font-size:12px; margin-top:4px;">booking id: ${escapeHTML(b.id)}</div>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px; min-width:140px;">
            ${canDecide ? `<button class="btn-primary" data-approve="${escapeHTML(b.id)}">Approve</button>
                          <button class="btn-secondary" data-reject="${escapeHTML(b.id)}">Reject</button>` : ``}
            <button class="btn-secondary" data-bdel="${escapeHTML(b.id)}">Delete</button>
          </div>
        </div>
      `;

      // Approve / Reject
      row.querySelector(`[data-approve="${b.id}"]`)?.addEventListener("click", async () => {
        if (!confirm("Approve this booking?")) return;
        const admin = window.__BW_ADMIN_AUTH__ || null;
        const res = await window.DataService.updateBookingStatus(b.id, "approved", admin?.id || null);
        if (!res?.ok) {
          window.Toast?.error?.(res?.message || "Cannot approve");
          return;
        }
        window.Toast?.success?.("Booking approved ✅");
        notifyDataChanged("bookings");
        await renderBookings();
      });

      row.querySelector(`[data-reject="${b.id}"]`)?.addEventListener("click", async () => {
        if (!confirm("Reject this booking?")) return;
        const admin = window.__BW_ADMIN_AUTH__ || null;
        const res = await window.DataService.updateBookingStatus(b.id, "rejected", admin?.id || null);
        if (!res?.ok) {
          window.Toast?.error?.(res?.message || "Cannot reject");
          return;
        }
        window.Toast?.success?.("Booking rejected ✅");
        notifyDataChanged("bookings");
        await renderBookings();
      });

      // Delete
      row.querySelector(`[data-bdel="${b.id}"]`)?.addEventListener("click", async () => {
        if (!confirm("Delete this booking?")) return;
        const res = await window.DataService.deleteBooking(b.id);
        if (!res?.ok) {
          window.Toast?.error?.(res?.message || "Delete failed");
          return;
        }
        window.Toast?.success?.("Booking deleted ✅");
        notifyDataChanged("bookings");
        await renderBookings();
      });

      listEl.appendChild(row);
    });
}

// ---------- Demo seed bookings ----------
async function seedDemoBookings() {
  const yachts = await window.DataService.getYachts();
  if (!yachts.length) {
    window.Toast?.warn?.("First add at least 1 yacht, then seed bookings.");
    return;
  }

  const y = yachts[0];
  const checkin = "2025-12-20";
  const checkout = "2025-12-22";
  const nights = 2;
  const total = nights * Number(y.price || 0);

  const res = await window.DataService.createBooking({
    yachtId: y.id,
    yachtName: y.name,
    userId: window.__BW_ADMIN_AUTH__?.id || "demo",
    customerEmail: "demo@customer.com",
    checkin,
    checkout,
    nights,
    total,
    status: "pending",
    paymentStatus: "paid",
    createdAt: new Date().toISOString(),
  });

  if (!res?.ok) {
    window.Toast?.error?.(res?.message || "Demo booking failed");
    return;
  }
  notifyDataChanged("bookings");
}

async function clearAdminData() {
  // Best-effort: DB'den tüm bookings ve yachts'ı silmeye çalışır.
  // Backend buna izin vermeyebilir; o durumda sadece uyarır.

  const ok = confirm("This will try to delete ALL yachts and ALL bookings from the database. Continue?");
  if (!ok) return;

  try {
    const [bookings, yachts] = await Promise.all([
      window.DataService.getBookings(),
      window.DataService.getYachts(),
    ]);

    for (const b of bookings || []) {
      await window.DataService.deleteBooking(b.id);
    }
    for (const y of yachts || []) {
      await window.DataService.deleteYacht(y.id);
    }

    notifyDataChanged("bookings");
    notifyDataChanged("yachts");
    window.Toast?.success?.("Admin data cleared ✅");
  } catch (e) {
    window.Toast?.error?.("Clear failed (backend may not allow it).");
  }
}

// ---------- Init & Events ----------
document.addEventListener("DOMContentLoaded", () => {
  if (!ensureAdmin()) return;

  // Mobile menu toggle (varsa)
  const mobileToggle = document.getElementById("mobileMenuToggle");
  const mobileMenu = document.getElementById("mobileMenu");
  if (mobileToggle && mobileMenu) {
    mobileToggle.addEventListener("click", () => {
      mobileMenu.classList.toggle("open");
    });
  }

  // Buttons
  document.getElementById("refreshAllBtn")?.addEventListener("click", async () => {
    await renderYachts();
    await renderBookings();
    await renderContactMessages();
  });

  document.getElementById("refreshMessagesBtn")?.addEventListener("click", async () => {
    await renderContactMessages();
  });

  document.getElementById("seedDemoBtn")?.addEventListener("click", async () => {
    await seedDemoBookings();
    await renderBookings();
    window.Toast?.success?.("Demo booking added ✅");
  });

  document.getElementById("wipeStorageBtn")?.addEventListener("click", async () => {
    await clearAdminData();
    await renderYachts();
    await renderBookings();
  });

  document.getElementById("adminLogoutBtn")?.addEventListener("click", () => {
    localStorage.removeItem("bw_admin_logged_in");
    window.DataService?.logout?.();
    window.location.href = "index.html";
  });

  // Add yacht form
  document.getElementById("addYachtForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("y_name").value.trim();
    const type = document.getElementById("y_type").value.trim();
    const location = document.getElementById("y_location").value.trim();
    const price = Number(document.getElementById("y_price").value);
    const guests = Number(document.getElementById("y_guests").value);
    const cabins = Number(document.getElementById("y_cabins").value);

    if (!name || !type || !location || !price || !guests || !cabins) {
      window.Toast?.warn?.("Please fill all fields.");
      return;
    }

    try {
      await window.DataService.addYacht({
        name,
        type,
        location,
        price,
        guests,
        cabins,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      window.Toast?.error?.(String(err?.message || err || "Add yacht failed"));
      return;
    }

    e.target.reset();
    notifyDataChanged("yachts");
    await renderYachts();
    window.Toast?.success?.("Yacht added ✅");
  });

  // First render
  renderYachts();
  renderBookings();
  renderContactMessages();
});
