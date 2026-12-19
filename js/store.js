/* =========================================================
   Veri katmanı: Supabase (gerçek) veya Demo (tarayıcıda örnek veri)
   ========================================================= */
(function () {
  const C = window.APP_CONFIG || {};
  const LIVE = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase);
  const today = () => toISO(new Date());
  function toISO(d) { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); }
  function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return toISO(d); }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : "id" + Date.now() + Math.random().toString(16).slice(2)); }

  // Telefon veya e-posta → giriş için e-posta
  function normalizeIdentifier(raw) {
    const v = String(raw || "").trim();
    if (v.includes("@")) return { email: v.toLowerCase(), phone: null };
    let d = v.replace(/\D/g, "");
    if (d.startsWith("0")) d = "90" + d.slice(1);
    else if (d.length === 10) d = "90" + d;
    if (d.length < 11) throw new Error("Geçerli bir e-posta ya da telefon numarası girin.");
    return { email: d + "@" + (C.PHONE_EMAIL_DOMAIN || "telefon.ipekpt.app"), phone: d };
  }

  // Fotoğrafları yüklemeden önce küçült (hızlı + az yer kaplar)
  function compressImage(file, max = 1080, q = 0.78) {
    return new Promise((res, rej) => {
      if (!file.type.startsWith("image/")) return res(file);
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        let { width: w, height: h } = img;
        const s = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * s); h = Math.round(h * s);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        c.toBlob(b => { URL.revokeObjectURL(url); b ? res(new File([b], "foto.jpg", { type: "image/jpeg" })) : res(file); }, "image/jpeg", q);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Fotoğraf okunamadı")); };
      img.src = url;
    });
  }
  function blobToDataURL(b) { return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }

  /* ======================= SUPABASE ======================= */
  function SupabaseStore() {
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
    const urlCache = {};
    let me = null;
    const ok = ({ data, error }) => { if (error) throw translateErr(error); return data; };
    function translateErr(e) {
      const m = (e && e.message) || String(e);
      if (/Invalid login/i.test(m)) return new Error("E-posta/telefon veya şifre hatalı.");
      if (/already registered|already exists/i.test(m)) return new Error("Bu e-posta/telefon ile zaten kayıt var. Giriş yapmayı deneyin.");
      if (/Password should be/i.test(m)) return new Error("Şifre en az 8 karakter olmalı.");
      if (/Email not confirmed/i.test(m)) return new Error("E-posta henüz onaylanmamış. Gelen kutunuzu kontrol edin.");
      if (/rate limit/i.test(m)) return new Error("Çok fazla deneme yapıldı, birkaç dakika sonra tekrar deneyin.");
      if (/check constraint|violates/i.test(m)) return new Error("Girilen bilgi çok uzun ya da geçersiz. Lütfen kontrol edin.");
      if (/row-level security|permission denied/i.test(m)) return new Error("Bu işlem için yetkiniz yok.");
      if (/mime type|not supported/i.test(m)) return new Error("Bu dosya türü desteklenmiyor.");
      if (/exceeded the maximum allowed size|Payload too large/i.test(m)) return new Error("Dosya çok büyük.");
      if (/Failed to fetch|NetworkError|network/i.test(m)) return new Error("İnternet bağlantısı yok gibi görünüyor. Tekrar deneyin.");
      return new Error(m);
    }
    async function loadMe() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { me = null; return null; }
      const p = ok(await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle());
      me = p || { id: session.user.id, full_name: "", role: "client", email: session.user.email };
      sb.rpc("touch_last_seen").then(() => {}, () => {});
      return me;
    }
    async function upload(bucket, folder, file) {
      const ext = (file.name && file.name.split(".").pop()) || (file.type.split("/")[1] || "bin").split(";")[0];
      const path = folder + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + ext;
      ok(await sb.storage.from(bucket).upload(path, file, { contentType: file.type || undefined, upsert: false }));
      return path;
    }
    return {
      live: true,
      normalizeIdentifier,
      async session() { return loadMe(); },
      me: () => me,
      async signIn(identifier, password) {
        const { email } = normalizeIdentifier(identifier);
        ok(await sb.auth.signInWithPassword({ email, password }));
        return loadMe();
      },
      async signUp({ name, identifier, password }) {
        const { email, phone } = normalizeIdentifier(identifier);
        const r = ok(await sb.auth.signUp({ email, password, options: { data: { full_name: name, phone } } }));
        if (!r.session) throw new Error("Kayıt alındı. E-postanıza gelen onay bağlantısına tıkladıktan sonra giriş yapabilirsiniz.");
        return loadMe();
      },
      async signOut() { await sb.auth.signOut(); me = null; },
      async resetPassword(identifier) {
        const { email, phone } = normalizeIdentifier(identifier);
        if (phone) throw new Error("Telefonla kayıtlı hesaplarda şifre sıfırlama için antrenörünüze yazın.");
        ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
      },
      async updatePassword(pw) { ok(await sb.auth.updateUser({ password: pw })); },
      onPasswordRecovery(cb) { sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") cb(); }); },

      async updateProfile(id, patch) { ok(await sb.from("profiles").update(patch).eq("id", id)); if (me && id === me.id) Object.assign(me, patch); },
      async listClients() { return ok(await sb.from("profiles").select("*").eq("role", "client").order("full_name")); },
      async getProfile(id) { return ok(await sb.from("profiles").select("*").eq("id", id).maybeSingle()); },

      async listPrograms(all) {
        let q = sb.from("programs").select("*").order("sort");
        if (!all) q = q.eq("active", true);
        return ok(await q);
      },
      async saveProgram(p) {
        const row = { ...p }; delete row.created_at;
        if (!row.id) delete row.id;
        return ok(await sb.from("programs").upsert(row).select().single());
      },
      async deleteProgram(id) { ok(await sb.from("programs").delete().eq("id", id)); },
      async listItems(programId) { return ok(await sb.from("program_items").select("*").eq("program_id", programId).order("sort").order("created_at")); },
      async saveItem(it, file) {
        const row = { ...it }; delete row.created_at; if (!row.id) delete row.id;
        if (file) { row.file_path = await upload("programs", row.program_id, file); row.file_name = file.name; }
        return ok(await sb.from("program_items").upsert(row).select().single());
      },
      async deleteItem(id) { ok(await sb.from("program_items").delete().eq("id", id)); },

      // ---- Danışana özel program içeriği (kategori içinde, kişiye özel) ----
      async listClientItems(clientId, programId) {
        return ok(await sb.from("client_program_items").select("*").eq("client_id", clientId).eq("program_id", programId).order("kind").order("sort").order("created_at"));
      },
      async clientItemCounts(filter) {
        let q = sb.from("client_program_items").select("client_id,program_id,kind").limit(5000);
        if (filter && filter.clientId) q = q.eq("client_id", filter.clientId);
        if (filter && filter.programId) q = q.eq("program_id", filter.programId);
        return ok(await q);
      },
      async saveClientItem(it, file) {
        const row = { ...it, updated_at: new Date().toISOString() }; delete row.created_at; if (!row.id) delete row.id;
        const oldPath = file && it.file_path ? it.file_path : null;
        if (file) {
          const f = file.type && file.type.startsWith("image/") ? await compressImage(file, 1400, 0.8) : file;
          row.file_path = await upload("client-programs", row.client_id + "/" + row.program_id, f);
          row.file_name = String(file.name || "dosya").slice(0, 200);
        }
        let saved;
        try { saved = ok(await sb.from("client_program_items").upsert(row).select().single()); }
        catch (e) { if (file) await sb.storage.from("client-programs").remove([row.file_path]).catch(() => {}); throw e; }
        if (oldPath && oldPath !== saved.file_path) await sb.storage.from("client-programs").remove([oldPath]).catch(() => {});
        return saved;
      },
      async deleteClientItem(it) {
        ok(await sb.from("client_program_items").delete().eq("id", it.id));
        if (it.file_path) await sb.storage.from("client-programs").remove([it.file_path]).catch(() => {});
      },

      async listAccess(clientId) {
        let q = sb.from("program_access").select("*");
        if (clientId) q = q.eq("client_id", clientId);
        return ok(await q);
      },
      async grantAccess(clientId, programId, plan, expires_at) {
        ok(await sb.from("program_access").upsert({ client_id: clientId, program_id: programId, plan, expires_at: expires_at || null }, { onConflict: "client_id,program_id" }));
      },
      async revokeAccess(clientId, programId) { ok(await sb.from("program_access").delete().eq("client_id", clientId).eq("program_id", programId)); },

      async listMessages(clientId) { return ok(await sb.from("messages").select("*").eq("client_id", clientId).order("created_at").limit(500)); },
      async allMessagesMeta() { return ok(await sb.from("messages").select("id,client_id,sender_id,kind,body,read_at,created_at").order("created_at", { ascending: false }).limit(1000)); },
      async sendMessage(clientId, { kind, body, file }) {
        let file_path = null;
        if (file) file_path = await upload("private", clientId + "/chat", kind === "image" ? await compressImage(file) : file);
        return ok(await sb.from("messages").insert({ client_id: clientId, sender_id: me.id, kind, body: body || null, file_path }).select().single());
      },
      async markRead(clientId) {
        await sb.from("messages").update({ read_at: new Date().toISOString() }).eq("client_id", clientId).neq("sender_id", me.id).is("read_at", null);
      },
      subscribe(clientId, cb) {
        const ch = sb.channel("msg-" + (clientId || "all") + "-" + Date.now())
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", ...(clientId ? { filter: "client_id=eq." + clientId } : {}) }, (p) => cb(p.new))
          .subscribe();
        return () => sb.removeChannel(ch);
      },

      async listMeasurements(clientId) { return ok(await sb.from("measurements").select("*").eq("client_id", clientId).order("date")); },
      async addMeasurement(clientId, m) { return ok(await sb.from("measurements").insert({ ...m, client_id: clientId }).select().single()); },
      async deleteMeasurement(id) { ok(await sb.from("measurements").delete().eq("id", id)); },
      async lastMeasurementDates() {
        const rows = ok(await sb.from("measurements").select("client_id,date").order("date", { ascending: false }).limit(2000));
        const m = {}; rows.forEach(r => { if (!m[r.client_id]) m[r.client_id] = r.date; }); return m;
      },

      async listPhotos(clientId) { return ok(await sb.from("progress_photos").select("*").eq("client_id", clientId).order("date")); },
      async addPhoto(clientId, { date, pose, file }) {
        const file_path = await upload("private", clientId + "/progress", await compressImage(file));
        return ok(await sb.from("progress_photos").insert({ client_id: clientId, date, pose, file_path }).select().single());
      },
      async deletePhoto(id) { ok(await sb.from("progress_photos").delete().eq("id", id)); },

      async listWater(clientId, days = 14) { return ok(await sb.from("water_logs").select("*").eq("client_id", clientId).gte("date", daysAgo(days - 1)).order("date")); },
      async setWater(clientId, date, ml) { ok(await sb.from("water_logs").upsert({ client_id: clientId, date, ml: Math.max(0, ml) })); },
      async todayWaterAll() { return ok(await sb.from("water_logs").select("*").eq("date", today())); },

      async getPlan(clientId) { return ok(await sb.from("nutrition_plans").select("*").eq("client_id", clientId).maybeSingle()); },
      async savePlan(clientId, plan) { ok(await sb.from("nutrition_plans").upsert({ ...plan, client_id: clientId, updated_at: new Date().toISOString() })); },
      async listMeals(clientId, days = 7) { return ok(await sb.from("meal_logs").select("*").eq("client_id", clientId).gte("date", daysAgo(days - 1)).order("date", { ascending: false }).order("created_at", { ascending: false })); },
      async addMeal(clientId, { date, meal, note, file }) {
        let file_path = null;
        if (file) file_path = await upload("private", clientId + "/meals", await compressImage(file, 1000));
        return ok(await sb.from("meal_logs").insert({ client_id: clientId, date, meal, note, file_path }).select().single());
      },
      async updateMeal(id, patch) { ok(await sb.from("meal_logs").update(patch).eq("id", id)); },
      async deleteMeal(id) { ok(await sb.from("meal_logs").delete().eq("id", id)); },

      async getNote(cid) { const r = ok(await sb.from("trainer_notes").select("note").eq("client_id", cid).maybeSingle()); return r ? r.note : ""; },
      async saveNote(cid, note) { ok(await sb.from("trainer_notes").upsert({ client_id: cid, note: note || null, updated_at: new Date().toISOString() })); },
      async listTestimonials() { return ok(await sb.from("testimonials").select("*").order("created_at", { ascending: false }).limit(60)); },
      async addTestimonial({ name, body, file }) {
        let file_path = null;
        if (file) file_path = await upload("testimonials", "t", await compressImage(file));
        return ok(await sb.from("testimonials").insert({ name: name || null, body: body || null, file_path }).select().single());
      },
      async deleteTestimonial(id) { ok(await sb.from("testimonials").delete().eq("id", id)); },

      // ---- Site görselleri (herkese açık "site" klasörü + site_settings tablosu) ----
      async getSiteImages() {
        const r = ok(await sb.from("site_settings").select("value").eq("key", "images").maybeSingle());
        return (r && r.value) || {};
      },
      async saveSiteImages(value) {
        ok(await sb.from("site_settings").upsert({ key: "images", value, updated_at: new Date().toISOString() }));
      },
      async uploadSiteImage(file, kind) {
        const small = await compressImage(file, kind === "hero" ? 1600 : 1400, 0.8);
        return upload("site", kind === "hero" ? "h" : "a", small);
      },
      async removeSiteFile(path) {
        if (!path || /^(assets\/|data:)/.test(path)) return;
        try { await sb.storage.from("site").remove([path]); } catch (e) { console.warn(e); }
      },

      async fileUrl(path, bucket = "private") {
        if (!path) return "";
        const k = bucket + ":" + path;
        if (urlCache[k] && urlCache[k].exp > Date.now()) return urlCache[k].url;
        const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
        if (error) return "";
        urlCache[k] = { url: data.signedUrl, exp: Date.now() + 3300 * 1000 };
        return data.signedUrl;
      }
    };
  }

  /* ======================= DEMO ======================= */
  function DemoStore() {
    const KEY = "ipt_demo_v4", SKEY = "ipt_demo_session";
    let db = null;
    let me = null;
    const listeners = new Set();
    function load() {
      try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 4) { j.citems = j.citems || []; return j; } } catch (e) {}
      const s = seed(); localStorage.setItem(KEY, JSON.stringify(s)); return s;
    }
    function save() {
      try { localStorage.setItem(KEY, JSON.stringify(db)); }
      catch (e) { throw new Error("Demo hafızası doldu. Profil → 'Demo verilerini sıfırla' ile temizleyebilirsiniz."); }
    }
    const delay = (v) => new Promise(r => setTimeout(() => r(v), 60));
    const clone = (v) => JSON.parse(JSON.stringify(v));
    function seed() {
      const T = "t-ipek";
      const clients = [
        { id: "c-ayse", full_name: "Ayşe Yılmaz", email: "ayse@demo.com", phone: "905551112233", age: 29, sport_history: "Evet – 1 yıl düzensiz salon", goal: "Yağ yakımı ve sıkılaşma", height_cm: 165, start_weight: 72, target_weight: 62, seen: 0 },
        { id: "c-elif", full_name: "Elif Kaya", email: "elif@demo.com", phone: "905552223344", age: 31, sport_history: "Hayır", goal: "Karın bölgesi ve sıkılaşma", height_cm: 170, start_weight: 64, target_weight: 60, seen: 1 },
        { id: "c-zeynep", full_name: "Zeynep Demir", email: "zeynep@demo.com", phone: "905553334455", age: 24, sport_history: "Evet – pilates", goal: "Kilo alma", height_cm: 160, start_weight: 48, target_weight: 54, seen: 6 },
        { id: "c-merve", full_name: "Merve Aydın", email: "merve@demo.com", phone: "905554445566", age: 35, sport_history: "Hayır", goal: "Kilo verme (evde)", height_cm: 168, start_weight: 70, target_weight: 66, seen: 2 }
      ];
      const profiles = [{ id: T, full_name: "İpek", email: "ipek@demo.com", role: "trainer", password: "demo123", water_goal_ml: 3000, last_seen_at: new Date().toISOString(), created_at: daysAgo(120) }];
      clients.forEach(c => profiles.push({ ...c, role: "client", password: "demo123", water_goal_ml: 3000, last_seen_at: new Date(Date.now() - c.seen * 86400000 - 3600000).toISOString(), created_at: daysAgo(60) }));
      const programs = clone(window.DEFAULT_PROGRAMS);
      const items = []; // ortak (genel) içerik yok: her danışana özel yazılır
      const ci = (cid, pid, kind, sort, title, body) => ({ id: uid(), client_id: cid, program_id: pid, kind, sort, title, body, link_url: "", file_path: null, file_name: null, created_at: new Date().toISOString() });
      const citems = [
        ci("c-ayse", "p-kilo-ver", "antrenman", 0, "1. Hafta – Gün 1 · Alt Vücut", "Isınma: 8 dk tempolu yürüyüş + mobilite\nGoblet Squat — 4×10\nRomanian Deadlift — 3×10\nHip Thrust — 4×12 (40 kg)\nWalking Lunge — 3×12 (her bacak)\nPlank — 3×40 sn"),
        ci("c-ayse", "p-kilo-ver", "antrenman", 1, "1. Hafta – Gün 2 · Üst Vücut", "Isınma: Band pull-apart 2×15\nLat Pulldown — 4×10\nDumbbell Shoulder Press — 3×10\nSeated Row — 3×12\nPush-up (diz destekli) — 3×maks"),
        ci("c-ayse", "p-kilo-ver", "diyet", 0, "Ayşe için beslenme notları", "Antrenman günleri 1750 kcal, dinlenme günleri 1600 kcal.\nHer öğünde avuç içi kadar protein.\nAkşam 20:00'den sonra karbonhidrat yok."),
        ci("c-zeynep", "p-kilo-al", "antrenman", 0, "Haftada 3 gün · Tüm vücut", "Squat — 4×8\nBench Press — 4×8\nBarbell Row — 4×8\nHip Thrust — 3×10\nSetler arası 2 dk dinlen."),
        ci("c-zeynep", "p-kilo-al", "diyet", 0, "Kalori fazlası planı", "Günde 2300 kcal hedef.\nİştah için 3 ana + 3 ara öğün, sıvı kalori (süt + muz + yulaf) serbest."),
        ci("c-merve", "p-ev-bes", "antrenman", 0, "Ev · Gün 1", "Isınma 5 dk\nSquat — 3×15\nGlute Bridge — 3×15\nDiz destekli şınav — 3×10\nPlank — 3×30 sn"),
        ci("c-elif", "p-kilo-ver", "antrenman", 0, "Hazırlanıyor · 1. Hafta", "Elif için hazırlanan program. Kilit açılınca Elif görebilecek.")
      ];
      const access = [
        { id: uid(), client_id: "c-ayse", program_id: "p-kilo-ver", plan: "monthly", expires_at: daysAgo(-20) },
        { id: uid(), client_id: "c-zeynep", program_id: "p-kilo-al", plan: "once", expires_at: null },
        { id: uid(), client_id: "c-merve", program_id: "p-ev-bes", plan: "monthly", expires_at: daysAgo(-9) }
      ];
      const measurements = [];
      const series = {
        "c-ayse": [72, 71.2, 70.1, 69.5, 68.4, 67.8, 67.1, 66.3],
        "c-elif": [64, 63.6, 63.1, 62.9, 62.2, 61.8],
        "c-zeynep": [48, 48.6, 49.1, 49.9, 50.4],
        "c-merve": [70, 69.4, 68.9, 68.6]
      };
      Object.entries(series).forEach(([cid, ws]) => {
        const n = ws.length;
        ws.forEach((w, i) => {
          const base = cid === "c-zeynep" ? 62 : cid === "c-elif" ? 74 : 84;
          measurements.push({ id: uid(), client_id: cid, date: daysAgo((n - 1 - i) * 7 + (cid === "c-zeynep" ? 12 : 1)), weight: w,
            waist: +(base - i * (cid === "c-zeynep" ? -0.2 : 0.9)).toFixed(1), hip: +(base + 18 - i * (cid === "c-zeynep" ? -0.4 : 0.7)).toFixed(1),
            arm: +((cid === "c-zeynep" ? 25 : 30) - i * (cid === "c-zeynep" ? -0.2 : 0.2)).toFixed(1), leg: +((cid === "c-zeynep" ? 48 : 58) - i * (cid === "c-zeynep" ? -0.3 : 0.4)).toFixed(1),
            body_fat: +((cid === "c-zeynep" ? 19 : 31) - i * (cid === "c-zeynep" ? -0.1 : 0.6)).toFixed(1), note: "" });
        });
      });
      const ph = (id) => "https://images.unsplash.com/" + id + "?auto=format&fit=crop&w=600&q=60";
      const photos = [
        { id: uid(), client_id: "c-ayse", date: daysAgo(50), pose: "front", file_path: "assets/ipek-once.jpg" },
        { id: uid(), client_id: "c-ayse", date: daysAgo(1), pose: "front", file_path: "assets/ipek-simdi.jpg" }
      ];
      const m = (cid, from, min, body) => ({ id: uid(), client_id: cid, sender_id: from, kind: "text", body, file_path: null, read_at: new Date().toISOString(), created_at: new Date(Date.now() - min * 60000).toISOString() });
      const messages = [
        m("c-ayse", "c-ayse", 60 * 26, "Merhaba hocam, dünkü antrenmanı tamamladım 💪 Hip thrust'ta 40 kg'a çıktım."),
        m("c-ayse", T, 60 * 25, "Harika Ayşe! Formun da çok iyiydi. Bu hafta 42,5 kg deneyelim, son setlerde 2 tekrar yedekte kalsın."),
        m("c-ayse", "c-ayse", 90, "Hocam akşam yemeğinde makarna yiyebilir miyim? Antrenman günü."),
        m("c-elif", T, 60 * 30, "Elif, seninle konuştuğumuz gibi diyet listeni hazırladım, Beslenme sekmesinde 🙌"),
        m("c-elif", "c-elif", 60 * 29, "Teşekkürler hocam, bugün başlıyorum!"),
        m("c-zeynep", "c-zeynep", 60 * 24 * 6, "Hocam kilo almakta zorlanıyorum, iştahım yok."),
        m("c-merve", "c-merve", 40, "Ev programının 2. haftasını bitirdim hocam 🙏")
      ];
      messages[2].read_at = null; messages[6].read_at = null;
      const water = [];
      ["c-ayse", "c-elif", "c-zeynep", "c-merve"].forEach((cid, k) => {
        for (let i = 0; i < 10; i++) water.push({ client_id: cid, date: daysAgo(i), ml: i === 0 ? [1500, 2250, 500, 1000][k] : 1500 + ((i * 7 + k * 3) % 6) * 250 });
      });
      const plans = [{
        client_id: "c-ayse", title: "Yağ yakımı – antrenman günleri", calories: 1750, protein: 120, carbs: 170, fat: 60,
        meals: [
          { name: "Kahvaltı (08:00)", items: "2 yumurta + 1 dilim tam buğday ekmek\nBeyaz peynir (30 g), domates, salatalık\nYeşil çay" },
          { name: "Ara öğün (11:00)", items: "1 kase yoğurt + 1 yemek kaşığı yulaf + 5 çiğ badem" },
          { name: "Öğle (13:30)", items: "Izgara tavuk (150 g)\nBulgur pilavı (4 yemek kaşığı)\nBol yeşil salata, zeytinyağı" },
          { name: "Antrenman öncesi (17:00)", items: "1 muz + 1 bardak ayran" },
          { name: "Akşam (20:00)", items: "Fırında somon ya da köfte (150 g)\nZeytinyağlı sebze\nCacık" }
        ],
        notes: "Haftada 1 serbest öğün hakkın var. Su hedefin günde 3 L.", updated_at: new Date().toISOString()
      }];
      const meals = [
        { id: uid(), client_id: "c-ayse", date: daysAgo(0), meal: "Kahvaltı", note: "2 yumurta, peynir, domates, 1 dilim ekmek", file_path: null, trainer_reply: "Süper 👏", created_at: new Date().toISOString() },
        { id: uid(), client_id: "c-ayse", date: daysAgo(0), meal: "Öğle", note: "Tavuk, bulgur, salata", file_path: null, trainer_reply: null, created_at: new Date().toISOString() }
      ];
      const testimonials = [
        { id: uid(), name: "Ayşe K.", body: "Hocam 2 ayda 6 kilo verdim, kendimi hiç bu kadar iyi hissetmemiştim! Teşekkürler 💙", file_path: null, created_at: new Date(Date.now() - 86400000 * 3).toISOString() },
        { id: uid(), name: "Zeynep D.", body: "Sonunda kilo almaya başladım, program harika 🙌", file_path: "assets/diyet-kahvalti.jpg", created_at: new Date(Date.now() - 86400000 * 9).toISOString() }
      ];
      return { v: 4, profiles, programs, items, citems, access, measurements, photos, messages, water, plans, meals, testimonials };
    }
    db = load();
    function emit(msg) { listeners.forEach(l => { if (!l.cid || l.cid === msg.client_id) l.cb(clone(msg)); }); }
    // Başka sekmede değişiklik olursa (ör. antrenör + danışan aynı anda açık)
    window.addEventListener("storage", (e) => {
      if (e.key !== KEY) return;
      const old = new Set(db.messages.map(m => m.id));
      db = load();
      db.messages.filter(m => !old.has(m.id)).forEach(emit);
    });
    return {
      live: false,
      normalizeIdentifier,
      async session() {
        const id = localStorage.getItem(SKEY);
        me = db.profiles.find(p => p.id === id) || null;
        if (me) { me.last_seen_at = new Date().toISOString(); save(); }
        return delay(me ? clone(me) : null);
      },
      me: () => me,
      async signIn(identifier, password) {
        const { email } = normalizeIdentifier(identifier);
        const p = db.profiles.find(x => x.email === email);
        if (!p || p.password !== password) throw new Error("E-posta/telefon veya şifre hatalı. (Demo: ipek@demo.com veya ayse@demo.com, şifre demo123)");
        localStorage.setItem(SKEY, p.id); return this.session();
      },
      async demoLogin(id) { localStorage.setItem(SKEY, id); return this.session(); },
      async signUp({ name, identifier, password }) {
        const { email, phone } = normalizeIdentifier(identifier);
        if (db.profiles.some(x => x.email === email)) throw new Error("Bu e-posta/telefon ile zaten kayıt var.");
        if (!password || password.length < 8) throw new Error("Şifre en az 8 karakter olmalı.");
        const p = { id: uid(), full_name: name, email, phone, role: "client", password, water_goal_ml: C.DEFAULT_WATER_GOAL_ML || 3000, last_seen_at: new Date().toISOString(), created_at: today() };
        db.profiles.push(p); save(); localStorage.setItem(SKEY, p.id); return this.session();
      },
      async signOut() { localStorage.removeItem(SKEY); me = null; },
      async resetPassword() { throw new Error("Demo modunda şifre sıfırlama yok. Şifre: demo123"); },
      async updatePassword(pw) { me.password = pw; save(); },
      onPasswordRecovery() {},
      resetDemo() { localStorage.removeItem(KEY); localStorage.removeItem(SKEY); },

      async updateProfile(id, patch) { const p = db.profiles.find(x => x.id === id); Object.assign(p, patch); save(); return delay(); },
      async listClients() { return delay(clone(db.profiles.filter(p => p.role === "client").sort((a, b) => a.full_name.localeCompare(b.full_name, "tr")))); },
      async getProfile(id) { return delay(clone(db.profiles.find(p => p.id === id) || null)); },

      async listPrograms(all) { return delay(clone(db.programs.filter(p => all || p.active).sort((a, b) => a.sort - b.sort))); },
      async saveProgram(p) {
        if (p.id) { Object.assign(db.programs.find(x => x.id === p.id), p); }
        else { p = { ...p, id: uid() }; db.programs.push(p); }
        save(); return delay(clone(p));
      },
      async deleteProgram(id) { db.programs = db.programs.filter(p => p.id !== id); db.items = db.items.filter(i => i.program_id !== id); db.citems = db.citems.filter(i => i.program_id !== id); db.access = db.access.filter(a => a.program_id !== id); save(); },
      async listItems(programId) {
        const can = me.role === "trainer" || db.access.some(a => a.client_id === me.id && a.program_id === programId && (!a.expires_at || a.expires_at >= today()));
        return delay(can ? clone(db.items.filter(i => i.program_id === programId).sort((a, b) => a.sort - b.sort)) : []);
      },
      async saveItem(it, file) {
        if (file) { it.file_path = await blobToDataURL(file.type.startsWith("image/") ? await compressImage(file, 1000) : file); it.file_name = file.name; }
        if (it.id) Object.assign(db.items.find(x => x.id === it.id), it); else { it = { ...it, id: uid() }; db.items.push(it); }
        save(); return delay(clone(it));
      },
      async deleteItem(id) { db.items = db.items.filter(i => i.id !== id); save(); },

      async listClientItems(clientId, programId) {
        const can = me.role === "trainer" || (me.id === clientId && db.access.some(a => a.client_id === me.id && a.program_id === programId && (!a.expires_at || a.expires_at >= today())));
        const ord = (a, b) => a.kind.localeCompare(b.kind) || a.sort - b.sort || String(a.created_at).localeCompare(String(b.created_at));
        return delay(can ? clone(db.citems.filter(i => i.client_id === clientId && i.program_id === programId).sort(ord)) : []);
      },
      async clientItemCounts(filter) {
        if (me.role !== "trainer") return delay([]);
        return delay(clone(db.citems.filter(i => (!filter || !filter.clientId || i.client_id === filter.clientId) && (!filter || !filter.programId || i.program_id === filter.programId)).map(i => ({ client_id: i.client_id, program_id: i.program_id, kind: i.kind }))));
      },
      async saveClientItem(it, file) {
        if (file) { it.file_path = await blobToDataURL(file.type.startsWith("image/") ? await compressImage(file, 1000) : file); it.file_name = file.name; }
        if (it.id) Object.assign(db.citems.find(x => x.id === it.id), it); else { it = { ...it, id: uid(), created_at: new Date().toISOString() }; db.citems.push(it); }
        save(); return delay(clone(it));
      },
      async deleteClientItem(it) { db.citems = db.citems.filter(i => i.id !== it.id); save(); },

      async listAccess(clientId) { return delay(clone(db.access.filter(a => !clientId || a.client_id === clientId))); },
      async grantAccess(clientId, programId, plan, expires_at) {
        const a = db.access.find(x => x.client_id === clientId && x.program_id === programId);
        if (a) Object.assign(a, { plan, expires_at: expires_at || null }); else db.access.push({ id: uid(), client_id: clientId, program_id: programId, plan, expires_at: expires_at || null });
        save();
      },
      async revokeAccess(clientId, programId) { db.access = db.access.filter(x => !(x.client_id === clientId && x.program_id === programId)); save(); },

      async listMessages(clientId) { return delay(clone(db.messages.filter(m => m.client_id === clientId).sort((a, b) => a.created_at.localeCompare(b.created_at)))); },
      async allMessagesMeta() { return delay(clone(db.messages.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)))); },
      async sendMessage(clientId, { kind, body, file }) {
        let file_path = null;
        if (file) file_path = await blobToDataURL(kind === "image" ? await compressImage(file, 900, .75) : file);
        const msg = { id: uid(), client_id: clientId, sender_id: me.id, kind, body: body || null, file_path, read_at: null, created_at: new Date().toISOString() };
        db.messages.push(msg); save(); emit(msg);
        if (me.role === "client" && !this._replied) {
          this._replied = true;
          setTimeout(() => {
            const r = { id: uid(), client_id: clientId, sender_id: "t-ipek", kind: "text", body: "Mesajın geldi, en kısa sürede dönüş yapıyorum 💪 (Bu otomatik bir demo cevabıdır.)", file_path: null, read_at: null, created_at: new Date().toISOString() };
            db.messages.push(r); save(); emit(r);
          }, 1800);
        }
        return clone(msg);
      },
      async markRead(clientId) { db.messages.forEach(m => { if (m.client_id === clientId && m.sender_id !== me.id && !m.read_at) m.read_at = new Date().toISOString(); }); save(); },
      subscribe(clientId, cb) { const l = { cid: clientId, cb }; listeners.add(l); return () => listeners.delete(l); },

      async listMeasurements(clientId) { return delay(clone(db.measurements.filter(m => m.client_id === clientId).sort((a, b) => a.date.localeCompare(b.date)))); },
      async addMeasurement(clientId, m) { const r = { ...m, id: uid(), client_id: clientId }; db.measurements.push(r); save(); return clone(r); },
      async deleteMeasurement(id) { db.measurements = db.measurements.filter(m => m.id !== id); save(); },
      async lastMeasurementDates() { const r = {}; db.measurements.forEach(m => { if (!r[m.client_id] || r[m.client_id] < m.date) r[m.client_id] = m.date; }); return delay(r); },

      async listPhotos(clientId) { return delay(clone(db.photos.filter(p => p.client_id === clientId).sort((a, b) => a.date.localeCompare(b.date)))); },
      async addPhoto(clientId, { date, pose, file }) {
        const r = { id: uid(), client_id: clientId, date, pose, file_path: await blobToDataURL(await compressImage(file, 700, .7)) };
        db.photos.push(r); save(); return clone(r);
      },
      async deletePhoto(id) { db.photos = db.photos.filter(p => p.id !== id); save(); },

      async listWater(clientId, days = 14) { const from = daysAgo(days - 1); return delay(clone(db.water.filter(w => w.client_id === clientId && w.date >= from).sort((a, b) => a.date.localeCompare(b.date)))); },
      async setWater(clientId, date, ml) {
        const w = db.water.find(x => x.client_id === clientId && x.date === date);
        if (w) w.ml = Math.max(0, ml); else db.water.push({ client_id: clientId, date, ml: Math.max(0, ml) });
        save();
      },
      async todayWaterAll() { return delay(clone(db.water.filter(w => w.date === today()))); },

      async getPlan(clientId) { return delay(clone(db.plans.find(p => p.client_id === clientId) || null)); },
      async savePlan(clientId, plan) {
        db.plans = db.plans.filter(p => p.client_id !== clientId);
        db.plans.push({ ...plan, client_id: clientId, updated_at: new Date().toISOString() }); save();
      },
      async listMeals(clientId, days = 7) {
        const from = daysAgo(days - 1);
        return delay(clone(db.meals.filter(m => m.client_id === clientId && m.date >= from).sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at))));
      },
      async addMeal(clientId, { date, meal, note, file }) {
        const r = { id: uid(), client_id: clientId, date, meal, note, file_path: file ? await blobToDataURL(await compressImage(file, 700, .7)) : null, trainer_reply: null, created_at: new Date().toISOString() };
        db.meals.push(r); save(); return clone(r);
      },
      async updateMeal(id, patch) { Object.assign(db.meals.find(m => m.id === id), patch); save(); },
      async deleteMeal(id) { db.meals = db.meals.filter(m => m.id !== id); save(); },

      async getNote(cid) { return delay(((db.notes || {})[cid]) || ""); },
      async saveNote(cid, note) { db.notes = db.notes || {}; db.notes[cid] = note || ""; save(); },
      async listTestimonials() { return delay(clone((db.testimonials || []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)))); },
      async addTestimonial({ name, body, file }) {
        const r = { id: uid(), name: name || null, body: body || null, file_path: file ? await blobToDataURL(await compressImage(file, 800, .72)) : null, created_at: new Date().toISOString() };
        (db.testimonials = db.testimonials || []).push(r); save(); return clone(r);
      },
      async deleteTestimonial(id) { db.testimonials = db.testimonials.filter(t => t.id !== id); save(); },

      // ---- Site görselleri (demo: tarayıcıda saklanır, tanıtım sayfası da buradan okur) ----
      async getSiteImages() { return delay(clone(db.site || {})); },
      async saveSiteImages(value) { const old = db.site; db.site = clone(value); try { save(); } catch (e) { db.site = old; throw e; } },
      async uploadSiteImage(file, kind) { return blobToDataURL(await compressImage(file, kind === "hero" ? 900 : 800, 0.7)); },
      async removeSiteFile() {},

      async fileUrl(path) { return path || ""; }
    };
  }

  window.Store = LIVE ? SupabaseStore() : DemoStore();
  window.StoreUtil = { today, daysAgo, toISO };
})();
