// Vathy: talks to your Worker (no keys for users), keeps the login token, shows "My plan" and the owner's "Admin".
(function () {
  const WORKER = "https://vathy-proxy.sgunagugan.workers.dev";   // your Worker address (no slash at the end)
  if (WORKER.includes("YOUR-WORKER-URL")) return;                  // not set up yet: keep the key boxes as they are

  // ----- Pro plan payment details: fill these in -----
  const AMOUNT = 99;                             // price in rupees (each payment gives 30 days)
  const PRICE = "\u20B9" + AMOUNT;
  const UPI_ID = "YOUR-UPI-ID";                  // your UPI ID, e.g. name@oksbi
  const WHATSAPP = "YOUR-WHATSAPP-NUMBER";       // digits with country code, e.g. 919876543210

  const SKEY = "vathy_session";
  const realFetch = window.fetch.bind(window);
  const session = () => { try { return localStorage.getItem(SKEY) || ""; } catch (e) { return ""; } };
  const post = (path, body) => realFetch(WORKER + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + session() },
    body: typeof body === "string" ? body : JSON.stringify(body || {})
  });

  // Send the AI and search requests through the Worker
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    const body = init && init.body;
    if (url.startsWith("https://api.groq.com/")) return post("/groq", body);
    if (url.startsWith("https://api.tavily.com/")) return post("/tavily", body);
    return realFetch(input, init);
  };

  // When someone signs in with Google, swap that sign-in for a Vathy login token
  const baseParse = parseJwt;
  parseJwt = function (t) { login(t); return baseParse(t); };
  async function login(credential) {
    try {
      const r = await realFetch(WORKER + "/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential: credential }) });
      const d = await r.json();
      if (r.ok && d.session) { try { localStorage.setItem(SKEY, d.session); } catch (e) {} checkOwner(); }
      else setStatus((d.error && d.error.message) || "Sign-in check failed.");
    } catch (e) { setStatus("Could not reach the Vathy server."); }
  }
  document.addEventListener("click", e => {
    if (e.target && e.target.closest && e.target.closest("#signout")) { try { localStorage.removeItem(SKEY); } catch (_) {} }
  }, true);

  // Hide the key boxes: the app thinks a key is present
  function hideKeyBoxes() {
    document.querySelectorAll("header input").forEach(b => { b.value = "server"; b.style.display = "none"; });
  }
  hideKeyBoxes();
  window.addEventListener("load", () => {
    hideKeyBoxes();
    setTimeout(() => {
      if (typeof user !== "undefined" && user && !session()) setStatus("Please sign out and sign in once more to finish setting up.");
      checkOwner();
      if (/[?&]paid=1(&|$)/.test(window.location.search) && session()) watchPayment();
    }, 1000);
  });
  setTimeout(hideKeyBoxes, 800);

  // ---------- Styles ----------
  const css = document.createElement("style");
  css.textContent = `
    .ppanel { position: fixed; inset: 0; z-index: 60; background: var(--bg); display: flex; flex-direction: column; overflow-y: auto; }
    .ppanel[hidden] { display: none; }
    .ppanel .ph { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid var(--line); background: var(--panel); font-weight: 600; }
    .ppanel .ph button { background: none; border: 0; color: var(--muted); font-size: 22px; cursor: pointer; padding: 0 6px; }
    .ppanel .pb { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
    .ppanel .pcard { padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
    .ppanel .pbig { font-size: 22px; font-weight: 700; }
    .ppanel .pm { color: var(--muted); font-size: 14px; margin-top: 2px; }
    .ppanel .plink, .ppanel .pbtn { display: block; text-align: center; margin-top: 10px; padding: 11px 14px; border: 0; border-radius: 10px; background: var(--accent); color: #fff; font: inherit; text-decoration: none; cursor: pointer; }
    .ppanel .pbtn.ghost { background: transparent; color: var(--muted); border: 1px solid var(--line); }
    .ppanel .prow { display: flex; gap: 8px; }
    .ppanel .prow > * { flex: 1; min-width: 0; margin-top: 0; }
    .ppanel .urow { text-align: left; background: var(--panel); color: var(--text); border: 1px solid var(--line); padding: 10px 12px; border-radius: 10px; font: inherit; cursor: pointer; }
    .ppanel .ulist { display: flex; flex-direction: column; gap: 6px; }
  `;
  document.head.append(css);

  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  function makePanel(id, title) {
    const p = mk("div", "ppanel"); p.id = id; p.hidden = true;
    const h = mk("div", "ph"), t = mk("span", "", title), c = mk("button", "", "\u2715"); c.setAttribute("aria-label", "Close");
    h.append(t, c);
    const b = mk("div", "pb"); p.append(h, b); document.body.append(p);
    c.addEventListener("click", () => { p.hidden = true; });
    return { panel: p, body: b };
  }
  function card(big, lines) {
    const c = mk("div", "pcard"); c.append(mk("div", "pbig", big));
    lines.forEach(t => c.append(mk("div", "pm", t)));
    return c;
  }
  const link = (label, href) => { const a = mk("a", "plink", label); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
  const dateOf = ts => new Date(ts * 1000).toLocaleDateString();

  // ---------- My plan ----------
  const plan = makePanel("planPanel", "My plan");
  let lastUntil = 0;
  function payCard(email, renew, pay) {
    const c = card((renew ? "Renew Pro: " : "Get Pro: ") + PRICE + " per month", ["Longer code and answers, a stronger AI and higher daily limits. Each payment gives 30 days."]);
    if (pay) {                                                      // automatic payment through Razorpay
      c.append(mk("div", "pm", "Pay securely with UPI or card. Pro switches on by itself within about a minute."));
      const b = mk("button", "pbtn", "Pay " + PRICE + " now"), note = mk("div", "pm");
      b.addEventListener("click", async () => {
        b.disabled = true; note.textContent = "Opening the payment page...";
        try {
          try { localStorage.setItem("vathy_pro_before", String(lastUntil)); } catch (_) {}
          const r = await post("/pay/create", {}), d = await r.json();
          if (r.ok && d.url) { window.location.href = d.url; return; }
          note.textContent = (d.error && d.error.message) || "Could not start the payment.";
        } catch (e) { note.textContent = "Could not reach the Vathy server."; }
        b.disabled = false;
      });
      c.append(b, note);
      return c;
    }
    if (UPI_ID.startsWith("YOUR")) { c.append(mk("div", "pm", "Pro is coming soon.")); return c; }   // manual UPI way
    c.append(mk("div", "pm", "1. Pay " + PRICE + " with UPI. 2. Send the payment screenshot on WhatsApp. 3. Pro is switched on within about a day."));
    c.append(link("Pay " + PRICE + " with UPI", "upi://pay?pa=" + encodeURIComponent(UPI_ID) + "&pn=Vathy&am=" + AMOUNT + "&cu=INR&tn=" + encodeURIComponent("Vathy Pro " + email)));
    if (!WHATSAPP.startsWith("YOUR")) c.append(link("I have paid: send proof", "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent("I paid " + PRICE + " for Vathy Pro. My account: " + email)));
    return c;
  }
  async function showPlan() {
    plan.panel.hidden = false; plan.body.textContent = "Loading...";
    try {
      const r = await post("/me", {}), d = await r.json();
      if (!r.ok) { plan.body.textContent = (d.error && d.error.message) || "Could not load your plan."; return; }
      plan.body.textContent = "";
      lastUntil = d.plan_until || 0;
      const left = d.plan_until ? Math.ceil((d.plan_until * 1000 - Date.now()) / 86400000) : 0;
      plan.body.append(
        card(d.plan === "pro" ? "Pro" + (d.plan_until ? " until " + dateOf(d.plan_until) : "") : "Free",
          [d.email].concat(d.plan_until ? [left + " day" + (left === 1 ? "" : "s") + " left"] : [])),
        card("AI requests today", [d.used.ai + " of " + d.limits.ai + " used"]),
        card("Web searches today", [d.used.search + " of " + d.limits.search + " used"]),
        card("Limits reset", ["Every day at midnight UTC."])
      );
      if (d.plan === "free" || (d.plan_until && left <= 5)) plan.body.append(payCard(d.email, d.plan === "pro", d.pay));
    } catch (e) { plan.body.textContent = "Could not reach the Vathy server."; }
  }

  // ---------- After paying: wait until Pro switches on ----------
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function watchPayment() {
    try { window.history.replaceState(null, "", window.location.pathname); } catch (e) {}
    let before = 0; try { before = Number(localStorage.getItem("vathy_pro_before")) || 0; } catch (e) {}
    plan.panel.hidden = false; plan.body.textContent = "";
    plan.body.append(card("Checking your payment...", ["This takes up to a minute. Please keep this page open."]));
    for (let i = 0; i < 20; i++) {
      try { const r = await post("/me", {}), d = await r.json(); if (r.ok && d.plan === "pro" && (d.plan_until || 0) > before) { showPlan(); return; } } catch (e) {}
      await sleep(3000);
    }
    plan.body.textContent = "";
    plan.body.append(card("Payment not confirmed yet", ["If you paid, Pro appears soon. Open the menu and tap My plan to check again, or message the owner with your payment details."]));
  }

  // ---------- Admin (owner only): give or remove Pro ----------
  const adm = makePanel("admPanel", "Admin");
  const emailIn = mk("input"); emailIn.type = "email"; emailIn.placeholder = "Customer's Google email"; emailIn.autocomplete = "off"; emailIn.autocapitalize = "none";
  const daysIn = mk("input"); daysIn.type = "number"; daysIn.value = "30"; daysIn.min = "1"; daysIn.max = "366";
  const give = mk("button", "pbtn", "Give Pro"), take = mk("button", "pbtn ghost", "Remove Pro");
  const msg = mk("div", "pm"), listTitle = mk("div", "pbig", "Recent users"), ulist = mk("div", "ulist");
  const payTitle = mk("div", "pbig", "Recent payments"), plist = mk("div", "ulist");
  const row = mk("div", "prow"); row.append(give, take);
  const del = mk("button", "pbtn ghost", "Delete user"); del.style.color = "#ef4444"; del.style.borderColor = "#ef4444";
  const dayRow = mk("div", "pm", "Days of Pro to give (a payment of " + PRICE + " = 30):");
  adm.body.append(emailIn, dayRow, daysIn, row, del, msg, listTitle, ulist, payTitle, plist);
  async function loadUsers() {
    ulist.textContent = "Loading...";
    try {
      const r = await post("/admin/users", {}), d = await r.json();
      ulist.textContent = "";
      (d.users || []).forEach(u => {
        const b = mk("button", "urow", (u.name || u.email) + "\n" + u.email + " \u2022 " + u.plan + (u.plan_until ? " until " + dateOf(u.plan_until) : ""));
        b.style.whiteSpace = "pre-line";
        b.addEventListener("click", () => { emailIn.value = u.email; });
        ulist.append(b);
      });
    } catch (e) { ulist.textContent = "Could not load users."; }
  }
  async function loadPayments() {
    plist.textContent = "Loading...";
    try {
      const r = await post("/admin/payments", {}), d = await r.json();
      plist.textContent = "";
      if (!(d.payments || []).length) plist.append(mk("div", "pm", "No automatic payments yet."));
      (d.payments || []).forEach(x => plist.append(mk("div", "pm", "\u20B9" + (x.amount / 100) + " \u2022 " + x.email + " \u2022 " + dateOf(x.created) + " \u2022 Pro until " + dateOf(x.plan_until))));
    } catch (e) { plist.textContent = "Could not load payments."; }
  }
  async function act(path, text) {
    msg.textContent = "Working...";
    try {
      const r = await post(path, { email: emailIn.value, days: daysIn.value }), d = await r.json();
      msg.textContent = r.ok ? text(d) : ((d.error && d.error.message) || "Failed.");
      if (r.ok) { loadUsers(); loadPayments(); }
    } catch (e) { msg.textContent = "Could not reach the Vathy server."; }
  }
  give.addEventListener("click", () => act("/admin/grant", d => d.email + " has Pro until " + dateOf(d.plan_until) + "."));
  take.addEventListener("click", () => act("/admin/revoke", d => d.email + " is back on the Free plan."));
  del.addEventListener("click", () => {
    if (!emailIn.value.trim()) { msg.textContent = "Tap a user in the list first."; return; }
    if (!confirm("Delete " + emailIn.value.trim() + " from Vathy? Their plan and usage are removed. They are NOT blocked and can sign in again.")) return;
    act("/admin/delete", d => { emailIn.value = ""; return d.email + " was deleted."; });
  });

  // ---------- Menu items ----------
  const menu = document.getElementById("menu");
  if (menu) {
    const b = mk("button", "", "My plan");
    b.addEventListener("click", () => { menu.hidden = true; showPlan(); });
    menu.append(b);
  }
  let adminAdded = false;
  async function checkOwner() {
    if (adminAdded || !menu || !session()) return;
    try {
      const r = await post("/me", {}), d = await r.json();
      if (r.ok && d.owner) {
        adminAdded = true;
        const b = mk("button", "", "Admin");
        b.addEventListener("click", () => { menu.hidden = true; msg.textContent = ""; adm.panel.hidden = false; loadUsers(); loadPayments(); });
        menu.append(b);
      }
    } catch (e) {}
  }
})();
