// auth-ui.js
// Navbar login/logout + user badge
// - Admin users see: Admin Panel
// - Customer users see: My Orders

document.addEventListener("DOMContentLoaded", () => {
  const signInBtn = document.getElementById("signInBtn");
  const signUpBtn = document.getElementById("signUpBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const userBadge = document.getElementById("userBadge");
  const adminLink = document.getElementById("adminLink");
  const ordersLink = document.getElementById("ordersLink");

  // If this page doesn't have a navbar user area, do nothing
  if (!signInBtn && !signUpBtn && !logoutBtn && !userBadge && !adminLink && !ordersLink) return;

  const user = window.DataService?.getAuthUser?.() || null;

  const show = (el) => {
    if (el) el.style.display = "inline-flex";
  };
  const hide = (el) => {
    if (el) el.style.display = "none";
  };

  if (!user) {
    // not logged in
    show(signInBtn);
    show(signUpBtn);
    hide(logoutBtn);
    hide(userBadge);
    hide(adminLink);
    hide(ordersLink);
    return;
  }

  // logged in
  hide(signInBtn);
  hide(signUpBtn);
  show(logoutBtn);

  if (userBadge) {
    show(userBadge);
    const label = user.role === "admin" ? "Admin" : (user.name ? user.name : user.email);
    userBadge.textContent = label;
  }

  if (user.role === "admin") {
    show(adminLink);
    hide(ordersLink);
  } else {
    hide(adminLink);
    show(ordersLink);
  }

  logoutBtn?.addEventListener("click", () => {
    window.DataService?.logout?.();
    window.location.href = "index.html";
  });
});
