// services/dataService.js
// ✅ Tek kaynak: UI dosyaları direkt localStorage'a dokunmaz.
// ✅ Bu sürüm: localStorage yerine PHP endpointlerine fetch('/api/...') ile gider.
//
// Not: Backend router/rewrite farklı olabilir (örn. /api/yachts, /api/yachts.php, /api/yachts/index.php).
// Bu yüzden isteklerde birkaç olası URL'yi sırayla dener.

(function () {
  const API_BASE = (window.BW_API_BASE || "/api").replace(/\/$/, "");

  const AUTH_KEY = "bw_authUser"; // session için localStorage'da küçük bir obje tutuyoruz

  // ---------- helpers ----------
  async function tryFetch(url, options) {
    try {
      const res = await fetch(url, options);
      return res;
    } catch (e) {
      // network errors
      return { __networkError: true, error: e };
    }
  }

  async function readJsonSafe(res) {
    try {
      const ct = (res.headers && res.headers.get && res.headers.get("content-type")) || "";
      if (ct.includes("application/json")) return await res.json();
      // some backends return json without proper header
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return { ok: res.ok, message: text };
      }
    } catch {
      return { ok: res.ok };
    }
  }

  function normalizeOk(payload, fallbackOk) {
    if (payload && typeof payload === "object") {
      if (typeof payload.ok === "boolean") return payload.ok;
      if (typeof payload.success === "boolean") return payload.success;
      if (typeof payload.status === "string") {
        const s = payload.status.toLowerCase();
        if (s === "ok" || s === "success") return true;
      }
    }
    return fallbackOk;
  }

  function buildCandidates(path) {
    const clean = String(path || "").replace(/^\/+/, "");
    // 1) /api/yachts
    // 2) /api/yachts.php
    // 3) /api/yachts/index.php
    return [
      `${API_BASE}/${clean}`,
      `${API_BASE}/${clean}.php`,
      `${API_BASE}/${clean}/index.php`,
    ];
  }

  async function apiRequest(path, { method = "GET", query = null, body = null } = {}) {
    const qs = query && typeof query === "object" ? new URLSearchParams(query).toString() : "";
    const suffix = qs ? (path.includes("?") ? "&" : "?") + qs : "";

    const headers = { Accept: "application/json" };
    let payloadBody = undefined;
    if (body != null) {
      headers["Content-Type"] = "application/json";
      payloadBody = JSON.stringify(body);
    }

    const options = {
      method,
      headers,
      body: payloadBody,
      credentials: "same-origin",
    };

    const candidates = buildCandidates(path + suffix);

    let lastErr = null;
    for (const url of candidates) {
      const res = await tryFetch(url, options);
      if (res && res.__networkError) {
        lastErr = res.error;
        continue;
      }

      // If backend doesn't have this route, it'll likely 404. Try next candidate.
      if (res.status === 404) continue;

      const data = await readJsonSafe(res);
      const ok = normalizeOk(data, res.ok);

      if (ok) return { ok: true, data, _url: url };

      // Handle method not allowed -> some PHP setups only accept POST with action
      if (res.status === 405 && method !== "POST") {
        lastErr = new Error(`Method not allowed: ${method} ${url}`);
        continue;
      }

      return {
        ok: false,
        status: res.status,
        data,
        message: (data && data.message) || (data && data.error) || `Request failed (${res.status})`,
        _url: url,
      };
    }

    return {
      ok: false,
      status: 0,
      data: null,
      message: lastErr ? String(lastErr.message || lastErr) : "API endpoint not found",
    };
  }

  // Some servers prefer POST with action param (legacy PHP style)
  async function apiAction(resource, action, body = {}) {
    // try /api/resource (POST) with {action: ...}
    const r = await apiRequest(resource, { method: "POST", body: { action, ...body } });
    return r;
  }

  // ---------- auth (session) ----------
  function getAuthUser() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setAuthUser(u) {
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(u));
    } catch {}
  }

  function clearAuth() {
    try {
      localStorage.removeItem(AUTH_KEY);
      localStorage.removeItem("bw_admin_logged_in");
    } catch {}
  }

  // ---------- Public API (UI sadece bunu çağıracak) ----------
  window.DataService = {
    // auth
    getAuthUser,
    async logout() {
      // POST /api/logout (best-effort)
      try { await apiRequest("logout", { method: "POST" }); } catch {}
      clearAuth();
    },
    async login(email, password) {
      const e = (email || "").trim();
      const p = (password || "").trim();

      // 1) POST /api/login
      let r = await apiRequest("login", { method: "POST", body: { email: e, password: p } });
      // 2) Compat: POST /api/auth/login
      if (!r.ok) r = await apiRequest("auth/login", { method: "POST", body: { email: e, password: p } });
      // 3) Legacy action
      if (!r.ok) r = await apiAction("auth", "login", { email: e, password: p });
if (!r.ok) return { ok: false, message: r.message || "Invalid credentials" };

      const data = r.data || {};
      const user = data.user || data.data?.user || data.data || data;
      if (!user || !user.email) {
        return { ok: false, message: "Login response is missing user data." };
      }

      // normalize
      const authUser = {
        id: user.id ?? user.userId ?? user.uid ?? user.ID ?? null,
        email: user.email,
        role: user.role || user.user_role || "customer",
        name: user.name || user.fullName || "",
      };

      setAuthUser(authUser);
      return { ok: true, user: authUser };
    },
    async signup({ name, phone, email, password }) {
      const payload = {
        name: (name || "").trim(),
        phone: (phone || "").trim(),
        email: (email || "").trim(),
        password: (password || "").trim(),
      };

      // 1) POST /api/signup
      let r = await apiRequest("signup", { method: "POST", body: payload });
      // 2) Compat: POST /api/auth/signup
      if (!r.ok) r = await apiRequest("auth/signup", { method: "POST", body: payload });
      // 3) Legacy action
      if (!r.ok) r = await apiAction("auth", "signup", payload);
if (!r.ok) return { ok: false, message: r.message || "Sign up failed" };
      return { ok: true };
    },

    // yachts
    async getYachts() {
      // 1) GET /api/yachts
      let r = await apiRequest("yachts", { method: "GET" });
      // 2) legacy: GET /api/yachts?action=list
      if (!r.ok) r = await apiRequest("yachts", { method: "GET", query: { action: "list" } });
      // 3) legacy action style: POST /api/yachts {action:list}
      if (!r.ok) r = await apiAction("yachts", "list", {});

      if (!r.ok) return [];
      const d = r.data || {};
      return d.yachts || d.data || d.items || (Array.isArray(d) ? d : []);
    },
    async getYachtById(yachtId) {
      const id = String(yachtId || "");
      if (!id) return null;

      // Try resource route
      let r = await apiRequest(`yachts/${encodeURIComponent(id)}`, { method: "GET" });
      // legacy: /api/yachts?action=get&id=...
      if (!r.ok) r = await apiRequest("yachts", { method: "GET", query: { action: "get", id } });
      if (!r.ok) r = await apiAction("yachts", "get", { id });

      if (!r.ok) return null;
      const d = r.data || {};
      return d.yacht || d.data || d.item || (d && typeof d === "object" ? d : null);
    },
    async addYacht(yacht) {
      const payload = { ...yacht };

      // 1) POST /api/yachts
      let r = await apiRequest("yachts", { method: "POST", body: payload });
      // 2) legacy action
      if (!r.ok) r = await apiAction("yachts", "create", payload);
      if (!r.ok) r = await apiAction("yachts", "add", payload);

      if (!r.ok) throw new Error(r.message || "Add yacht failed");
      const d = r.data || {};
      return d.yacht || d.data || d.item || payload;
    },
    async deleteYacht(yachtId) {
      const id = String(yachtId || "");
      if (!id) return { ok: false, message: "Missing yachtId" };

      // 1) DELETE /api/yachts/{id}
      let r = await apiRequest(`yachts/${encodeURIComponent(id)}`, { method: "DELETE" });
      // 2) DELETE with query: /api/yachts?id=...
      if (!r.ok) r = await apiRequest("yachts", { method: "DELETE", query: { id } });
      // 3) legacy action POST
      if (!r.ok) r = await apiAction("yachts", "delete", { id });
      if (!r.ok) r = await apiAction("yachts", "remove", { id });

      return r.ok ? { ok: true } : { ok: false, message: r.message || "Delete failed" };
    },

    // bookings
    async getBookings() {
      let r = await apiRequest("bookings", { method: "GET" });
      if (!r.ok) r = await apiRequest("bookings", { method: "GET", query: { action: "list" } });
      if (!r.ok) r = await apiAction("bookings", "list", {});

      if (!r.ok) return [];
      const d = r.data || {};
      return d.bookings || d.data || d.items || (Array.isArray(d) ? d : []);
    },
    async getBookingsByUser(userId) {
      const uid = String(userId || "");
      if (!uid) return [];

      // 1) GET /api/bookings?userId=...
      let r = await apiRequest("bookings", { method: "GET", query: { userId: uid } });
      // 2) legacy /api/bookings?action=byUser&userId=...
      if (!r.ok) r = await apiRequest("bookings", { method: "GET", query: { action: "byUser", userId: uid } });
      if (!r.ok) r = await apiAction("bookings", "byUser", { userId: uid });

      if (!r.ok) return [];
      const d = r.data || {};
      return d.bookings || d.data || d.items || (Array.isArray(d) ? d : []);
    },

    // create booking (conflict check is expected on backend)
    async createBooking(booking) {
      const payload = { ...booking };

      // 1) POST /api/bookings
      let r = await apiRequest("bookings", { method: "POST", body: payload });
      // 2) legacy action
      if (!r.ok) r = await apiAction("bookings", "create", payload);
      if (!r.ok) r = await apiAction("bookings", "add", payload);

      if (!r.ok) {
        // pass through conflict-like payloads if provided
        const code = r.data?.code || r.data?.errorCode || null;
        return { ok: false, code, message: r.message || "Booking failed", conflict: r.data?.conflict };
      }

      const d = r.data || {};
      return { ok: true, booking: d.booking || d.data || d.item || payload };
    },

    // Backward compat: old UI may call addBooking (no checks). Route it to createBooking.
    async addBooking(booking) {
      const res = await this.createBooking(booking);
      return res.ok ? res.booking : null;
    },

    async deleteBooking(bookingId) {
      const id = String(bookingId || "");
      if (!id) return { ok: false, message: "Missing bookingId" };

      // 1) DELETE /api/bookings/{id}
      let r = await apiRequest(`bookings/${encodeURIComponent(id)}`, { method: "DELETE" });
      // 2) DELETE /api/bookings?id=...
      if (!r.ok) r = await apiRequest("bookings", { method: "DELETE", query: { id } });
      // 3) legacy action
      if (!r.ok) r = await apiAction("bookings", "delete", { id });
      if (!r.ok) r = await apiAction("bookings", "remove", { id });

      return r.ok ? { ok: true } : { ok: false, message: r.message || "Delete failed" };
    },

    async cancelBooking(bookingId, userId) {
      const id = String(bookingId || "");
      const uid = userId != null ? String(userId) : null;
      if (!id) return { ok: false, message: "Missing bookingId" };

      // 1) PATCH /api/bookings/{id}
      let r = await apiRequest(`bookings/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: { status: "cancelled", userId: uid },
      });
      // 2) legacy POST action
      if (!r.ok) r = await apiAction("bookings", "cancel", { id, userId: uid });

      return r.ok ? { ok: true, booking: r.data?.booking || r.data?.data } : { ok: false, message: r.message || "Cancel failed" };
    },

    async updateBookingStatus(bookingId, status, decidedByUserId = null) {
      const id = String(bookingId || "");
      const st = String(status || "").toLowerCase();
      const by = decidedByUserId != null ? String(decidedByUserId) : null;
      if (!id) return { ok: false, message: "Missing bookingId" };
      if (!st) return { ok: false, message: "Missing status" };

      // 1) PATCH /api/bookings/{id}
      let r = await apiRequest(`bookings/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: { status: st, decidedBy: by },
      });
      // 2) legacy action
      if (!r.ok) r = await apiAction("bookings", "updateStatus", { id, status: st, decidedBy: by });
      if (!r.ok) r = await apiAction("bookings", "setStatus", { id, status: st, decidedBy: by });

      if (!r.ok) {
        const code = r.data?.code || r.data?.errorCode || null;
        return { ok: false, code, message: r.message || "Update failed", conflict: r.data?.conflict };
      }
      return { ok: true, booking: r.data?.booking || r.data?.data };
    },
  };
})();