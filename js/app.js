/* =========================================================
   İpek PT — Uygulama (danışan + antrenör)
   ========================================================= */
(function () {
  const S = window.Store, C = window.APP_CONFIG, U = window.StoreUtil;
  const root = document.getElementById("root");
  const st = { me: null, unsub: null, chatHook: null, unread: 0, installEvt: null, cleanup: [] };

  /* ---------------- yardımcılar ---------------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  const parseD = (d) => { if (!d) return null; if (d.length === 10) { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd); } return new Date(d); };
  const fmtD = (d) => { const x = parseD(d); return x ? x.getDate() + " " + MONTHS[x.getMonth()] : ""; };
  const fmtDY = (d) => { const x = parseD(d); return x ? x.getDate() + " " + MONTHS[x.getMonth()] + " " + x.getFullYear() : ""; };
  const fmtT = (d) => { const x = new Date(d); return x.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }); };
  const daysSince = (d) => { if (!d) return 9999; return Math.floor((Date.now() - parseD(d).getTime()) / 86400000); };
  function rel(d) {
    if (!d) return "hiç";
    const m = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
    if (m < 2) return "şimdi"; if (m < 60) return m + " dk önce";
    const h = Math.floor(m / 60); if (h < 24) return h + " sa önce";
    const g = Math.floor(h / 24); return g === 1 ? "dün" : g + " gün önce";
  }
  const initials = (n) => (n || "?").trim().split(/\s+/).slice(0, 2).map(x => x[0]).join("").toLocaleUpperCase("tr-TR");
  const num = (v) => { if (v === "" || v === null || v === undefined) return null; const n = parseFloat(String(v).replace(",", ".")); return isNaN(n) ? null : n; };
  const fmtN = (n, d = 1) => n === null || n === undefined ? "–" : Number(n).toLocaleString("tr-TR", { maximumFractionDigits: d });
  const isTrainer = () => st.me && st.me.role === "trainer";
  function toast(msg, ms = 2600) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }
  function errMsg(e) { console.error(e); toast((e && e.message) || "Bir hata oluştu", 4000); }
  function modal(title, html, onMount) {
    const m = document.createElement("div"); m.className = "modal";
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>${esc(title)}<button class="x" aria-label="Kapat">×</button></h3>${html}</div>`;
    const close = () => m.remove();
    m.addEventListener("click", e => { if (e.target === m || e.target.closest(".x")) close(); });
    document.body.appendChild(m);
    if (onMount) onMount(m.querySelector(".sheet"), close);
    return close;
  }
  function confirmBox(text) {
    return new Promise(res => {
      modal("Emin misiniz?", `<p>${esc(text)}</p><div class="row" style="justify-content:flex-end"><button class="btn btn--ghost btn--sm" data-n>Vazgeç</button><button class="btn btn--sm" data-y>Evet</button></div>`, (el, close) => {
        $("[data-n]", el).onclick = () => { close(); res(false); };
        $("[data-y]", el).onclick = () => { close(); res(true); };
      });
    });
  }
  function lightbox(src) { modal("", `<img src="${esc(src)}" style="width:100%;border-radius:14px">`); }
  function pickFile(accept, capture) {
    return new Promise(res => {
      const i = document.createElement("input"); i.type = "file"; i.accept = accept; if (capture) i.capture = capture;
      i.onchange = () => res(i.files[0] || null); i.click();
    });
  }
  async function hydrateImgs(el) {
    for (const img of $$("img[data-path]", el)) {
      img.onerror = () => imgFallback(img);
      img.src = await S.fileUrl(img.dataset.path, img.dataset.bucket || "private");
    }
    for (const a of $$("audio[data-path]", el)) a.src = await S.fileUrl(a.dataset.path);
    for (const a of $$("a[data-path]", el)) a.href = await S.fileUrl(a.dataset.path, a.dataset.bucket || "private");
  }
  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

  /* ---------------- grafikler (SVG) ---------------- */
  function lineChart(rows, color = "#24315e", unit = "") {
    const pts = rows.filter(r => r.v !== null && r.v !== undefined);
    if (pts.length < 2) return `<div class="empty">Grafik için en az 2 ölçüm gerekli.</div>`;
    const W = 560, H = 200, L = 34, R = 12, T = 14, B = 26;
    const xs = pts.map(p => parseD(p.d).getTime()), ys = pts.map(p => p.v);
    let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) x1 = x0 + 1;
    let y0 = Math.min(...ys), y1 = Math.max(...ys); const pad = Math.max((y1 - y0) * .2, .5); y0 -= pad; y1 += pad;
    const X = t => L + (t - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const path = pts.map((p, i) => (i ? "L" : "M") + X(xs[i]).toFixed(1) + " " + Y(p.v).toFixed(1)).join(" ");
    const area = path + ` L${X(xs[xs.length - 1]).toFixed(1)} ${H - B} L${X(xs[0]).toFixed(1)} ${H - B} Z`;
    const id = "g" + Math.random().toString(36).slice(2, 7);
    let grid = "";
    for (let i = 0; i <= 3; i++) { const v = y0 + (y1 - y0) * i / 3; grid += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eef0f4"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${fmtN(v, 1)}</text>`; }
    const step = Math.ceil(pts.length / 6);
    const labels = pts.map((p, i) => (i % step === 0 || i === pts.length - 1) ? `<text x="${X(xs[i])}" y="${H - 8}" text-anchor="middle">${fmtD(p.d)}</text>` : "").join("");
    const dots = pts.map((p, i) => `<circle cx="${X(xs[i])}" cy="${Y(p.v)}" r="${i === pts.length - 1 ? 5 : 3.5}" fill="#fff" stroke="${color}" stroke-width="2.5"><title>${fmtD(p.d)}: ${fmtN(p.v)} ${unit}</title></circle>`).join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#${id})"/><path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${dots}${labels}</svg>`;
  }
  function waterBars(rows, goal, days = 7) {
    const W = 560, H = 170, B = 24, T = 10;
    const map = {}; rows.forEach(r => map[r.date] = r.ml);
    const list = []; for (let i = days - 1; i >= 0; i--) { const d = U.daysAgo(i); list.push({ d, ml: map[d] || 0 }); }
    const max = Math.max(goal * 1.15, ...list.map(x => x.ml)), bw = (W - 20) / days;
    const gy = T + (1 - goal / max) * (H - T - B);
    const bars = list.map((x, i) => {
      const h = (x.ml / max) * (H - T - B), xx = 10 + i * bw + bw * .2, ok = x.ml >= goal;
      const dn = parseD(x.d).toLocaleDateString("tr-TR", { weekday: "short" });
      return `<rect x="${xx}" y="${H - B - h}" width="${bw * .6}" height="${Math.max(h, 2)}" rx="7" fill="${ok ? "#3ba7f0" : "#b9def8"}"><title>${fmtD(x.d)}: ${fmtN(x.ml / 1000, 2)} L</title></rect><text x="${xx + bw * .3}" y="${H - 7}" text-anchor="middle">${dn}</text>`;
    }).join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}"><line x1="10" x2="${W - 10}" y1="${gy}" y2="${gy}" stroke="#3ba7f0" stroke-dasharray="5 5" opacity=".6"/><text x="${W - 12}" y="${gy - 5}" text-anchor="end">hedef ${fmtN(goal / 1000, 1)} L</text>${bars}</svg>`;
  }
  function ring(pct, color = "#3ba7f0") {
    const r = 52, c = 2 * Math.PI * r, p = Math.min(pct, 1);
    return `<svg width="120" height="120" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" fill="none" stroke="#e6f4fe" stroke-width="12"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" style="transition:stroke-dashoffset .6s"/></svg>`;
  }

  /* ---------------- giriş / kayıt ---------------- */
  function renderAuth(mode = (location.hash === "#kayit" ? "up" : "in"), notice) {
    root.innerHTML = `
    <div class="auth">
      <div class="auth__side">
        <a href="index.html" class="logo"><span class="sign" style="color:var(--cream)">${esc(C.TRAINER_NAME)}<b>PT</b></span></a>
        <div class="hide-m"><h2>Koçun cebinde.</h2><p>Programların, mesajların, gelişim grafiklerin, su ve beslenme takibin tek yerde. Bilgilerini sadece sen ve ${esc(C.TRAINER_NAME)} görür.</p></div>
        <p class="small hide-m" style="margin:0">© ${new Date().getFullYear()} ${esc(C.BRAND)}</p>
      </div>
      <div class="auth__form"><div class="auth__box">
        <div class="seg"><button data-m="in" class="${mode === "in" ? "on" : ""}">Giriş Yap</button><button data-m="up" class="${mode === "up" ? "on" : ""}">Kayıt Ol</button></div>
        <h2 style="font-size:1.6rem">${mode === "in" ? "Tekrar hoş geldin 👋" : "Hesabını oluştur"}</h2>
        <p class="small">${mode === "in" ? "E-posta adresin veya telefon numaran ve şifrenle giriş yap." : "E-posta ya da telefon numaranla kayıt olabilirsin."}</p>
        ${notice ? `<div class="form-ok">${esc(notice)}</div>` : ""}
        <div class="form-err" id="err" hidden></div>
        <form id="authForm">
          ${mode === "up" ? `<div class="field"><label>Ad Soyad</label><input class="input" name="name" required maxlength="120" autocomplete="name" placeholder="Adın Soyadın"></div>` : ""}
          <div class="field"><label>E-posta veya telefon</label><input class="input" name="id" required autocomplete="username" placeholder="ornek@mail.com ya da 05xx xxx xx xx"></div>
          ${mode === "up" ? `<div class="grid grid-2"><div class="field"><label>Yaş</label><input class="input" name="age" type="number" min="10" max="100" inputmode="numeric" required placeholder="örn. 27"></div>
            <div class="field"><label>Daha önce spor yaptın mı?</label><select class="input" name="sh" required><option value="">Seç…</option><option>Evet</option><option>Hayır</option></select></div></div>
            <div class="field" id="shd" hidden><label>Ne kadar süre, hangi spor?</label><input class="input" name="shd" maxlength="250" placeholder="örn. 1 yıl salon, pilates"></div>` : ""}
          <div class="field"><label>Şifre</label><input class="input" name="pw" type="password" required ${mode === "in" ? "" : `minlength="8"`} autocomplete="${mode === "in" ? "current-password" : "new-password"}" placeholder="${mode === "in" ? "Şifren" : "En az 8 karakter"}"></div>
          ${mode === "up" ? `<label class="small row" style="gap:8px;margin-bottom:12px;align-items:flex-start"><input type="checkbox" required style="margin-top:4px"> <span>Bilgilerimin sadece antrenörüm tarafından görülmesini ve takibim için kullanılmasını kabul ediyorum.</span></label>` : ""}
          <button class="btn btn--block" type="submit">${mode === "in" ? "Giriş Yap" : "Kayıt Ol"}</button>
        </form>
        ${mode === "in" ? `<p class="small center" style="margin-top:14px"><a href="#" id="forgot" class="hl">Şifremi unuttum</a></p>` : ""}
        ${!S.live ? `<div class="demo-box"><b>Demo modu</b> · Veriler örnektir ve sadece bu tarayıcıda saklanır.<br>Antrenör: <b>ipek@demo.com</b> · Danışan: <b>ayse@demo.com</b> · Şifre: <b>demo123</b>
          <div class="row wrap"><button class="btn btn--sm btn--dark" data-demo="t-ipek">Antrenör olarak dene</button><button class="btn btn--sm" data-demo="c-ayse">Danışan olarak dene</button></div></div>` : ""}
        <p class="small center" style="margin-top:18px"><a href="index.html">← Siteye dön</a></p>
      </div></div>
    </div>`;
    $$("[data-m]").forEach(b => b.onclick = () => renderAuth(b.dataset.m));
    $$("[data-demo]").forEach(b => b.onclick = async () => { st.me = await S.demoLogin(b.dataset.demo); location.hash = "#/"; boot(); });
    const err = $("#err");
    const shSel = $("#authForm select[name=sh]");
    if (shSel) shSel.onchange = () => { $("#shd").hidden = shSel.value !== "Evet"; };
    $("#authForm").onsubmit = async (e) => {
      e.preventDefault(); err.hidden = true;
      const f = e.target, btn = $("button[type=submit]", f); btn.disabled = true;
      try {
        if (mode === "in") st.me = await S.signIn(f.id.value, f.pw.value);
        else {
          st.me = await S.signUp({ name: f.name.value.trim(), identifier: f.id.value, password: f.pw.value });
          const extra = { age: parseInt(f.age.value, 10) || null, sport_history: f.sh.value + (f.sh.value === "Evet" && f.shd.value.trim() ? " – " + f.shd.value.trim() : "") };
          try { await S.updateProfile(st.me.id, extra); Object.assign(st.me, extra); } catch (e2) { console.warn(e2); }
        }
        location.hash = "#/"; boot();
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
    };
    const fg = $("#forgot");
    if (fg) fg.onclick = async (e) => {
      e.preventDefault(); err.hidden = true;
      const v = $("#authForm").id.value;
      if (!v) { err.textContent = "Önce e-posta adresini yaz."; err.hidden = false; return; }
      try { await S.resetPassword(v); renderAuth("in", "Şifre sıfırlama bağlantısı e-postana gönderildi."); }
      catch (ex) { err.textContent = ex.message; err.hidden = false; }
    };
  }

  /* ---------------- iskelet ---------------- */
  const CLIENT_TABS = [["#/", "home", "Bugün"], ["#/programlar", "dumbbell", "Programlar"], ["#/mesajlar", "chat", "Mesajlar"], ["#/gelisim", "chart", "Gelişim"], ["#/beslenme", "food", "Beslenme"]];
  const TRAINER_TABS = [["#/", "home", "Panel"], ["#/danisanlar", "users", "Danışanlar"], ["#/mesajlar", "chat", "Mesajlar"], ["#/programlar", "dumbbell", "Programlar"], ["#/profil", "user", "Profil"]];
  function shell() {
    const tabs = isTrainer() ? TRAINER_TABS : CLIENT_TABS;
    root.innerHTML = `
    <div class="app-shell">
      <nav class="tabbar"><div class="tabbar__in">
        <a href="index.html" class="logo"><span class="sign">${esc(C.TRAINER_NAME)}<b>PT</b></span></a>
        ${tabs.map(t => `<a class="tab" href="${t[0]}" data-tab="${t[0]}">${icon(t[1])}<span>${t[2]}</span>${t[0] === "#/mesajlar" ? `<span class="badge" id="unreadBadge" hidden></span>` : ""}</a>`).join("")}
      </div></nav>
      <div class="app-col">
        <header class="topbar"><div><div class="sub" id="tbSub"></div><h1 id="tbTitle"></h1></div>
          <div class="row">${!S.live ? `<span class="demo-pill">DEMO</span>` : ""}<a class="avatar ${isTrainer() ? "avatar--g" : ""}" href="#/profil" title="Profil">${esc(initials(st.me.full_name))}</a></div></header>
        <main class="main" id="main"></main>
      </div>
    </div>`;
    if (st.unsub) st.unsub();
    st.unsub = S.subscribe(isTrainer() ? null : st.me.id, (m) => {
      if (st.chatHook && st.chatHook.cid === m.client_id) st.chatHook.fn(m);
      else if (m.sender_id !== st.me.id) { refreshUnread(); toast("Yeni mesaj 💬"); }
      if (st.inboxHook) st.inboxHook();
    });
    refreshUnread();
  }
  async function refreshUnread() {
    try {
      let n = 0;
      if (isTrainer()) { const all = await S.allMessagesMeta(); n = all.filter(m => !m.read_at && m.sender_id !== st.me.id).length; }
      else { const ms = await S.listMessages(st.me.id); n = ms.filter(m => !m.read_at && m.sender_id !== st.me.id).length; }
      st.unread = n;
      const b = $("#unreadBadge"); if (b) { b.textContent = n; b.hidden = !n; }
    } catch (e) { /* sessiz */ }
  }
  function setTitle(t, sub) { $("#tbTitle").textContent = t; $("#tbSub").textContent = sub || ""; document.title = t + " · " + C.BRAND; }

  async function route() {
    if (!st.me) return;
    st.cleanup.forEach(f => f()); st.cleanup = []; st.chatHook = null; st.inboxHook = null;
    const h = location.hash || "#/";
    const parts = h.replace(/^#\/?/, "").split("/");
    $$(".tab").forEach(t => t.classList.toggle("on", t.dataset.tab === "#/" + (parts[0] === "danisan" ? "danisanlar" : parts[0] === "program" ? "programlar" : parts[0])));
    const main = $("#main"); if (!main) return; main.onclick = null; main.innerHTML = `<div class="spinner"></div>`; window.scrollTo(0, 0);
    try {
      if (isTrainer()) {
        if (!parts[0]) await tDashboard(main);
        else if (parts[0] === "danisanlar") await tClients(main);
        else if (parts[0] === "danisan") await tClient(main, parts[1], parts[2] || "ozet", parts[3]);
        else if (parts[0] === "mesajlar") await tInbox(main);
        else if (parts[0] === "programlar") await tPrograms(main);
        else if (parts[0] === "program") await tProgram(main, parts[1]);
        else if (parts[0] === "profil") await profile(main);
        else go("#/");
      } else {
        if (!parts[0]) await cHome(main);
        else if (parts[0] === "programlar") await cPrograms(main);
        else if (parts[0] === "program") await cProgram(main, parts[1]);
        else if (parts[0] === "mesajlar") { setTitle("Mesajlar", "Birebir"); await chatView(main, st.me.id, C.TRAINER_NAME + " · Antrenörün"); }
        else if (parts[0] === "gelisim") { setTitle("Gelişimim", "Ölçümler & fotoğraflar"); await progressView(main, st.me.id); }
        else if (parts[0] === "beslenme") { setTitle("Beslenme", "Plan, su & öğün günlüğü"); await nutritionView(main, st.me.id); }
        else if (parts[0] === "profil") await profile(main);
        else go("#/");
      }
    } catch (e) { main.innerHTML = `<div class="card empty">Bir hata oluştu: ${esc(e.message)}</div>`; console.error(e); }
  }

  /* ================= DANIŞAN ================= */
  async function cHome(main) {
    const hr = new Date().getHours();
    setTitle((hr < 12 ? "Günaydın" : hr < 18 ? "İyi günler" : "İyi akşamlar") + ", " + (st.me.full_name || "").split(" ")[0] + " 👋", new Date().toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" }));
    const [meas, plan, access, programs, meals] = await Promise.all([
      S.listMeasurements(st.me.id), S.getPlan(st.me.id), S.listAccess(st.me.id), S.listPrograms(), S.listMeals(st.me.id, 1)
    ]);
    const last = meas[meas.length - 1], first = meas[0];
    const start = st.me.start_weight || (first && first.weight);
    const diff = last && start ? last.weight - start : null;
    const myProgs = programs.filter(p => access.some(a => a.program_id === p.id && (!a.expires_at || a.expires_at >= U.today())));
    main.innerHTML = `
      ${installTip()}
      <div class="grid grid-main">
        <div>
          <div class="card" id="waterCard"></div>
          <div class="grid grid-3 keep" style="margin-top:14px">
            <div class="kpi"><small>Güncel kilo</small><b>${last ? fmtN(last.weight) + " kg" : "–"}</b>${diff !== null ? `<span class="delta ${diff <= 0 ? "up" : "down"}">${diff > 0 ? "+" : ""}${fmtN(diff)} kg</span>` : `<span class="delta muted">ölçüm ekle</span>`}</div>
            <div class="kpi"><small>Hedef</small><b>${st.me.target_weight ? fmtN(st.me.target_weight) + " kg" : "–"}</b><span class="delta muted">${last && st.me.target_weight ? fmtN(Math.abs(last.weight - st.me.target_weight)) + " kg kaldı" : "profilde belirle"}</span></div>
            <div class="kpi"><small>Son ölçüm</small><b>${last ? fmtD(last.date) : "–"}</b><span class="delta ${last && daysSince(last.date) > 7 ? "down" : "muted"}">${last ? (daysSince(last.date) > 7 ? "yeni ölçüm zamanı" : daysSince(last.date) + " gün önce") : ""}</span></div>
          </div>
          <div class="card">
            <h3>Bugünkü öğünlerim <a class="btn btn--soft btn--sm" href="#/beslenme">${icon("plus")}Öğün ekle</a></h3>
            ${meals.length ? meals.map(m => `<div class="meal"><b>${esc(m.meal)}</b><pre>${esc(m.note || "")}</pre>${m.trainer_reply ? `<div class="small" style="color:var(--coral-d)">💬 ${esc(C.TRAINER_NAME)}: ${esc(m.trainer_reply)}</div>` : ""}</div>`).join("") : `<p class="small muted" style="margin:0">Bugün henüz öğün eklemedin. Yediklerini yazarsan ${esc(C.TRAINER_NAME)} geri bildirim verir.</p>`}
          </div>
        </div>
        <div>
          <div class="card">
            <h3>Programlarım <a class="small hl" href="#/programlar">Tümü</a></h3>
            ${myProgs.length ? `<div class="grid">${myProgs.map(progRow).join("")}</div>` : `<p class="small muted">Henüz açık programın yok.</p><a class="btn btn--sm" href="#/programlar">Programlara göz at</a>`}
          </div>
          <div class="card">
            <h3>Diyet listem</h3>
            ${plan ? `${plan.calories ? `<div class="macro"><div><b>${plan.calories}</b><small>kcal</small></div><div><b>${plan.protein || "–"}g</b><small>protein</small></div><div><b>${plan.carbs || "–"}g</b><small>karb.</small></div><div><b>${plan.fat || "–"}g</b><small>yağ</small></div></div>` : ""}
              ${(plan.meals || []).slice(0, 3).map(m => `<div class="meal"><b>${esc(m.name)}</b><pre>${esc(m.items)}</pre></div>`).join("")}<a class="small hl" href="#/beslenme">Planın tamamı →</a>`
              : `<p class="small muted">${esc(C.TRAINER_NAME)} seninle özel olarak görüşüp sana uygun diyet listesini hazırlayacak. Hazır liste yok, tamamen sana özel.</p><a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="${waLink("Merhaba " + C.TRAINER_NAME + " Hocam, diyet listem için görüşmek istiyorum.")}">${icon("wa")}Diyet görüşmesi iste</a>`}
          </div>
          <a class="card row" target="_blank" rel="noopener" href="${waLink(zoomMessage())}" style="display:flex"><span class="avatar" style="background:#2d8cff">${icon("camera")}</span><div class="li__main"><b>Zoom ile özel ders</b><span>Canlı, birebir online ders için randevu al</span></div>${icon("right")}</a>
          <a class="card row" href="#/mesajlar" style="display:flex"><span class="avatar avatar--g">${esc(initials(C.TRAINER_NAME))}</span><div class="li__main"><b>${esc(C.TRAINER_NAME)}'ya yaz</b><span>Sorunu yaz, fotoğraf ya da sesli mesaj gönder</span></div>${st.unread ? `<span class="badge">${st.unread}</span>` : icon("right")}</a>
        </div>
      </div>`;
    main.insertAdjacentHTML("beforeend", `<div class="card" id="testiCard" style="margin-top:14px" hidden></div>`);
    bindInstall(main);
    waterWidget($("#waterCard", main), st.me.id, st.me.water_goal_ml || C.DEFAULT_WATER_GOAL_ML);
    testimonialsCard($("#testiCard", main), false);
  }

  /* ---------------- memnuniyet paylaşımları ---------------- */
  async function testimonialsCard(el, manage) {
    if (!el) return;
    let list = [];
    try { list = await S.listTestimonials(); } catch (e) { console.warn(e); }
    if (!manage && !list.length) return;
    el.hidden = false;
    el.innerHTML = `<h3><span class="row" style="gap:8px">${icon("heart")}Danışan memnuniyetleri</span>${manage ? `<button class="btn btn--sm" id="addT">${icon("plus")}Ekle</button>` : ""}</h3>
      ${manage ? `<p class="small muted">Buraya eklediğin yorum ve ekran görüntüleri tüm danışanların ana ekranında görünür.</p>` : ""}
      <div class="testis">${list.map(t => `<div class="testi">${t.file_path ? `<img data-bucket="testimonials" data-path="${esc(t.file_path)}" alt="">` : ""}${t.body ? `<p>${esc(t.body)}</p>` : ""}
        <div class="row between"><div class="who"><span class="avatar avatar--sm avatar--g">${esc(initials(t.name || "D"))}</span><div><b>${esc(t.name || "Danışan")}</b><br><span class="muted small">${fmtDY(t.created_at)}</span></div></div>
        ${manage ? `<button class="ico-btn" data-dt="${esc(t.id)}" title="Sil">${icon("trash")}</button>` : ""}</div></div>`).join("") || `<div class="empty">Henüz paylaşım yok.</div>`}</div>`;
    hydrateImgs(el).then(() => $$(".testi img", el).forEach(i => i.onclick = () => lightbox(i.src)));
    if (!manage) return;
    $$("[data-dt]", el).forEach(b => b.onclick = async () => { if (await confirmBox("Bu paylaşım silinsin mi?")) { await S.deleteTestimonial(b.dataset.dt); testimonialsCard(el, true); } });
    $("#addT", el).onclick = () => modal("Memnuniyet paylaşımı ekle", `<form id="tf">
      <div class="field"><label>Danışan adı (örn. Ayşe K.)</label><input class="input" name="name" placeholder="İsteğe bağlı"></div>
      <div class="field"><label>Yorum / mesaj</label><textarea class="input" name="body" maxlength="2000" placeholder="Danışanın memnuniyet mesajı"></textarea></div>
      <div class="field"><label>Fotoğraf ya da ekran görüntüsü (isteğe bağlı)</label><input class="input" type="file" name="file" accept="image/*"></div>
      <p class="small muted">Danışanın iznini almayı unutma. Paylaşım tüm danışanlara görünür.</p>
      <button class="btn btn--block">Paylaş</button></form>`, (m, close) => {
      $("#tf", m).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        if (!f.body.value.trim() && !f.file.files[0]) return toast("Bir yorum yaz ya da fotoğraf ekle.");
        const btn = $("button", f); btn.disabled = true;
        try { await S.addTestimonial({ name: f.name.value.trim(), body: f.body.value.trim(), file: f.file.files[0] || null }); close(); toast("Paylaşıldı 💙"); testimonialsCard(el, true); }
        catch (ex) { errMsg(ex); btn.disabled = false; }
      };
    });
  }
  function progRow(p, locked) {
    return `<a class="prog-row" href="#/program/${esc(p.id)}"><div class="prog-row__img ${locked ? "locked" : ""}"><img src="${esc(p.image || "")}" alt="">${locked ? `<span class="lk">${icon("lock")}</span>` : ""}</div>
      <div class="li__main"><b>${esc(p.title)}</b><span>${esc([p.duration, p.days].filter(Boolean).join(" · "))}</span>
      ${locked ? `<span style="color:var(--coral-d);font-weight:700">${p.price_monthly ? TL(p.price_monthly) + "/ay" : ""}${p.price_monthly && p.price_once ? " · " : ""}${p.price_once ? TL(p.price_once) + " tek sefer" : ""}</span>` : `<span class="chip chip--green" style="margin-top:4px;display:inline-flex">${icon("unlock")}Açık</span>`}</div>${icon("right")}</a>`;
  }
  async function waterWidget(el, cid, goal) {
    if (!el) return;
    const rows = await S.listWater(cid, 1);
    let ml = (rows.find(r => r.date === U.today()) || {}).ml || 0;
    const glass = 250, n = Math.ceil(goal / glass);
    const draw = () => {
      el.innerHTML = `<h3><span class="row" style="gap:8px">${icon("drop")}Su takibi</span> <span class="chip chip--water">${fmtN(ml / 1000, 2)} / ${fmtN(goal / 1000, 1)} L</span></h3>
        <div class="water"><div class="ring">${ring(ml / goal)}<div class="ring__txt"><div><b>%${Math.min(999, Math.round(ml / goal * 100))}</b><small>${ml >= goal ? "Hedef tamam! 🎉" : fmtN((goal - ml) / 1000, 2) + " L kaldı"}</small></div></div></div>
        <div style="flex:1;min-width:0"><div class="glasses">${Array.from({ length: n }, (_, i) => `<span class="glass ${i < Math.floor(ml / glass) ? "full" : ""}"></span>`).join("")}</div>
        <div class="wbtns"><button class="wbtn" data-w="250">+1 bardak</button><button class="wbtn" data-w="500">+500 ml</button><button class="wbtn wbtn--minus" data-w="-250" aria-label="Bir bardak çıkar">−</button></div></div></div>`;
      $$("[data-w]", el).forEach(b => b.onclick = async () => {
        const prev = ml; ml = Math.max(0, ml + Number(b.dataset.w)); draw();
        if (prev < goal && ml >= goal) toast("Su hedefini tamamladın 💧🎉");
        try { await S.setWater(cid, U.today(), ml); } catch (e) { errMsg(e); }
      });
    };
    draw();
  }

  async function cPrograms(main) {
    setTitle("Programlar", "Açık ve satın alınabilir programlar");
    const [programs, access] = await Promise.all([S.listPrograms(), S.listAccess(st.me.id)]);
    const open = (p) => access.some(a => a.program_id === p.id && (!a.expires_at || a.expires_at >= U.today()));
    const mine = programs.filter(open), locked = programs.filter(p => !open(p));
    main.innerHTML = `
      <div class="card"><h3>Açık programlarım</h3>${mine.length ? `<div class="grid">${mine.map(p => progRow(p)).join("")}</div>` : `<p class="small muted" style="margin:0">Henüz açık programın yok. Aşağıdan bir program seçip satın alabilirsin; ödeme sonrası ${esc(C.TRAINER_NAME)} programını açar.</p>`}</div>
      ${locked.length ? `<div class="card"><h3>Kilitli programlar ${icon("lock")}</h3><div class="grid">${locked.map(p => progRow(p, true)).join("")}</div></div>` : ""}`;
  }
  function buySheet(p) {
    const who = { name: st.me.full_name, contact: st.me.phone ? "+" + st.me.phone : st.me.email };
    modal(p.title, `
      <div class="pcard__img" style="border-radius:16px;margin-bottom:14px"><img src="${esc(p.image || "")}" alt=""><div class="pcard__lock"><div><span class="lk">${icon("lock")}</span><small>Satın alınca açılır</small></div></div></div>
      <p>${esc(p.description || p.short || "")}</p>
      <div class="chips">${p.duration ? `<span class="chip">${esc(p.duration)}</span>` : ""}${p.days ? `<span class="chip">${esc(p.days)}</span>` : ""}${p.level ? `<span class="chip chip--coral">${esc(p.level)}</span>` : ""}</div>
      <div class="grid ${p.price_monthly && p.price_once ? "grid-2" : ""}">
        ${p.price_monthly ? `<a class="card center" target="_blank" rel="noopener" href="${waLink(buyMessage(p, "monthly", who))}"><small class="muted">Aylık üyelik</small><div style="font-size:1.5rem;font-weight:800">${TL(p.price_monthly)}</div><span class="btn btn--wa btn--sm btn--block" style="margin-top:8px">${icon("wa")}Aylık al</span></a>` : ""}
        ${p.price_once ? `<a class="card center" target="_blank" rel="noopener" href="${waLink(buyMessage(p, "once", who))}"><small class="muted">Tek seferlik</small><div style="font-size:1.5rem;font-weight:800">${TL(p.price_once)}</div><span class="btn btn--wa btn--sm btn--block" style="margin-top:8px">${icon("wa")}Tek seferlik al</span></a>` : ""}
      </div>
      ${igLink() ? `<a class="btn btn--ig btn--block" style="margin-top:10px" target="_blank" rel="noopener" href="${igLink()}">${icon("ig")}Instagram'dan yaz</a>` : ""}
      <p class="small muted" style="margin-top:12px">WhatsApp'ta hazır mesajın açılır ya da Instagram'dan yazabilirsin. Ödeme ve program teslimi oradan yapılır.</p>`);
  }
  async function cProgram(main, id) {
    const programs = await S.listPrograms();
    const p = programs.find(x => String(x.id) === id);
    if (!p) { main.innerHTML = `<div class="card empty">Program bulunamadı.</div>`; return; }
    setTitle(p.title, [p.duration, p.days].filter(Boolean).join(" · "));
    const access = (await S.listAccess(st.me.id)).find(a => a.program_id === p.id);
    const open = access && (!access.expires_at || access.expires_at >= U.today());
    if (!open) {
      main.innerHTML = `<button class="back" data-back>${icon("back")}Geri</button><div class="card empty">${icon("lock")}<p><b>Bu program kilitli.</b><br>${access ? "Erişim süren doldu. Yenilemek için satın al." : "Satın aldıktan sonra " + esc(C.TRAINER_NAME) + " sana özel antrenman programını / diyetini hazırlar ve burada açılır."}</p><button class="btn" id="buy">${icon("wa")}Satın Al</button></div>`;
      $("#buy", main).onclick = () => buySheet(p); buySheet(p); return;
    }
    const items = await S.listClientItems(st.me.id, p.id);
    const tr = items.filter(i => i.kind === "antrenman"), dy = items.filter(i => i.kind === "diyet");
    const block = (list, ic, label) => list.length ? `<div class="card"><h3><span class="row" style="gap:8px">${icon(ic)}${label}</span></h3>${list.map(it => itemView(it, "client-programs")).join("")}</div>` : "";
    main.innerHTML = `<button class="back" data-back>${icon("back")}Geri</button>
      <div class="card"><div class="row between wrap"><p style="margin:0">${esc(p.description || "")}</p>
      <span class="chip chip--green">${access.plan === "monthly" ? "Aylık" : "Tek seferlik"}${access.expires_at ? " · " + fmtDY(access.expires_at) + "'e kadar" : ""}</span></div>
      <p class="small muted" style="margin:10px 0 0">${icon("star")} Bu içerik sadece sana özel hazırlandı, başka kimse göremez.</p></div>
      ${items.length ? block(tr, "dumbbell", "Antrenman programın") + block(dy, "food", "Diyetin / beslenme planın")
        : `<div class="card empty">${icon("edit")}<p><b>${esc(C.TRAINER_NAME)} sana özel programını hazırlıyor.</b><br>Hazır olunca burada görünecek. Sorun varsa Mesajlar'dan yazabilirsin.</p></div>`}`;
    hydrateImgs(main);
  }
  function itemView(it, bucket = "programs") {
    const isImg = it.file_name && /\.(jpe?g|png|webp|gif)$/i.test(it.file_name);
    return `<div class="item"><b>${esc(it.title)}</b>${it.body ? `<pre>${esc(it.body)}</pre>` : ""}
      ${isImg ? `<img data-bucket="${esc(bucket)}" data-path="${esc(it.file_path)}" style="border-radius:12px;margin-top:10px;max-height:340px" alt="">` : ""}
      <div class="row wrap" style="margin-top:10px">
        ${it.link_url ? `<a class="btn btn--soft btn--sm" target="_blank" rel="noopener" href="${esc(safeUrl(it.link_url))}">${icon("link")}Bağlantıyı aç</a>` : ""}
        ${it.file_path && !isImg ? `<a class="btn btn--soft btn--sm" target="_blank" rel="noopener" data-bucket="${esc(bucket)}" data-path="${esc(it.file_path)}" download="${esc(it.file_name || "dosya")}">${icon("file")}${esc(it.file_name || "Dosya")}</a>` : ""}
      </div></div>`;
  }
  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : "https://" + String(u).replace(/^[a-z][a-z0-9+.-]*:/i, "");

  /* ---------------- sohbet ---------------- */
  async function chatView(main, cid, title, opts = {}) {
    const msgs = await S.listMessages(cid);
    main.innerHTML = `
      <div class="chat">
        <div class="chat__head">${opts.back ? `<button class="ico-btn" data-back>${icon("back")}</button>` : ""}<span class="avatar avatar--sm ${isTrainer() ? "" : "avatar--g"}">${esc(initials(title.split("·")[0]))}</span><div class="li__main"><b>${esc(title)}</b><span>Sadece ikiniz görebilirsiniz 🔒</span></div></div>
        <div class="chat__body" id="cb"></div>
        <div class="composer" id="comp"></div>
      </div>`;
    const body = $("#cb", main);
    let lastDay = "";
    const seen = new Set();
    function add(m, scroll = true) {
      if (seen.has(m.id)) return; seen.add(m.id);
      const day = new Date(m.created_at).toDateString();
      if (day !== lastDay) { lastDay = day; const s = document.createElement("div"); s.className = "day-sep"; s.textContent = new Date(m.created_at).toDateString() === new Date().toDateString() ? "Bugün" : new Date(m.created_at).toLocaleDateString("tr-TR", { day: "numeric", month: "long" }); body.appendChild(s); }
      const d = document.createElement("div");
      d.className = "msg " + (m.sender_id === st.me.id ? "me" : "them");
      let inner = "";
      if (m.kind === "image") inner += `<img data-path="${esc(m.file_path)}" alt="Fotoğraf">`;
      if (m.kind === "audio") inner += `<audio controls preload="metadata" data-path="${esc(m.file_path)}"></audio>`;
      if (m.body) inner += `<div>${esc(m.body)}</div>`;
      d.innerHTML = inner + `<time>${fmtT(m.created_at)}${m.sender_id === st.me.id ? (m.read_at ? " ✓✓" : " ✓") : ""}</time>`;
      body.appendChild(d);
      hydrateImgs(d).then(() => { if (scroll) body.scrollTop = body.scrollHeight; });
      const img = $("img", d); if (img) img.onclick = () => lightbox(img.src);
      if (scroll) body.scrollTop = body.scrollHeight;
    }
    if (!msgs.length) body.innerHTML = `<div class="empty" id="noMsg">${icon("chat")}İlk mesajı sen gönder 👋</div>`;
    msgs.forEach(m => add(m, false));
    requestAnimationFrame(() => body.scrollTop = body.scrollHeight);
    S.markRead(cid).then(refreshUnread);
    st.chatHook = { cid, fn: (m) => { const e = $("#noMsg", body); if (e) e.remove(); add(m); if (m.sender_id !== st.me.id) S.markRead(cid).then(refreshUnread); } };

    const comp = $("#comp", main);
    let rec = null;
    function drawComposer() {
      comp.innerHTML = rec ? `
        <button class="cbtn" id="cancelRec" aria-label="İptal">${icon("x")}</button>
        <div class="rec-bar"><span class="rec-dot"></span><span id="recT">0:00</span><span class="small muted">kaydediliyor…</span></div>
        <button class="cbtn cbtn--send" id="stopRec" aria-label="Gönder">${icon("send")}</button>` : `
        <button class="cbtn" id="photoBtn" aria-label="Fotoğraf gönder">${icon("camera")}</button>
        <textarea id="txt" rows="1" maxlength="4000" placeholder="Mesaj yaz…"></textarea>
        <button class="cbtn cbtn--send" id="sendBtn" aria-label="Gönder" hidden>${icon("send")}</button>
        <button class="cbtn" id="micBtn" aria-label="Sesli mesaj">${icon("mic")}</button>`;
      if (rec) {
        const t0 = Date.now(); const iv = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); const el = $("#recT", comp); if (el) el.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (s >= 180) $("#stopRec", comp).click(); }, 300);
        rec.iv = iv;
        $("#cancelRec", comp).onclick = () => { rec.cancel = true; rec.mr.stop(); };
        $("#stopRec", comp).onclick = () => rec.mr.stop();
        return;
      }
      const txt = $("#txt", comp), sendBtn = $("#sendBtn", comp), mic = $("#micBtn", comp);
      const sync = () => { const has = txt.value.trim().length > 0; sendBtn.hidden = !has; mic.hidden = has; txt.style.height = "auto"; txt.style.height = Math.min(txt.scrollHeight, 120) + "px"; };
      txt.oninput = sync;
      txt.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 700) { e.preventDefault(); send(); } };
      async function send() {
        const v = txt.value.trim(); if (!v) return;
        txt.value = ""; sync();
        try { const m = await S.sendMessage(cid, { kind: "text", body: v }); st.chatHook && st.chatHook.fn(m); } catch (e) { errMsg(e); txt.value = v; sync(); }
      }
      sendBtn.onclick = send;
      $("#photoBtn", comp).onclick = async () => {
        const f = await pickFile("image/*"); if (!f) return;
        toast("Fotoğraf gönderiliyor…");
        try { const m = await S.sendMessage(cid, { kind: "image", file: f, body: txt.value.trim() || null }); txt.value = ""; sync(); st.chatHook && st.chatHook.fn(m); } catch (e) { errMsg(e); }
      };
      mic.onclick = async () => {
        if (!navigator.mediaDevices || !window.MediaRecorder) return toast("Bu tarayıcı sesli mesajı desteklemiyor.");
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/aac"].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
          const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
          const chunks = [];
          rec = { mr };
          mr.ondataavailable = e => e.data.size && chunks.push(e.data);
          mr.onstop = async () => {
            clearInterval(rec.iv); stream.getTracks().forEach(t => t.stop());
            const cancel = rec.cancel; rec = null; drawComposer();
            if (cancel || !chunks.length) return;
            const mt = (mr.mimeType || type || "audio/webm").split(";")[0];
            const file = new File(chunks, "ses." + (mt.includes("mp4") || mt.includes("aac") ? "m4a" : "webm"), { type: mt });
            try { const m = await S.sendMessage(cid, { kind: "audio", file }); st.chatHook && st.chatHook.fn(m); } catch (e) { errMsg(e); }
          };
          mr.start(); drawComposer();
        } catch (e) { toast("Mikrofon izni verilmedi."); }
      };
    }
    drawComposer();
    st.cleanup.push(() => { if (rec) { rec.cancel = true; try { rec.mr.stop(); } catch (e) {} } });
  }

  /* ---------------- gelişim ---------------- */
  async function progressView(main, cid) {
    const [meas, photos, prof] = await Promise.all([S.listMeasurements(cid), S.listPhotos(cid), cid === st.me.id ? st.me : S.getProfile(cid)]);
    const last = meas[meas.length - 1] || {}, first = meas[0] || {};
    const d = (k) => (last[k] != null && first[k] != null && meas.length > 1) ? last[k] - first[k] : null;
    const delta = (v, unit, goodDown = true) => v === null ? `<span class="delta muted">–</span>` : `<span class="delta ${(goodDown ? v <= 0 : v >= 0) ? "up" : "down"}">${v > 0 ? "+" : ""}${fmtN(v)} ${unit}</span>`;
    const gainGoal = prof && prof.target_weight && prof.start_weight && prof.target_weight > prof.start_weight;
    const metrics = [["weight", "Kilo", "kg", "#24315e"], ["waist", "Bel", "cm", "#3ba7f0"], ["hip", "Kalça", "cm", "#22b07d"], ["chest", "Göğüs", "cm", "#f5a524"], ["arm", "Kol", "cm", "#8b5cf6"], ["leg", "Bacak", "cm", "#ec4899"], ["body_fat", "Yağ oranı", "%", "#c7727f"]];
    let metric = "weight";
    let sel = [];
    main.innerHTML = `
      <div class="grid grid-4">
        <div class="kpi"><small>Kilo</small><b>${fmtN(last.weight)} kg</b>${delta(d("weight"), "kg", !gainGoal)}</div>
        <div class="kpi"><small>Bel</small><b>${fmtN(last.waist)} cm</b>${delta(d("waist"), "cm")}</div>
        <div class="kpi"><small>Kalça</small><b>${fmtN(last.hip)} cm</b>${delta(d("hip"), "cm", !gainGoal)}</div>
        <div class="kpi"><small>Yağ oranı</small><b>${last.body_fat != null ? "%" + fmtN(last.body_fat) : "–"}</b>${delta(d("body_fat"), "puan")}</div>
      </div>
      <div class="grid grid-main" style="margin-top:14px">
        <div>
          <div class="card"><h3>Grafik <button class="btn btn--sm" id="addM">${icon("plus")}Ölçüm ekle</button></h3>
            <div class="pills" id="mp">${metrics.map(m => `<button class="pill ${m[0] === metric ? "on" : ""}" data-k="${m[0]}">${m[1]}</button>`).join("")}</div>
            <div id="chartBox" style="margin-top:12px"></div></div>
          <div class="card"><h3>Ölçüm geçmişi</h3><div class="tbl-wrap"><table class="table"><thead><tr><th>Tarih</th><th>Kilo</th><th>Bel</th><th>Kalça</th><th>Göğüs</th><th>Kol</th><th>Bacak</th><th>Yağ %</th><th></th></tr></thead><tbody>
            ${meas.slice().reverse().map(m => `<tr><td>${fmtD(m.date)}</td><td><b>${fmtN(m.weight)}</b></td><td>${fmtN(m.waist)}</td><td>${fmtN(m.hip)}</td><td>${fmtN(m.chest)}</td><td>${fmtN(m.arm)}</td><td>${fmtN(m.leg)}</td><td>${fmtN(m.body_fat)}</td><td><button class="ico-btn" data-del="${esc(m.id)}" aria-label="Sil">${icon("trash")}</button></td></tr>${m.note ? `<tr><td></td><td colspan="8" class="small muted" style="border-top:0;padding-top:0">${esc(m.note)}</td></tr>` : ""}`).join("") || `<tr><td colspan="9" class="empty">Henüz ölçüm yok.</td></tr>`}
          </tbody></table></div></div>
        </div>
        <div>
          <div class="card"><h3>Gelişim fotoğrafları <button class="btn btn--sm btn--soft" id="addP">${icon("camera")}Ekle</button></h3>
            <p class="small muted">Karşılaştırmak için iki fotoğraf seç. Her hafta aynı ışıkta, aynı pozla çekmeni öneririz.</p>
            <div class="photos" id="ph">${photos.map(p => `<div class="ph" data-id="${esc(p.id)}"><img data-path="${esc(p.file_path)}" alt=""><span>${fmtD(p.date)} · ${({ front: "Ön", side: "Yan", back: "Arka" })[p.pose] || ""}</span></div>`).join("") || `<div class="empty" style="grid-column:1/-1">${icon("image")}Henüz fotoğraf yok.</div>`}</div>
            <div class="row wrap" style="margin-top:12px"><button class="btn btn--dark btn--sm" id="cmp" disabled>Önce / Sonra karşılaştır</button><button class="btn btn--ghost btn--sm" id="delP" disabled>${icon("trash")}Sil</button></div>
          </div>
        </div>
      </div>`;
    hydrateImgs(main);
    const drawChart = () => {
      const m = metrics.find(x => x[0] === metric);
      $("#chartBox", main).innerHTML = lineChart(meas.map(r => ({ d: r.date, v: r[metric] })), m[3], m[2]) + `<div class="legend" style="margin-top:6px"><span><i style="background:${m[3]}"></i>${m[1]} (${m[2]})</span>${metric === "weight" && prof && prof.target_weight ? `<span>Hedef: <b>${fmtN(prof.target_weight)} kg</b></span>` : ""}</div>`;
    };
    drawChart();
    $("#mp", main).onclick = (e) => { const b = e.target.closest(".pill"); if (!b) return; metric = b.dataset.k; $$(".pill", main).forEach(x => x.classList.toggle("on", x === b)); drawChart(); };
    $("#addM", main).onclick = () => modal("Yeni ölçüm", `
      <form id="mf"><div class="field"><label>Tarih</label><input class="input" type="date" name="date" value="${U.today()}" max="${U.today()}" required></div>
      <div class="grid grid-2"><div class="field"><label>Kilo (kg)</label><input class="input" name="weight" inputmode="decimal" placeholder="örn. 64,5"></div>
      <div class="field"><label>Bel (cm)</label><input class="input" name="waist" inputmode="decimal"></div>
      <div class="field"><label>Kalça (cm)</label><input class="input" name="hip" inputmode="decimal"></div>
      <div class="field"><label>Göğüs (cm)</label><input class="input" name="chest" inputmode="decimal"></div>
      <div class="field"><label>Kol (cm)</label><input class="input" name="arm" inputmode="decimal"></div>
      <div class="field"><label>Bacak (cm)</label><input class="input" name="leg" inputmode="decimal"></div>
      <div class="field"><label>Yağ oranı (%)</label><input class="input" name="body_fat" inputmode="decimal" placeholder="örn. 24,5"></div></div>
      <div class="field"><label>Not (isteğe bağlı)</label><input class="input" name="note" maxlength="500" placeholder="örn. sabah aç karnına"></div>
      <button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
      $("#mf", el).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        const r = { date: f.date.value, note: f.note.value.trim() || null };
        ["weight", "waist", "hip", "chest", "arm", "leg", "body_fat"].forEach(k => r[k] = num(f[k].value));
        if (["weight", "waist", "hip", "chest", "arm", "leg", "body_fat"].every(k => r[k] === null)) return toast("En az bir ölçü gir.");
        try { await S.addMeasurement(cid, r); close(); toast("Ölçüm kaydedildi ✅"); progressView(main, cid); } catch (ex) { errMsg(ex); }
      };
    });
    $$("[data-del]", main).forEach(b => b.onclick = async () => { if (await confirmBox("Bu ölçüm silinsin mi?")) { await S.deleteMeasurement(b.dataset.del); progressView(main, cid); } });
    $("#addP", main).onclick = () => modal("Gelişim fotoğrafı", `
      <form id="pf"><div class="grid grid-2"><div class="field"><label>Tarih</label><input class="input" type="date" name="date" value="${U.today()}" max="${U.today()}"></div>
      <div class="field"><label>Poz</label><select class="input" name="pose"><option value="front">Ön</option><option value="side">Yan</option><option value="back">Arka</option></select></div></div>
      <div class="field"><label>Fotoğraf</label><input class="input" type="file" name="file" accept="image/*" required></div>
      <p class="small muted">Fotoğrafların sadece sana ve ${esc(C.TRAINER_NAME)}'ya görünür.</p>
      <button class="btn btn--block">Yükle</button></form>`, (el, close) => {
      $("#pf", el).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target, btn = $("button", f); btn.disabled = true; btn.textContent = "Yükleniyor…";
        try { await S.addPhoto(cid, { date: f.date.value, pose: f.pose.value, file: f.file.files[0] }); close(); toast("Fotoğraf eklendi 📸"); progressView(main, cid); }
        catch (ex) { errMsg(ex); btn.disabled = false; btn.textContent = "Yükle"; }
      };
    });
    const cmp = $("#cmp", main), delP = $("#delP", main);
    $("#ph", main).onclick = (e) => {
      const ph = e.target.closest(".ph"); if (!ph) return;
      const id = ph.dataset.id;
      if (sel.includes(id)) sel = sel.filter(x => x !== id); else { sel.push(id); if (sel.length > 2) sel.shift(); }
      $$(".ph", main).forEach(x => { x.classList.toggle("sel", sel.includes(x.dataset.id)); const n = $(".n", x); if (n) n.remove(); const i = sel.indexOf(x.dataset.id); if (i > -1) x.insertAdjacentHTML("beforeend", `<span class="n">${i + 1}</span>`); });
      cmp.disabled = sel.length !== 2; delP.disabled = sel.length !== 1;
    };
    delP.onclick = async () => { if (await confirmBox("Seçili fotoğraf silinsin mi?")) { await S.deletePhoto(sel[0]); progressView(main, cid); } };
    cmp.onclick = async () => {
      const [a, b] = sel.map(id => photos.find(p => p.id === id)).sort((x, y) => x.date.localeCompare(y.date));
      const [ua, ub] = await Promise.all([S.fileUrl(a.file_path), S.fileUrl(b.file_path)]);
      const ma = meas.filter(m => m.date <= a.date).pop(), mb = meas.filter(m => m.date <= b.date).pop();
      modal("Önce / Sonra", `
        <div class="ba" data-ba><img src="${esc(ub)}" alt=""><div class="ba__top"><img src="${esc(ua)}" alt=""></div><div class="ba__handle"></div>
        <span class="ba__lbl ba__lbl--l">${fmtD(a.date)}</span><span class="ba__lbl ba__lbl--r">${fmtD(b.date)}</span><input type="range" min="0" max="100" value="50"></div>
        <div class="grid grid-2" style="margin-top:12px"><div class="kpi"><small>Aradaki süre</small><b>${Math.round((parseD(b.date) - parseD(a.date)) / 86400000)} gün</b></div>
        <div class="kpi"><small>Kilo farkı</small><b>${ma && mb && ma.weight && mb.weight ? (mb.weight - ma.weight > 0 ? "+" : "") + fmtN(mb.weight - ma.weight) + " kg" : "–"}</b></div></div>`, (el) => {
        const ba = $("[data-ba]", el), r = $("input", ba), top = $(".ba__top", ba), h = $(".ba__handle", ba);
        const set = v => { top.style.clipPath = "inset(0 " + (100 - v) + "% 0 0)"; h.style.left = v + "%"; };
        r.oninput = () => set(r.value); set(50);
      });
    };
  }

  /* ---------------- beslenme + su ---------------- */
  async function nutritionView(main, cid, asTrainer) {
    const prof = cid === st.me.id ? st.me : await S.getProfile(cid);
    const goal = (prof && prof.water_goal_ml) || C.DEFAULT_WATER_GOAL_ML;
    const [plan, water, meals] = await Promise.all([S.getPlan(cid), S.listWater(cid, 14), S.listMeals(cid, 7)]);
    const avg = water.length ? water.reduce((s, w) => s + w.ml, 0) / Math.max(1, 7) : 0;
    const last7 = water.filter(w => w.date >= U.daysAgo(6));
    const hit = last7.filter(w => w.ml >= goal).length;
    main.innerHTML = `
      <div class="grid grid-main">
        <div>
          ${asTrainer ? "" : `<div class="card" id="waterCard"></div>`}
          <div class="card"><h3><span class="row" style="gap:8px">${icon("drop")}Son 7 gün su</span> <span class="chip chip--water">${hit}/7 gün hedef</span></h3>${waterBars(last7, goal)}
            <p class="small muted" style="margin:6px 0 0">Haftalık ortalama: <b>${fmtN(last7.reduce((s, w) => s + w.ml, 0) / 7 / 1000, 2)} L/gün</b>${asTrainer ? ` · Hedef: <b>${fmtN(goal / 1000, 1)} L</b> <button class="ico-btn" id="wGoal">${icon("edit")}</button>` : ""}</p></div>
          <div class="card"><h3>Öğün günlüğü ${asTrainer ? "" : `<button class="btn btn--sm" id="addMeal">${icon("plus")}Öğün ekle</button>`}</h3>
            ${meals.length ? groupByDate(meals).map(([d, ms]) => `<div class="small" style="font-weight:800;color:var(--ink-3);margin:10px 0 6px">${d === U.today() ? "Bugün" : fmtD(d)}</div>` + ms.map(m => `
              <div class="meal"><div class="row between"><b>${esc(m.meal)}</b><span>${asTrainer ? `<button class="ico-btn" data-reply="${esc(m.id)}" title="Yorum yaz">${icon("chat")}</button>` : `<button class="ico-btn" data-dm="${esc(m.id)}" title="Sil">${icon("trash")}</button>`}</span></div>
              ${m.note ? `<pre>${esc(m.note)}</pre>` : ""}${m.file_path ? `<img data-path="${esc(m.file_path)}" style="max-height:160px;border-radius:12px;margin-top:6px;cursor:zoom-in" alt="">` : ""}
              ${m.trainer_reply ? `<div class="small" style="color:var(--coral-d);margin-top:4px">💬 ${esc(C.TRAINER_NAME)}: ${esc(m.trainer_reply)}</div>` : ""}</div>`).join("")).join("")
              : `<div class="empty">${icon("food")}Son 7 günde öğün kaydı yok.</div>`}
          </div>
        </div>
        <div>
          <div class="card" id="planCard"></div>
        </div>
      </div>`;
    if (!asTrainer) waterWidget($("#waterCard", main), cid, goal);
    hydrateImgs(main).then(() => $$(".meal img", main).forEach(i => i.onclick = () => lightbox(i.src)));
    drawPlan(plan);
    function drawPlan(plan) {
      const pc = $("#planCard", main);
      if (!pc) return;
      pc.innerHTML = `<h3><span class="row" style="gap:8px">${icon("food")}Beslenme planı</span> ${asTrainer ? `<button class="btn btn--sm" id="editPlan">${icon("edit")}${plan ? "Düzenle" : "Oluştur"}</button>` : ""}</h3>
        ${plan ? `${plan.title ? `<p style="font-weight:700;color:var(--ink)">${esc(plan.title)}</p>` : ""}
          ${plan.calories || plan.protein ? `<div class="macro"><div><b>${plan.calories || "–"}</b><small>kcal</small></div><div><b>${plan.protein || "–"}g</b><small>protein</small></div><div><b>${plan.carbs || "–"}g</b><small>karb.</small></div><div><b>${plan.fat || "–"}g</b><small>yağ</small></div></div>` : ""}
          ${(plan.meals || []).map(m => `<div class="meal"><b>${esc(m.name)}</b><pre>${esc(m.items)}</pre></div>`).join("")}
          ${plan.notes ? `<div class="alert alert--amber" style="cursor:default">${icon("star")}<span>${esc(plan.notes)}</span></div>` : ""}
          <p class="small muted" style="margin:10px 0 0">Son güncelleme: ${fmtDY(plan.updated_at)}</p>`
        : `<div class="empty">${icon("food")}${asTrainer ? "Bu danışan için henüz plan yok. Danışanla görüştükten sonra “Oluştur” ile yazabilirsin." : "" + esc(C.TRAINER_NAME) + " seninle özel olarak görüşüp sana uygun diyet listesini hazırlayacak. Hazır liste yok, tamamen sana özel."}</div>${asTrainer ? "" : `<a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="${waLink("Merhaba " + C.TRAINER_NAME + " Hocam, diyet listem için görüşmek istiyorum.")}">${icon("wa")}Diyet görüşmesi iste</a>`}`}`;
      const ed = $("#editPlan", pc); if (ed) ed.onclick = () => planEditor(cid, plan, (p) => drawPlan(p));
    }
    const am = $("#addMeal", main);
    if (am) am.onclick = () => modal("Öğün ekle", `
      <form id="mf"><div class="grid grid-2"><div class="field"><label>Tarih</label><input class="input" type="date" name="date" value="${U.today()}" max="${U.today()}"></div>
      <div class="field"><label>Öğün</label><select class="input" name="meal">${["Kahvaltı", "Ara öğün", "Öğle", "Antrenman öncesi", "Antrenman sonrası", "Akşam", "Gece"].map(x => `<option>${x}</option>`).join("")}</select></div></div>
      <div class="field"><label>Ne yedin?</label><textarea class="input" name="note" maxlength="2000" placeholder="örn. 2 yumurta, 1 dilim ekmek, peynir…"></textarea></div>
      <div class="field"><label>Fotoğraf (isteğe bağlı)</label><input class="input" type="file" name="file" accept="image/*"></div>
      <button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
      $("#mf", el).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        if (!f.note.value.trim() && !f.file.files[0]) return toast("Bir şey yaz ya da fotoğraf ekle.");
        const btn = $("button", f); btn.disabled = true;
        try { await S.addMeal(cid, { date: f.date.value, meal: f.meal.value, note: f.note.value.trim(), file: f.file.files[0] || null }); close(); toast("Öğün kaydedildi 🍽️"); nutritionView(main, cid); }
        catch (ex) { errMsg(ex); btn.disabled = false; }
      };
    });
    $$("[data-dm]", main).forEach(b => b.onclick = async () => { if (await confirmBox("Bu öğün kaydı silinsin mi?")) { await S.deleteMeal(b.dataset.dm); nutritionView(main, cid, asTrainer); } });
    $$("[data-reply]", main).forEach(b => b.onclick = () => {
      const m = meals.find(x => x.id === b.dataset.reply);
      modal("Öğüne yorum", `<form id="rf"><p class="small"><b>${esc(m.meal)}:</b> ${esc(m.note || "")}</p><div class="field"><textarea class="input" name="r" placeholder="örn. Harika, proteini biraz artır.">${esc(m.trainer_reply || "")}</textarea></div><button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
        $("#rf", el).onsubmit = async (e) => { e.preventDefault(); await S.updateMeal(m.id, { trainer_reply: e.target.r.value.trim() || null }); close(); nutritionView(main, cid, asTrainer); };
      });
    });
    const wg = $("#wGoal", main);
    if (wg) wg.onclick = () => modal("Günlük su hedefi", `<form id="wf"><div class="field"><label>Hedef (ml)</label><input class="input" name="g" type="number" step="250" min="500" value="${goal}"></div><button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
      $("#wf", el).onsubmit = async (e) => { e.preventDefault(); await S.updateProfile(cid, { water_goal_ml: parseInt(e.target.g.value, 10) || 3000 }); close(); nutritionView(main, cid, asTrainer); };
    });
  }
  function groupByDate(rows) { const m = new Map(); rows.forEach(r => { if (!m.has(r.date)) m.set(r.date, []); m.get(r.date).push(r); }); return Array.from(m.entries()); }
  function planEditor(cid, plan, done) {
    plan = plan || { title: "", calories: null, protein: null, carbs: null, fat: null, meals: [{ name: "Kahvaltı", items: "" }, { name: "Öğle", items: "" }, { name: "Akşam", items: "" }], notes: "" };
    const mealRow = (m) => `<div class="card" style="padding:12px;margin-top:8px" data-meal><div class="row"><input class="input" data-n value="${esc(m.name)}" placeholder="Öğün adı (örn. Kahvaltı 08:00)"><button type="button" class="ico-btn" data-rm>${icon("trash")}</button></div><textarea class="input" data-it style="margin-top:8px;min-height:70px" placeholder="Her satıra bir besin">${esc(m.items)}</textarea></div>`;
    modal("Beslenme planı", `<form id="pl">
      <div class="field"><label>Plan adı</label><input class="input" name="title" value="${esc(plan.title || "")}" placeholder="örn. Antrenman günleri"></div>
      <div class="grid grid-4"><div class="field"><label>Kalori</label><input class="input" name="calories" inputmode="numeric" value="${plan.calories ?? ""}"></div><div class="field"><label>Protein g</label><input class="input" name="protein" inputmode="numeric" value="${plan.protein ?? ""}"></div><div class="field"><label>Karb. g</label><input class="input" name="carbs" inputmode="numeric" value="${plan.carbs ?? ""}"></div><div class="field"><label>Yağ g</label><input class="input" name="fat" inputmode="numeric" value="${plan.fat ?? ""}"></div></div>
      <label class="small" style="font-weight:700">Öğünler</label><div id="meals">${(plan.meals || []).map(mealRow).join("")}</div>
      <button type="button" class="btn btn--ghost btn--sm" id="addRow" style="margin:10px 0">${icon("plus")}Öğün ekle</button>
      <div class="field"><label>Notlar</label><textarea class="input" name="notes" placeholder="örn. Haftada 1 serbest öğün…">${esc(plan.notes || "")}</textarea></div>
      <button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
      const box = $("#meals", el);
      box.onclick = (e) => { const b = e.target.closest("[data-rm]"); if (b) b.closest("[data-meal]").remove(); };
      $("#addRow", el).onclick = () => box.insertAdjacentHTML("beforeend", mealRow({ name: "", items: "" }));
      $("#pl", el).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        const p = { title: f.title.value.trim(), calories: num(f.calories.value), protein: num(f.protein.value), carbs: num(f.carbs.value), fat: num(f.fat.value), notes: f.notes.value.trim(),
          meals: $$("[data-meal]", el).map(r => ({ name: $("[data-n]", r).value.trim(), items: $("[data-it]", r).value.trim() })).filter(m => m.name || m.items) };
        try { await S.savePlan(cid, p); close(); toast("Plan kaydedildi ✅"); done({ ...p, updated_at: new Date().toISOString() }); } catch (ex) { errMsg(ex); }
      };
    });
  }

  /* ---------------- profil ---------------- */
  async function profile(main) {
    setTitle("Profil", st.me.role === "trainer" ? "Antrenör hesabı" : "Hesabım");
    const me = st.me;
    main.innerHTML = `
      ${installTip(true)}
      <div class="grid grid-main">
        <div class="card"><h3>Bilgilerim</h3>
          <form id="pf">
            <div class="field"><label>Ad Soyad</label><input class="input" name="full_name" maxlength="120" value="${esc(me.full_name)}"></div>
            <div class="field"><label>Giriş bilgisi</label><input class="input" value="${esc(me.phone ? "+" + me.phone : me.email)}" disabled></div>
            ${me.role === "client" ? `
            <div class="field"><label>Hedefim</label><input class="input" name="goal" maxlength="300" value="${esc(me.goal || "")}" placeholder="örn. Yağ yakımı, sıkılaşma"></div>
            <div class="grid grid-2"><div class="field"><label>Yaş</label><input class="input" name="age" type="number" min="12" max="90" value="${me.age ?? ""}"></div>
            <div class="field"><label>Spor geçmişi</label><input class="input" name="sport_history" maxlength="300" value="${esc(me.sport_history || "")}" placeholder="örn. Evet – 1 yıl salon / Hayır"></div></div>
            <div class="grid grid-3"><div class="field"><label>Boy (cm)</label><input class="input" name="height_cm" inputmode="decimal" value="${me.height_cm ?? ""}"></div>
            <div class="field"><label>Başlangıç kilo</label><input class="input" name="start_weight" inputmode="decimal" value="${me.start_weight ?? ""}"></div>
            <div class="field"><label>Hedef kilo</label><input class="input" name="target_weight" inputmode="decimal" value="${me.target_weight ?? ""}"></div></div>
            <div class="field"><label>Günlük su hedefi (ml)</label><input class="input" name="water_goal_ml" type="number" step="250" min="500" value="${me.water_goal_ml || C.DEFAULT_WATER_GOAL_ML}"></div>` : ""}
            <button class="btn">Kaydet</button>
          </form></div>
        <div>
          <div class="card"><h3>Şifre değiştir</h3><form id="pw"><div class="field"><input class="input" type="password" name="pw" minlength="8" placeholder="Yeni şifre (en az 8 karakter)" required autocomplete="new-password"></div><button class="btn btn--ghost">Şifreyi güncelle</button></form></div>
          <div class="card"><h3>Gizlilik</h3><p class="small" style="margin:0">Mesajların, ölçümlerin ve fotoğrafların ${me.role === "client" ? "sadece sana ve " + esc(C.TRAINER_NAME) + "'ya" : "sadece ilgili danışana ve sana"} görünür. Diğer danışanlar birbirinin bilgisini göremez.</p></div>
          ${!S.live ? `<div class="card"><h3>Demo</h3><p class="small">Demo verileri bu tarayıcıda saklanır.</p><button class="btn btn--ghost btn--sm" id="resetDemo">Demo verilerini sıfırla</button></div>` : ""}
          <button class="btn btn--dark btn--block" id="logout" style="margin-top:14px">${icon("logout")}Çıkış yap</button>
        </div>
      </div>`;
    bindInstall(main);
    $("#pf", main).onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; const patch = { full_name: f.full_name.value.trim() };
      if (me.role === "client") { patch.goal = f.goal.value.trim(); ["height_cm", "start_weight", "target_weight"].forEach(k => patch[k] = num(f[k].value)); patch.age = parseInt(f.age.value, 10) || null; patch.sport_history = f.sport_history.value.trim() || null; patch.water_goal_ml = parseInt(f.water_goal_ml.value, 10) || 3000; }
      try { await S.updateProfile(me.id, patch); Object.assign(st.me, patch); toast("Kaydedildi ✅"); } catch (ex) { errMsg(ex); }
    };
    $("#pw", main).onsubmit = async (e) => { e.preventDefault(); try { await S.updatePassword(e.target.pw.value); e.target.reset(); toast("Şifre güncellendi 🔒"); } catch (ex) { errMsg(ex); } };
    $("#logout", main).onclick = async () => { await S.signOut(); st.me = null; if (st.unsub) st.unsub(); location.hash = ""; renderAuth("in"); };
    const rd = $("#resetDemo", main); if (rd) rd.onclick = async () => { if (await confirmBox("Tüm demo verileri silinip baştan oluşturulsun mu?")) { S.resetDemo(); location.href = "app.html"; } };
  }
  function installTip(force) {
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    if (standalone) return "";
    if (!force && localStorage.getItem("bpt_install_hide")) return "";
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return `<div class="install-tip" id="instTip" style="margin-bottom:14px"><span class="logo__mark">İ</span><div style="flex:1"><b>Uygulamayı telefonuna yükle</b><p>${ios ? "Safari'de Paylaş ⬆️ → “Ana Ekrana Ekle”ye dokun." : "Tek dokunuşla ana ekranına ekle, uygulama gibi kullan."}</p></div>
      ${!ios ? `<button class="btn btn--sm" id="instBtn">Yükle</button>` : ""}${!force ? `<button class="ico-btn" id="instX" style="color:#fff">${icon("x")}</button>` : ""}</div>`;
  }
  function bindInstall(el) {
    const b = $("#instBtn", el), x = $("#instX", el);
    if (b) b.onclick = async () => {
      if (st.installEvt) { st.installEvt.prompt(); const r = await st.installEvt.userChoice; if (r.outcome === "accepted") { const t = $("#instTip", el); if (t) t.remove(); } st.installEvt = null; }
      else toast("Tarayıcı menüsünden (⋮) “Ana ekrana ekle” / “Uygulamayı yükle”yi seç.", 4500);
    };
    if (x) x.onclick = () => { localStorage.setItem("bpt_install_hide", "1"); $("#instTip", el).remove(); };
  }

  /* ================= ANTRENÖR ================= */
  async function trainerData() {
    const [clients, msgs, lastM, water, access] = await Promise.all([S.listClients(), S.allMessagesMeta(), S.lastMeasurementDates(), S.todayWaterAll(), S.listAccess()]);
    const by = {};
    clients.forEach(c => by[c.id] = { c, unread: 0, lastMsg: null, lastMeas: lastM[c.id] || null, water: 0, progs: 0 });
    msgs.forEach(m => { const x = by[m.client_id]; if (!x) return; if (!x.lastMsg) x.lastMsg = m; if (!m.read_at && m.sender_id !== st.me.id) x.unread++; });
    water.forEach(w => { if (by[w.client_id]) by[w.client_id].water = w.ml; });
    access.forEach(a => { if (by[a.client_id] && (!a.expires_at || a.expires_at >= U.today())) by[a.client_id].progs++; });
    const list = Object.values(by);
    const alerts = [];
    list.forEach(x => {
      if (x.unread) alerts.push({ t: "coral", id: x.c.id, tab: "mesajlar", txt: `${x.c.full_name}: ${x.unread} okunmamış mesaj`, i: "chat" });
      const ds = daysSince(x.c.last_seen_at && x.c.last_seen_at.slice(0, 10));
      if (ds >= C.ALERT_NO_LOGIN_DAYS) alerts.push({ t: "amber", id: x.c.id, tab: "ozet", txt: `${x.c.full_name}: ${ds} gündür giriş yapmadı`, i: "clock" });
      const dm = daysSince(x.lastMeas);
      if (dm >= C.ALERT_NO_MEASURE_DAYS) alerts.push({ t: "amber", id: x.c.id, tab: "gelisim", txt: `${x.c.full_name}: ${x.lastMeas ? dm + " gündür ölçüm girmedi" : "hiç ölçüm girmedi"}`, i: "scale" });
    });
    access.forEach(a => {
      if (a.expires_at && a.expires_at >= U.today() && daysSince(a.expires_at) > -4) { const c = by[a.client_id]; if (c) alerts.push({ t: "water", id: c.c.id, tab: "programlar", txt: `${c.c.full_name}: üyelik ${fmtD(a.expires_at)} tarihinde bitiyor`, i: "bell" }); }
    });
    return { list, alerts, msgs };
  }
  function clientRow(x) {
    const goal = x.c.water_goal_ml || C.DEFAULT_WATER_GOAL_ML;
    return `<a class="li" href="#/danisan/${esc(x.c.id)}"><span class="avatar avatar--sm">${esc(initials(x.c.full_name))}</span>
      <div class="li__main"><b>${esc(x.c.full_name || "(isimsiz)")}</b><span>${esc(x.c.goal || "Hedef girilmedi")} · son giriş ${rel(x.c.last_seen_at)}</span></div>
      <div class="li__end">${x.unread ? `<span class="badge">${x.unread}</span>` : ""}<span>💧 %${Math.round(x.water / goal * 100)}</span></div></a>`;
  }
  async function tDashboard(main) {
    setTitle("Merhaba " + (st.me.full_name || "").split(" ")[0] + " 👋", "Antrenör paneli");
    const { list, alerts } = await trainerData();
    const unread = list.reduce((s, x) => s + x.unread, 0);
    const active = list.filter(x => daysSince(x.c.last_seen_at && x.c.last_seen_at.slice(0, 10)) < 3).length;
    main.innerHTML = `
      <div class="grid grid-4">
        <div class="kpi"><small>Danışan</small><b>${list.length}</b><span class="delta muted">${active} aktif (3 gün)</span></div>
        <div class="kpi"><small>Okunmamış mesaj</small><b>${unread}</b><a class="delta hl" href="#/mesajlar">Gelen kutusu →</a></div>
        <div class="kpi"><small>Açık program</small><b>${list.reduce((s, x) => s + x.progs, 0)}</b><span class="delta muted">aktif erişim</span></div>
        <div class="kpi"><small>Bugün su hedefi</small><b>${list.filter(x => x.water >= (x.c.water_goal_ml || 3000)).length}/${list.length}</b><span class="delta muted">tamamlayan</span></div>
      </div>
      <div class="grid grid-main" style="margin-top:14px">
        <div class="card"><h3><span class="row" style="gap:8px">${icon("bell")}Uyarılar</span> <span class="chip">${alerts.length}</span></h3>
          <div class="grid" style="gap:8px">${alerts.length ? alerts.map(a => `<a class="alert alert--${a.t}" href="#/danisan/${esc(a.id)}/${a.tab}">${icon(a.i)}<span style="flex:1">${esc(a.txt)}</span>${icon("right")}</a>`).join("") : `<div class="empty">${icon("check")}Her şey yolunda!</div>`}</div></div>
        <div class="card"><h3>Danışanlar <a class="small hl" href="#/danisanlar">Tümü</a></h3><div class="list">${list.sort((a, b) => b.unread - a.unread).slice(0, 8).map(clientRow).join("") || `<div class="empty">Henüz danışan yok. Danışanların siteden kayıt olunca burada görünür.</div>`}</div></div>
      </div>
      <div class="card" id="testiCard" style="margin-top:14px"></div>
      <div class="card" id="siteCard" style="margin-top:14px"></div>`;
    testimonialsCard($("#testiCard", main), true);
    siteImagesCard($("#siteCard", main));
  }

  /* ---------------- site görselleri (kapak + Hakkımda fotoğrafları) ---------------- */
  async function siteImagesCard(el) {
    if (!el) return;
    let raw = {}, loadErr = null;
    try { raw = await S.getSiteImages(); } catch (e) { loadErr = e; console.warn(e); }
    const R = resolveSiteImages(raw);
    const img = (p, cls) => `<img class="${cls}" src="${esc(siteImgUrl(p))}" alt="" loading="lazy">`;
    el.innerHTML = `<h3><span class="row" style="gap:8px">${icon("image")}Site görselleri</span><a class="small hl" href="index.html" target="_blank" rel="noopener">Siteyi aç →</a></h3>
      <p class="small muted">Buradan değiştirdiğin fotoğraflar tanıtım sayfasında hemen görünür. Fotoğraflar yüklenirken otomatik küçültülür.</p>
      ${loadErr ? `<div class="alert alert--amber">${icon("bell")}<span>Site görselleri ayarı okunamadı. Supabase'de “ek-site-gorselleri.sql” dosyasının çalıştırıldığından emin olun.</span></div>` : ""}
      <div class="siteimg">
        <div class="siteimg__hero">
          <b>Kapak fotoğrafı</b><span class="small muted">Ana sayfanın en üstü. Dik (portre) fotoğraf en iyi sonucu verir.</span>
          ${img(R.hero, "siteimg__cover")}
          <div class="row wrap"><button class="btn btn--sm" id="siHero">${icon("camera")}Fotoğrafı değiştir</button>${R.heroCustom ? `<button class="btn btn--ghost btn--sm" id="siHeroReset">Varsayılana dön</button>` : ""}</div>
        </div>
        <div class="siteimg__about">
          <b>Hakkımda fotoğrafları <span class="chip">${R.about.length}/${SITE_IMAGES_MAX_ABOUT}</span></b><span class="small muted">“Hakkımda” bölümünün altında yan yana durur; 2'den fazla olunca sitede yana kaydırılır.</span>
          <div class="siteimg__strip">${R.about.map((p, i) => `<div class="siteimg__th">${img(p, "")}<button class="ico-btn" data-del="${i}" title="Sil" aria-label="Sil">${icon("trash")}</button></div>`).join("") || `<div class="empty small">Fotoğraf yok. Bu bölüm sitede gizlenir.</div>`}</div>
          <div class="row wrap"><button class="btn btn--sm" id="siAdd" ${R.about.length >= SITE_IMAGES_MAX_ABOUT ? "disabled" : ""}>${icon("plus")}Fotoğraf ekle</button>${R.aboutCustom ? `<button class="btn btn--ghost btn--sm" id="siAboutReset">Varsayılanlara dön</button>` : ""}</div>
        </div>
      </div>`;
    $$(".siteimg img", el).forEach(i => i.onclick = () => lightbox(i.src));
    const busy = (on) => $$("button", el).forEach(b => b.disabled = on);
    const value = () => ({ hero: R.heroCustom ? R.hero : null, about: R.aboutCustom ? R.about.slice() : null });
    async function commit(next, oldFiles, msg) {
      await S.saveSiteImages(next);
      for (const f of oldFiles || []) await S.removeSiteFile(f);
      toast(msg || "Kaydedildi. Sitede hemen görünür ✨");
      siteImagesCard(el);
    }
    async function run(fn) { busy(true); try { await fn(); } catch (e) { errMsg(e); busy(false); } }
    const isImg = (f) => f && /^image\//.test(f.type || "");
    $("#siHero", el).onclick = async () => {
      const f = await pickFile("image/*"); if (!f) return;
      if (!isImg(f)) return toast("Lütfen bir fotoğraf seçin.");
      run(async () => {
        toast("Yükleniyor…", 1500);
        const path = await S.uploadSiteImage(f, "hero");
        const next = value(); next.hero = path;
        try { await commit(next, R.heroCustom ? [R.hero] : [], "Kapak fotoğrafı güncellendi ✨"); }
        catch (e) { await S.removeSiteFile(path); throw e; }
      });
    };
    const hr = $("#siHeroReset", el);
    if (hr) hr.onclick = async () => { if (!(await confirmBox("Kapak fotoğrafı varsayılana dönsün mü?"))) return; run(() => { const n = value(); n.hero = null; return commit(n, [R.hero]); }); };
    $("#siAdd", el).onclick = async () => {
      const f = await pickFile("image/*"); if (!f) return;
      if (!isImg(f)) return toast("Lütfen bir fotoğraf seçin.");
      run(async () => {
        toast("Yükleniyor…", 1500);
        const path = await S.uploadSiteImage(f, "about");
        const next = value(); next.about = R.about.concat(path);
        try { await commit(next, [], "Fotoğraf eklendi ✨"); }
        catch (e) { await S.removeSiteFile(path); throw e; }
      });
    };
    $$("[data-del]", el).forEach(b => b.onclick = async () => {
      if (!(await confirmBox("Bu fotoğraf siteden kaldırılsın mı?"))) return;
      const i = +b.dataset.del, gone = R.about[i];
      run(() => { const n = value(); n.about = R.about.filter((_, k) => k !== i); return commit(n, [gone], "Fotoğraf kaldırıldı"); });
    });
    const ar = $("#siAboutReset", el);
    if (ar) ar.onclick = async () => { if (!(await confirmBox("Hakkımda fotoğrafları varsayılan 2 fotoğrafa dönsün mü? Yüklediğin fotoğraflar silinir."))) return; run(() => { const n = value(); n.about = null; return commit(n, R.about); }); };
  }
  async function tClients(main) {
    setTitle("Danışanlar", "Tüm danışanlar");
    const { list } = await trainerData();
    main.innerHTML = `<div class="card"><input class="input" id="q" placeholder="İsim ile ara…" style="margin-bottom:10px"><div class="list" id="cl"></div>
      <p class="small muted" style="margin:10px 0 0">Yeni danışan eklemek için siteden “Kayıt Ol” ile hesap açmasını isteyin: <b>${esc(location.origin + location.pathname)}#kayit</b></p></div>`;
    const draw = (q) => { const r = list.filter(x => (x.c.full_name || "").toLocaleLowerCase("tr").includes(q.toLocaleLowerCase("tr"))); $("#cl", main).innerHTML = r.map(clientRow).join("") || `<div class="empty">Sonuç yok.</div>`; };
    $("#q", main).oninput = (e) => draw(e.target.value); draw("");
  }
  async function tInbox(main) {
    setTitle("Mesajlar", "Gelen kutusu");
    const { list } = await trainerData();
    const rows = list.slice().sort((a, b) => ((b.lastMsg && b.lastMsg.created_at) || "").localeCompare((a.lastMsg && a.lastMsg.created_at) || ""));
    main.innerHTML = `<div class="card"><div class="list">${rows.map(x => `<a class="li" href="#/danisan/${esc(x.c.id)}/mesajlar"><span class="avatar avatar--sm">${esc(initials(x.c.full_name))}</span>
      <div class="li__main"><b>${esc(x.c.full_name)}</b><span>${x.lastMsg ? (x.lastMsg.sender_id === st.me.id ? "Sen: " : "") + esc(x.lastMsg.kind === "image" ? "📷 Fotoğraf" : x.lastMsg.kind === "audio" ? "🎤 Sesli mesaj" : x.lastMsg.body || "") : "Henüz mesaj yok"}</span></div>
      <div class="li__end">${x.lastMsg ? `<span>${rel(x.lastMsg.created_at)}</span>` : ""}${x.unread ? `<span class="badge">${x.unread}</span>` : ""}</div></a>`).join("") || `<div class="empty">Henüz danışan yok.</div>`}</div></div>`;
    st.inboxHook = () => { if (location.hash === "#/mesajlar") route(); };
  }
  async function tClient(main, id, tab, pid) {
    const c = await S.getProfile(id);
    if (!c) { main.innerHTML = `<div class="card empty">Danışan bulunamadı.</div>`; return; }
    setTitle(c.full_name || "Danışan", c.goal || "Danışan detayı");
    const tabs = [["ozet", "Özet"], ["mesajlar", "Mesajlar"], ["gelisim", "Gelişim"], ["beslenme", "Beslenme & Su"], ["programlar", "Programlar"]];
    main.innerHTML = `<button class="back" data-go="#/danisanlar">${icon("back")}Danışanlar</button>
      <div class="subtabs">${tabs.map(t => `<button data-t="${t[0]}" class="${t[0] === tab ? "on" : ""}">${t[1]}</button>`).join("")}</div><div id="sub"></div>`;
    $$(".subtabs button", main).forEach(b => b.onclick = () => { history.replaceState(null, "", "#/danisan/" + id + "/" + b.dataset.t); route(); });
    const sub = $("#sub", main);
    if (tab === "mesajlar") return chatView(sub, id, c.full_name);
    if (tab === "gelisim") return progressView(sub, id);
    if (tab === "beslenme") return nutritionView(sub, id, true);
    if (tab === "programlar") return pid ? tClientProgram(sub, c, pid) : tAccess(sub, c);
    // özet
    const [meas, water] = await Promise.all([S.listMeasurements(id), S.listWater(id, 7)]);
    const last = meas[meas.length - 1];
    sub.innerHTML = `<div class="grid grid-main"><div class="card"><h3>Profil</h3>
      <div class="row" style="margin-bottom:14px"><span class="avatar">${esc(initials(c.full_name))}</span><div class="li__main"><b>${esc(c.full_name)}</b><span>${esc(c.phone ? "+" + c.phone : c.email || "")}</span></div>
      ${c.phone ? `<a class="btn btn--wa btn--sm" target="_blank" rel="noopener" href="https://wa.me/${esc(c.phone)}">${icon("wa")}</a>` : ""}</div>
      <table class="table"><tr><td class="muted">Hedef</td><td>${esc(c.goal || "–")}</td></tr><tr><td class="muted">Yaş</td><td>${c.age ?? "–"}</td></tr><tr><td class="muted">Spor geçmişi</td><td>${esc(c.sport_history || "–")}</td></tr><tr><td class="muted">Boy</td><td>${fmtN(c.height_cm)} cm</td></tr>
      <tr><td class="muted">Başlangıç / Güncel / Hedef</td><td><b>${fmtN(c.start_weight)} / ${last ? fmtN(last.weight) : "–"} / ${fmtN(c.target_weight)} kg</b></td></tr>
      <tr><td class="muted">Son giriş</td><td>${rel(c.last_seen_at)}</td></tr><tr><td class="muted">Son ölçüm</td><td>${last ? fmtDY(last.date) : "–"}</td></tr>
      <tr><td class="muted">Üyelik tarihi</td><td>${fmtDY(c.created_at)}</td></tr></table></div>
      <div><div class="card"><h3>Kilo</h3>${lineChart(meas.map(r => ({ d: r.date, v: r.weight })), "#24315e", "kg")}</div>
      <div class="card"><h3>Su (7 gün)</h3>${waterBars(water, c.water_goal_ml || C.DEFAULT_WATER_GOAL_ML)}</div>
      <div class="card"><h3>Özel not <span class="small muted">sadece sen görürsün</span></h3><textarea class="input" id="tn" maxlength="5000" placeholder="örn. Sol dizinde hassasiyet var."></textarea><button class="btn btn--sm" id="saveTn" style="margin-top:8px">Kaydet</button></div></div></div>`;
    S.getNote(id).then(n => { const t = $("#tn", sub); if (t) t.value = n || ""; }).catch(() => {});
    $("#saveTn", sub).onclick = async () => { try { await S.saveNote(id, $("#tn", sub).value.trim()); toast("Not kaydedildi"); } catch (ex) { errMsg(ex); } };
  }
  function accessStatus(a) {
    if (!a) return { open: false, txt: "🔒 Kilitli" };
    const exp = a.expires_at && a.expires_at < U.today();
    return { open: !exp, exp, txt: (exp ? "⚠️ Süresi doldu" : "✅ Açık") + " · " + (a.plan === "monthly" ? "Aylık" : "Tek seferlik") + (a.expires_at ? " · bitiş " + fmtDY(a.expires_at) : "") };
  }
  function grantModal(c, p, a, itemCount, after) {
    const in30 = U.daysAgo(-30);
    modal(p.title + " · " + (c.full_name || "danışan"), `<form id="gf">
      ${itemCount ? "" : `<div class="alert alert--amber" style="cursor:default;margin-bottom:12px">${icon("bell")}<span>Bu danışan için bu kategoride henüz içerik yazmadın. Kilidi açarsan danışan “programın hazırlanıyor” mesajını görür.</span></div>`}
      <div class="field"><label>Plan</label><select class="input" name="plan"><option value="monthly" ${a && a.plan === "monthly" ? "selected" : ""}>Aylık üyelik${p.price_monthly ? " (" + TL(p.price_monthly) + ")" : ""}</option><option value="once" ${a && a.plan === "once" ? "selected" : ""}>Tek seferlik${p.price_once ? " (" + TL(p.price_once) + ")" : ""}</option></select></div>
      <div class="field"><label>Bitiş tarihi (boş = süresiz)</label><input class="input" type="date" name="exp" value="${a ? (a.expires_at || "") : in30}"></div>
      <div class="row wrap" style="margin-bottom:12px"><button type="button" class="pill" data-add="30">+30 gün</button><button type="button" class="pill" data-add="60">+60 gün</button><button type="button" class="pill" data-add="90">+90 gün</button><button type="button" class="pill" data-add="0">Süresiz</button></div>
      <button class="btn btn--block">${icon("unlock")}Kaydet ve kilidi aç</button></form>`, (el, close) => {
      const f = $("#gf", el);
      $$("[data-add]", el).forEach(x => x.onclick = () => { f.exp.value = x.dataset.add === "0" ? "" : U.daysAgo(-Number(x.dataset.add)); });
      f.plan.onchange = () => { if (f.plan.value === "once" && !a) f.exp.value = ""; };
      f.onsubmit = async (e) => {
        e.preventDefault(); const btn = $("button:not([type=button])", f); btn.disabled = true;
        try { await S.grantAccess(c.id, p.id, f.plan.value, f.exp.value || null); close(); toast("Kilit açıldı 🔓"); after(); } catch (ex) { errMsg(ex); btn.disabled = false; }
      };
    });
  }
  async function revokeFlow(c, p, after) {
    if (await confirmBox("“" + p.title + "” kilitlensin mi? Yazdığın içerik silinmez, danışan sadece göremez.")) {
      try { await S.revokeAccess(c.id, p.id); toast("Kilitlendi 🔒"); after(); } catch (ex) { errMsg(ex); }
    }
  }
  async function tAccess(sub, c) {
    const [programs, access, counts] = await Promise.all([S.listPrograms(true), S.listAccess(c.id), S.clientItemCounts({ clientId: c.id })]);
    const cnt = (pid, k) => counts.filter(x => x.program_id === pid && (!k || x.kind === k)).length;
    sub.innerHTML = `<div class="card"><h3>Programlar · kişiye özel</h3>
      <p class="small muted">Her kategori <b>${esc(c.full_name || "bu danışan")}</b> için ayrı hazırlanır, herkese ortak program yoktur. Önce <b>İçerik</b> ile antrenman programını ve/veya diyetini yaz, ödeme gelince <b>Aç</b> ile kilidi aç. Danışan sadece kilidi açık kategoride kendisine yazılanı görür. Aylık üyeliklerde bitiş tarihi geçince kategori otomatik kilitlenir.</p>
      <div class="grid">${programs.map(p => {
        const a = access.find(x => x.program_id === p.id), stt = accessStatus(a), n = cnt(p.id);
        return `<div class="prog-row prog-row--acts" style="cursor:default"><div class="prog-row__img ${stt.open ? "" : "locked"}"><img src="${esc(p.image || "")}" alt="">${stt.open ? "" : `<span class="lk">${icon("lock")}</span>`}</div>
        <div class="li__main"><b>${esc(p.title)}</b><span>${stt.txt}</span><span>${n ? `📝 ${cnt(p.id, "antrenman")} antrenman · ${cnt(p.id, "diyet")} diyet bölümü` : "📝 Henüz içerik yazılmadı"}</span></div>
        <div class="prog-row__acts"><a class="btn btn--soft btn--sm" href="#/danisan/${esc(c.id)}/programlar/${esc(p.id)}">${icon("edit")}İçerik</a>
        ${a ? `<button class="btn btn--ghost btn--sm" data-grant="${esc(p.id)}">${stt.exp ? "Yenile" : "Süre"}</button><button class="ico-btn" data-revoke="${esc(p.id)}" title="Kilitle" aria-label="Kilitle">${icon("lock")}</button>` : `<button class="btn btn--sm" data-grant="${esc(p.id)}">${icon("unlock")}Aç</button>`}</div></div>`; }).join("")}</div></div>`;
    $$("[data-grant]", sub).forEach(b => b.onclick = () => {
      const p = programs.find(x => String(x.id) === b.dataset.grant);
      grantModal(c, p, access.find(x => x.program_id === p.id), cnt(p.id), () => tAccess(sub, c));
    });
    $$("[data-revoke]", sub).forEach(b => b.onclick = () => revokeFlow(c, programs.find(x => String(x.id) === b.dataset.revoke), () => tAccess(sub, c)));
  }
  function adminItemView(it, bucket) {
    return `<div class="item"><div class="row between"><b>${esc(it.title)}</b><span class="row" style="gap:2px"><button class="ico-btn" data-ei="${esc(it.id)}" title="Düzenle" aria-label="Düzenle">${icon("edit")}</button><button class="ico-btn" data-di="${esc(it.id)}" title="Sil" aria-label="Sil">${icon("trash")}</button></span></div>${it.body ? `<pre>${esc(it.body)}</pre>` : ""}
      <div class="row wrap small" style="margin-top:6px">${it.link_url ? `<span class="chip">${icon("link")}${esc(it.link_url.slice(0, 40))}</span>` : ""}${it.file_name ? `<a class="chip" target="_blank" rel="noopener" data-bucket="${esc(bucket)}" data-path="${esc(it.file_path)}">${icon("file")}${esc(it.file_name)}</a>` : ""}</div></div>`;
  }
  const normLink = (v) => { v = String(v || "").trim(); if (!v) return null; return /^https?:\/\//i.test(v) ? v : "https://" + v.replace(/^[a-z][a-z0-9+.-]*:\/*/i, ""); };
  function sectionEditor(it, opts, onSave) {
    modal((it.id ? "Bölümü düzenle" : "Yeni bölüm") + (opts.sub ? " · " + opts.sub : ""), `<form id="ie">
      <div class="field"><label>Başlık</label><input class="input" name="title" required maxlength="200" value="${esc(it.title || "")}" placeholder="${esc(opts.ph || "örn. 1. Hafta – Gün 1 · Alt vücut")}"></div>
      <div class="field"><label>İçerik</label><textarea class="input" name="body" maxlength="20000" style="min-height:160px" placeholder="${esc(opts.bodyPh || "Her satıra bir hareket: Squat — 4×10")}">${esc(it.body || "")}</textarea></div>
      <div class="field"><label>Bağlantı (isteğe bağlı)</label><input class="input" name="link_url" maxlength="1000" value="${esc(it.link_url || "")}" placeholder="YouTube, Google Drive…"></div>
      <div class="field"><label>Dosya (PDF, görsel – isteğe bağlı)</label><input class="input" type="file" name="file" accept=".pdf,application/pdf,image/*">${it.file_name ? `<span class="small muted">Mevcut: ${esc(it.file_name)} (yeni dosya seçersen değişir)</span>` : ""}</div>
      <div class="field"><label>Sıra</label><input class="input" type="number" name="sort" value="${it.sort ?? 0}"></div>
      ${opts.note ? `<p class="small muted">${opts.note}</p>` : ""}
      <button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
      $("#ie", el).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target, btn = $("button", f);
        const file = f.file.files[0] || null;
        if (file && file.size > 25 * 1024 * 1024) return toast("Dosya en fazla 25 MB olabilir.");
        if (file && !/^image\//.test(file.type) && file.type !== "application/pdf") return toast("Sadece PDF ya da fotoğraf yükleyebilirsin.");
        btn.disabled = true;
        const row = { ...it, title: f.title.value.trim(), body: f.body.value, link_url: normLink(f.link_url.value), sort: parseInt(f.sort.value, 10) || 0 };
        try { await onSave(row, file); close(); toast("Kaydedildi ✅"); } catch (ex) { errMsg(ex); btn.disabled = false; }
      };
    });
  }
  async function tClientProgram(sub, c, pid) {
    const p = (await S.listPrograms(true)).find(x => String(x.id) === pid);
    if (!p) { sub.innerHTML = `<div class="card empty">Program bulunamadı.</div>`; return; }
    const [access, items] = await Promise.all([S.listAccess(c.id), S.listClientItems(c.id, p.id)]);
    const a = access.find(x => x.program_id === p.id), stt = accessStatus(a);
    const again = () => tClientProgram(sub, c, pid);
    setTitle(c.full_name || "Danışan", p.title + " · kişiye özel");
    const KINDS = [
      { k: "antrenman", label: "Antrenman programı", ic: "dumbbell", empty: "Henüz antrenman yazılmadı. Gün gün ya da hafta hafta bölüm ekleyebilirsin.", ph: "örn. 1. Hafta – Gün 1 · Alt vücut", bodyPh: "Her satıra bir hareket: Squat — 4×10" },
      { k: "diyet", label: "Diyet / beslenme", ic: "food", empty: "Henüz diyet yazılmadı. Bu kategoride diyet gerekmiyorsa boş bırakabilirsin.", ph: "örn. Kahvaltı · 08:00", bodyPh: "Her satıra bir besin: 2 yumurta, 1 dilim tam buğday ekmek…" }
    ];
    sub.innerHTML = `<button class="back" data-go="#/danisan/${esc(c.id)}/programlar">${icon("back")}Programlar</button>
      <div class="card"><div class="row between wrap"><div class="li__main"><b>${esc(p.title)}</b><span>${stt.txt}</span></div>
        <div class="row">${a ? `<button class="btn btn--ghost btn--sm" id="grantB">${stt.exp ? "Yenile" : "Süre"}</button><button class="btn btn--dark btn--sm" id="revokeB">${icon("lock")}Kilitle</button>` : `<button class="btn btn--sm" id="grantB">${icon("unlock")}Kilidi aç</button>`}</div></div>
        <p class="small muted" style="margin:10px 0 0">Buraya yazdıkların sadece <b>${esc(c.full_name || "bu danışan")}</b> içindir, diğer danışanlar göremez. ${stt.open ? "Kilit açık: danışan şu an görüyor." : "Kilit kapalı: danışan henüz göremez. İçerik hazır olunca kilidi aç."}</p></div>
      <div class="grid grid-2 stack">${KINDS.map(K => { const list = items.filter(i => i.kind === K.k);
        return `<div class="card"><h3><span class="row" style="gap:8px">${icon(K.ic)}${K.label}</span><button class="btn btn--sm" data-add="${K.k}">${icon("plus")}Bölüm ekle</button></h3>${list.map(it => adminItemView(it, "client-programs")).join("") || `<div class="empty small">${K.empty}</div>`}</div>`; }).join("")}</div>`;
    hydrateImgs(sub);
    $("#grantB", sub).onclick = () => grantModal(c, p, a, items.length, again);
    const rb = $("#revokeB", sub); if (rb) rb.onclick = () => revokeFlow(c, p, again);
    const edit = (it) => { const K = KINDS.find(x => x.k === it.kind) || KINDS[0];
      sectionEditor(it, { sub: K.label, ph: K.ph, bodyPh: K.bodyPh, note: "Sadece " + esc(c.full_name || "bu danışan") + " görür (kilit açıkken)." }, async (row, file) => { await S.saveClientItem(row, file); again(); }); };
    $$("[data-add]", sub).forEach(b => b.onclick = () => edit({ client_id: c.id, program_id: p.id, kind: b.dataset.add, title: "", body: "", link_url: "", sort: items.filter(i => i.kind === b.dataset.add).length }));
    $$("[data-ei]", sub).forEach(b => b.onclick = () => edit(items.find(i => i.id === b.dataset.ei)));
    $$("[data-di]", sub).forEach(b => b.onclick = async () => { if (await confirmBox("Bu bölüm silinsin mi?")) { try { await S.deleteClientItem(items.find(i => i.id === b.dataset.di)); again(); } catch (ex) { errMsg(ex); } } });
  }
  async function tPrograms(main) {
    setTitle("Programlar", "Vitrin, fiyatlar ve kişiye özel içerik");
    const [programs, access] = await Promise.all([S.listPrograms(true), S.listAccess()]);
    main.innerHTML = `<div class="row between" style="margin-bottom:12px"><p class="small muted" style="margin:0">Fiyat ve açıklamalar sitedeki vitrinde de görünür.</p><button class="btn btn--sm" id="newP">${icon("plus")}Yeni program</button></div>
      <div class="grid">${programs.map(p => `<div class="prog-row" data-open="${esc(p.id)}"><div class="prog-row__img"><img src="${esc(p.image || "")}" alt=""></div>
        <div class="li__main"><b>${esc(p.title)} ${p.active ? "" : `<span class="chip">Gizli</span>`}</b><span>${p.price_monthly ? TL(p.price_monthly) + "/ay" : ""}${p.price_monthly && p.price_once ? " · " : ""}${p.price_once ? TL(p.price_once) + " tek sefer" : ""}</span><span>${access.filter(a => a.program_id === p.id && (!a.expires_at || a.expires_at >= U.today())).length} danışanda açık · içerik kişiye özel</span></div>
        <button class="ico-btn" data-edit="${esc(p.id)}" title="Düzenle">${icon("edit")}</button>${icon("right")}</div>`).join("")}</div>`;
    $("#newP", main).onclick = () => programEditor(null, () => tPrograms(main));
    main.onclick = (e) => {
      const ed = e.target.closest("[data-edit]"); if (ed) { e.stopPropagation(); return programEditor(programs.find(p => String(p.id) === ed.dataset.edit), () => tPrograms(main)); }
      const op = e.target.closest("[data-open]"); if (op) go("#/program/" + op.dataset.open);
    };
  }
  function programEditor(p, done) {
    p = p || { title: "", short: "", description: "", level: "", duration: "", days: "", price_monthly: null, price_once: null, image: "", sort: 99, active: true };
    modal(p.id ? "Programı düzenle" : "Yeni program", `<form id="pe">
      <div class="field"><label>Program adı</label><input class="input" name="title" required value="${esc(p.title)}"></div>
      <div class="field"><label>Kısa açıklama</label><input class="input" name="short" value="${esc(p.short || "")}"></div>
      <div class="field"><label>Açıklama</label><textarea class="input" name="description">${esc(p.description || "")}</textarea></div>
      <div class="grid grid-3"><div class="field"><label>Seviye</label><input class="input" name="level" value="${esc(p.level || "")}"></div><div class="field"><label>Süre</label><input class="input" name="duration" value="${esc(p.duration || "")}" placeholder="8 hafta"></div><div class="field"><label>Sıklık</label><input class="input" name="days" value="${esc(p.days || "")}" placeholder="Haftada 3 gün"></div></div>
      <div class="grid grid-2"><div class="field"><label>Aylık fiyat (₺)</label><input class="input" name="price_monthly" inputmode="numeric" value="${p.price_monthly ?? ""}" placeholder="boş = yok"></div><div class="field"><label>Tek seferlik fiyat (₺)</label><input class="input" name="price_once" inputmode="numeric" value="${p.price_once ?? ""}" placeholder="boş = yok"></div></div>
      <div class="field"><label>Kapak görseli bağlantısı</label><input class="input" name="image" value="${esc(p.image || "")}" placeholder="https://…"></div>
      <div class="grid grid-2"><div class="field"><label>Sıra</label><input class="input" name="sort" type="number" value="${p.sort ?? 0}"></div><label class="row small" style="gap:8px;font-weight:700"><input type="checkbox" name="active" ${p.active ? "checked" : ""}> Sitede göster</label></div>
      <div class="row between"><button class="btn">Kaydet</button>${p.id ? `<button type="button" class="btn btn--ghost btn--sm" id="delProg">${icon("trash")}Sil</button>` : ""}</div></form>`, (el, close) => {
      $("#pe", el).onsubmit = async (e) => {
        e.preventDefault(); const f = e.target;
        const row = { ...p, title: f.title.value.trim(), short: f.short.value.trim(), description: f.description.value.trim(), level: f.level.value.trim(), duration: f.duration.value.trim(), days: f.days.value.trim(),
          price_monthly: num(f.price_monthly.value), price_once: num(f.price_once.value), image: f.image.value.trim(), sort: parseInt(f.sort.value, 10) || 0, active: f.active.checked };
        try { await S.saveProgram(row); close(); toast("Program kaydedildi ✅"); done(); } catch (ex) { errMsg(ex); }
      };
      const d = $("#delProg", el);
      if (d) d.onclick = async () => { if (await confirmBox("Bu kategori, danışanlara yazılmış tüm özel içerikleri ve erişimleriyle birlikte silinsin mi? Bu geri alınamaz.")) { await S.deleteProgram(p.id); close(); done(); } };
    });
  }
  async function tProgram(main, id) {
    const p = (await S.listPrograms(true)).find(x => String(x.id) === id);
    if (!p) { main.innerHTML = `<div class="card empty">Program bulunamadı.</div>`; return; }
    setTitle(p.title, "Kişiye özel içerik");
    const [clients, access, counts, legacy] = await Promise.all([S.listClients(), S.listAccess(), S.clientItemCounts({ programId: p.id }), S.listItems(p.id).catch(() => [])]);
    const rows = clients.map(c => {
      const a = access.find(x => x.client_id === c.id && x.program_id === p.id), stt = accessStatus(a);
      const n = counts.filter(x => x.client_id === c.id), tr = n.filter(x => x.kind === "antrenman").length;
      return { c, a, stt, n: n.length, tr, dy: n.length - tr };
    }).sort((x, y) => (y.stt.open - x.stt.open) || (!!y.a - !!x.a) || (y.n - x.n) || (x.c.full_name || "").localeCompare(y.c.full_name || "", "tr"));
    main.innerHTML = `<button class="back" data-go="#/programlar">${icon("back")}Programlar</button>
      <div class="card"><p class="small" style="margin:0">Bu kategoride <b>herkese ortak bir program yok</b>. Her danışanın antrenman programı ve diyeti ayrı ayrı yazılır. Aşağıdan danışanı seç, ona özel içeriği yaz; ödeme gelince kilidini aç. Danışan sadece kendisine yazılanı görür.</p></div>
      <div class="card"><h3>Danışanlar <span class="chip">${rows.filter(r => r.stt.open).length} açık</span></h3>
        <input class="input" id="q" placeholder="İsim ile ara…" style="margin-bottom:10px"><div class="list" id="pl"></div></div>
      ${legacy.length ? `<div class="card"><h3>Eski ortak içerik <span class="chip">${legacy.length}</span></h3><p class="small muted">Bu bölümler eskiden herkese ortak yazılmıştı. Yeni düzende danışanlara <b>gösterilmiyor</b>; istersen bir danışanın kendi içeriğine yeniden yazıp buradan silebilirsin.</p>
        <div id="legacy">${legacy.map(it => `<div class="item"><div class="row between"><b>${esc(it.title)}</b><button class="ico-btn" data-dl="${esc(it.id)}" title="Sil" aria-label="Sil">${icon("trash")}</button></div>${it.body ? `<pre>${esc(it.body)}</pre>` : ""}${it.file_name ? `<a class="chip" target="_blank" rel="noopener" data-bucket="programs" data-path="${esc(it.file_path)}">${icon("file")}${esc(it.file_name)}</a>` : ""}</div>`).join("")}</div></div>` : ""}`;
    const draw = (q) => {
      const r = rows.filter(x => (x.c.full_name || "").toLocaleLowerCase("tr").includes(q.toLocaleLowerCase("tr")));
      $("#pl", main).innerHTML = r.map(x => `<a class="li" href="#/danisan/${esc(x.c.id)}/programlar/${esc(p.id)}"><span class="avatar avatar--sm">${esc(initials(x.c.full_name))}</span>
        <div class="li__main"><b>${esc(x.c.full_name || "(isimsiz)")}</b><span>${x.stt.txt} · ${x.n ? x.tr + " antrenman, " + x.dy + " diyet bölümü" : "içerik yok"}</span></div>${icon("right")}</a>`).join("")
        || `<div class="empty">${clients.length ? "Sonuç yok." : "Henüz danışan yok. Danışanlar siteden kayıt olunca burada görünür."}</div>`;
    };
    $("#q", main).oninput = (e) => draw(e.target.value); draw("");
    hydrateImgs(main);
    $$("[data-dl]", main).forEach(b => b.onclick = async () => { if (await confirmBox("Bu eski ortak bölüm silinsin mi?")) { try { await S.deleteItem(b.dataset.dl); tProgram(main, id); } catch (ex) { errMsg(ex); } } });
  }

  /* ---------------- başlat ---------------- */
  async function boot() {
    try { st.me = await S.session(); } catch (e) { st.me = null; console.error(e); }
    if (!st.me) return renderAuth();
    shell(); route();
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-back],[data-go]");
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    if (b.hasAttribute("data-go")) go(b.dataset.go);
    else if (history.length > 1) history.back(); else go("#/");
  });
  window.addEventListener("hashchange", () => { if (st.me) route(); else if (location.hash === "#kayit") renderAuth("up"); });
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); st.installEvt = e; });
  S.onPasswordRecovery(() => {
    modal("Yeni şifre belirle", `<form id="np"><div class="field"><input class="input" type="password" name="pw" minlength="8" required placeholder="Yeni şifre (en az 8 karakter)" autocomplete="new-password"></div><button class="btn btn--block">Kaydet</button></form>`, (el, close) => {
      $("#np", el).onsubmit = async (e) => { e.preventDefault(); try { await S.updatePassword(e.target.pw.value); close(); toast("Şifren güncellendi 🔒"); boot(); } catch (ex) { errMsg(ex); } };
    });
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  setInterval(() => { if (st.me) refreshUnread(); }, 60000);
  boot();
})();
