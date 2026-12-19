/* Tanıtım sayfası */
(function () {
  const C = window.APP_CONFIG;
  hydrateIcons();
  if (document.getElementById("yr")) document.getElementById("yr").textContent = new Date().getFullYear();

  // WhatsApp & Instagram bağlantıları
  const preMsg = "Merhaba " + C.TRAINER_NAME + " Hocam, ücretsiz online ön görüşme yapmak istiyorum. Hedefim: ";
  const WA = { pre: preMsg, campaign: campaignMessage(), zoom: zoomMessage() };
  document.querySelectorAll("[data-wa]").forEach(a => { a.href = waLink(WA[a.dataset.wa] || preMsg); a.target = "_blank"; a.rel = "noopener"; });
  document.querySelectorAll("[data-ig]").forEach(a => {
    const h = a.dataset.ig === "dm" ? igLink() : igProfile();
    if (!h) return; a.href = h; a.target = "_blank"; a.rel = "noopener"; a.hidden = false;
    if (!a.querySelector("svg")) a.insertAdjacentHTML("afterbegin", icon("ig"));
  });

  // Menü
  const nav = document.getElementById("nav"), links = document.getElementById("navLinks");
  document.getElementById("burger").onclick = () => links.classList.toggle("open");
  links.querySelectorAll("a").forEach(a => a.onclick = () => links.classList.remove("open"));
  addEventListener("scroll", () => nav.classList.toggle("scrolled", scrollY > 10), { passive: true });

  // Önce / şimdi kaydırıcı
  document.querySelectorAll("[data-ba]").forEach(ba => {
    const r = ba.querySelector("input"), top = ba.querySelector(".ba__top"), h = ba.querySelector(".ba__handle");
    const set = v => { top.style.clipPath = "inset(0 " + (100 - v) + "% 0 0)"; h.style.left = v + "%"; };
    r.addEventListener("input", () => set(r.value)); set(50);
  });

  // Danışan dönüşümleri (fotoğrafları buradan değiştirin)
  const U = id => "https://images.unsplash.com/" + id + "?auto=format&fit=crop&w=600&q=65";
  // Danışan fotoğrafları gelince buraya ekleyin. Liste boşken "Dönüşümler" bölümü gizli kalır.
  // Örnek: { name: "Ayşe, 29", result: "−8 kg · 12 hafta", text: "…", before: "assets/ayse-once.jpg", after: "assets/ayse-sonra.jpg" }
  const TRANSFORMS = [];
  if (TRANSFORMS.length) document.getElementById("donusumler").hidden = false;

  // Memnuniyet yorumları. Antrenörün uygulamadan eklediği yorumlar danışanların ana ekranında görünür.
  const TESTIMONIALS = [
    { name: "Ayşe K.", tag: "Kilo Verme + Beslenme", text: "Aç kalmadan 7 kilo verdim. Her soruma aynı gün cevap aldım, motivasyonum hiç düşmedi." },
    { name: "Zeynep D.", tag: "Kilo Alma Programı", text: "Yıllardır kilo alamıyordum. İpek Hoca'nın programıyla hem kilo aldım hem güçlendim." },
    { name: "Elif S.", tag: "Salon + Beslenme", text: "Çok disiplinli ve dakik. Diyet listem tamamen bana göre hazırlandı, hiç zorlanmadım." }
  ];
  const ini = n => n.split(/\s+/).map(x => x[0]).join("").slice(0, 2).toLocaleUpperCase("tr-TR");
  document.getElementById("testis").innerHTML = TESTIMONIALS.map(t => `
    <article class="testi reveal"><div class="stars">★★★★★</div><p>${t.text}</p>
      <div class="who"><span class="avatar avatar--sm">${ini(t.name)}</span><div><b>${t.name}</b><br><span class="muted">${t.tag}</span></div></div></article>`).join("");

  const g = document.getElementById("gallery");
  g.innerHTML = TRANSFORMS.map((t, i) => `
    <article class="tcard reveal" data-i="${i}">
      <div class="tcard__imgs">
        <div><img loading="lazy" src="${t.before}" alt="${t.name} önce"><span>ÖNCE</span></div>
        <div><img loading="lazy" src="${t.after}" alt="${t.name} sonra"><span style="background:var(--coral);color:#fff">SONRA</span></div>
      </div>
      <div class="tcard__body"><b>${t.name}</b><span class="chip chip--green" style="margin-top:6px">${t.result}</span><p>“${t.text}”</p></div>
    </article>`).join("");
  const lb = document.getElementById("lightbox"), lbImg = lb.querySelector("img");
  g.addEventListener("click", e => {
    const img = e.target.closest(".tcard__imgs div") && e.target.closest(".tcard__imgs div").querySelector("img");
    if (!img) return; lbImg.src = img.src.replace("w=600", "w=1200"); lb.classList.add("open");
  });
  lb.addEventListener("click", () => lb.classList.remove("open"));

  // Programlar
  let plan = "monthly", programs = window.DEFAULT_PROGRAMS;
  const box = document.getElementById("programs");
  function render() {
    box.innerHTML = programs.filter(p => p.active !== false).map(p => {
      const price = plan === "monthly" ? p.price_monthly : p.price_once;
      const other = plan === "monthly" ? p.price_once : p.price_monthly;
      const has = price !== null && price !== undefined && price !== "";
      return `
      <article class="pcard">
        <div class="pcard__img"><img loading="lazy" src="${esc(p.image || "")}" alt=""></div>
        <div class="pcard__body">
          <h3>${esc(p.title)}</h3>
          <div class="pcard__meta">${p.duration ? `<span class="chip">${icon("clock")}${esc(p.duration)}</span>` : ""}${p.days ? `<span class="chip">${esc(p.days)}</span>` : ""}${p.level ? `<span class="chip chip--coral">${esc(p.level)}</span>` : ""}</div>
          <p>${esc(p.description || p.short || "")}</p>
          <div class="price">${has ? `<b>${TL(price)}</b><span>${plan === "monthly" ? "/ ay" : "tek ödeme"}</span>` : `<span>Bu seçenek yok</span>`}</div>
          ${other ? `<div class="price-alt">${plan === "monthly" ? "Tek seferlik: " : "Aylık: "}${TL(other)}</div>` : ""}
          <div class="buy2"><a class="btn btn--block" ${has ? `href="${waLink(buyMessage(p, plan))}" target="_blank" rel="noopener"` : "aria-disabled=true"}>${icon("wa")}Satın Al</a>${igLink() ? `<a class="btn btn--ig" href="${igLink()}" target="_blank" rel="noopener" aria-label="Instagram'dan yaz">${icon("ig")}</a>` : ""}</div>
        </div>
      </article>`;
    }).join("");
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  document.getElementById("planToggle").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    plan = b.dataset.plan;
    document.querySelectorAll("#planToggle button").forEach(x => x.classList.toggle("on", x === b));
    render();
  });
  render();
  // Supabase kuruluysa güncel fiyatları veritabanından al
  if (C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase) {
    const sbc = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    sbc.from("programs").select("*").eq("active", true).order("sort")
      .then(({ data }) => { if (data && data.length) { programs = data; render(); } });
    sbc.from("site_settings").select("value").eq("key", "images").maybeSingle()
      .then(({ data, error }) => {
        if (error) return; // tablo henüz kurulmadıysa varsayılanlar kalır
        const v = (data && data.value) || {};
        applySite(v);
        try { localStorage.setItem(SITE_CACHE, JSON.stringify(v)); } catch (e) {}
      }, () => {});
  }

  // Site görselleri (kapak + Hakkımda fotoğrafları). Antrenör panelden değiştirir;
  // ayar yoksa ya da okunamazsa HTML'deki varsayılan fotoğraflar kalır.
  const SITE_CACHE = "ipt_site_cache";
  function applySite(v) {
    if (!window.resolveSiteImages) return;
    const R = resolveSiteImages(v);
    const heroUrl = siteImgUrl(R.hero);
    document.querySelectorAll('img[data-site="hero"]').forEach(img => {
      if (heroUrl && img.getAttribute("src") !== heroUrl) {
        img.onerror = () => { img.onerror = null; img.src = SITE_IMAGES_DEFAULT.hero; };
        img.src = heroUrl;
      }
    });
    const box = document.getElementById("aboutMore");
    if (!box) return;
    const want = R.about.map(siteImgUrl).filter(Boolean);
    const have = Array.from(box.querySelectorAll("img")).map(i => i.getAttribute("src"));
    if (want.join("|") !== have.join("|")) {
      box.textContent = "";
      want.forEach(u => {
        const d = document.createElement("div"); d.className = "about__ph";
        const img = document.createElement("img"); img.alt = "İpek"; img.loading = "lazy"; img.src = u;
        if (!/^assets\//.test(u)) img.classList.add("is-up");
        img.onerror = () => d.remove();
        d.appendChild(img); box.appendChild(d);
      });
    }
    box.classList.toggle("is-scroll", want.length > 2);
  }
  let siteDemo = null;
  if (!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY)) {
    // Demo modu: antrenör panelinde yapılan değişiklikler bu tarayıcıda saklanır
    try { const j = JSON.parse(localStorage.getItem("ipt_demo_v3") || "null"); siteDemo = (j && j.site) || {}; } catch (e) { siteDemo = {}; }
    applySite(siteDemo);
  } else {
    try { const c = JSON.parse(localStorage.getItem(SITE_CACHE) || "null"); if (c) applySite(c); } catch (e) {}
  }

  // Animasyon
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12 });
  document.querySelectorAll(".reveal").forEach(el => io.observe(el));

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
