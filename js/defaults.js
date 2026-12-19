/* Hizmetler / programlar (Supabase kurulmadan önce ve demo modunda gösterilir).
   Supabase kurulduktan sonra antrenör panelinden düzenlenir. Fiyatlar temsilidir. */
window.DEFAULT_PROGRAMS = [
  { id: "p-kilo-al", sort: 1, active: true, title: "Kilo Alma Programı", short: "Sağlıklı ve kas ağırlıklı kilo alımı.",
    description: "Kalori fazlasını doğru yöneterek, yağlanmadan kas kütlesi kazanman için kişiye özel antrenman programı.",
    level: "Tüm seviyeler", duration: "4 hafta", days: "Haftada 3–4 gün", price_monthly: 1200, price_once: 2500, image: "https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&w=900&q=70" },
  { id: "p-kilo-ver", sort: 2, active: true, title: "Kilo Verme Programı", short: "Aç kalmadan, sürdürülebilir yağ yakımı.",
    description: "Yağ yakımını hızlandıran, kas kaybını önleyen ve formunu sıkılaştıran kişiye özel program.",
    level: "Tüm seviyeler", duration: "4 hafta", days: "Haftada 3–5 gün", price_monthly: 1200, price_once: 2500, image: "https://images.unsplash.com/photo-1599058917212-d750089bc07e?auto=format&fit=crop&w=900&q=70" },
  { id: "p-diyet", sort: 3, active: true, title: "Diyet Listesi", short: "Sana özel hazırlanan beslenme planı.",
    description: "Hazır liste yok. Seninle birebir görüşüp hedefine, yaşam tarzına ve damak tadına uygun bir liste hazırlanır.",
    level: "Kişiye özel", duration: "4 hafta", days: "Haftalık kontrol", price_monthly: 1000, price_once: 2000, image: "assets/diyet-salata.jpg" },
  { id: "p-salon", sort: 4, active: true, title: "Salon Programı", short: "Spor salonunda uygulanacak antrenman planı.",
    description: "Salondaki ekipmanlarla hedefine göre hazırlanan, haftalık ilerlemeli antrenman programı.",
    level: "Başlangıç – İleri", duration: "4 hafta", days: "Haftada 3–5 gün", price_monthly: 1100, price_once: 2300, image: "https://images.unsplash.com/photo-1609899537878-88d5ba429bdb?auto=format&fit=crop&w=900&q=70" },
  { id: "p-ev", sort: 5, active: true, title: "Ev Programı", short: "Salona gitmeden evde fit kal.",
    description: "Az ekipmanla ya da ekipmansız, evde uygulayabileceğin etkili antrenman programı.",
    level: "Tüm seviyeler", duration: "4 hafta", days: "Haftada 3–4 gün", price_monthly: 900, price_once: 1900, image: "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&q=70" },
  { id: "p-salon-bes", sort: 6, active: true, title: "Salon Programı + Beslenme", short: "Salon antrenmanı ve kişiye özel diyet bir arada.",
    description: "Salon programına ek olarak sana özel hazırlanan beslenme / diyet planı. En hızlı sonuç için önerilen paket.",
    level: "Paket", duration: "4 hafta", days: "Antrenman + diyet", price_monthly: 1800, price_once: 3800, image: "assets/diyet-kahvalti.jpg" },
  { id: "p-ev-bes", sort: 7, active: true, title: "Ev Programı + Beslenme", short: "Ev antrenmanı ve kişiye özel diyet bir arada.",
    description: "Ev programına ek olarak sana özel hazırlanan beslenme / diyet planı.",
    level: "Paket", duration: "4 hafta", days: "Antrenman + diyet", price_monthly: 1600, price_once: 3400, image: "assets/diyet-salata.jpg" }
];

window.TL = function (n) {
  if (n === null || n === undefined || n === "") return "";
  return Number(n).toLocaleString("tr-TR") + " ₺";
};

window.waLink = function (text) {
  const num = (window.APP_CONFIG && window.APP_CONFIG.WHATSAPP) || "905XXXXXXXXX";
  return "https://wa.me/" + num + "?text=" + encodeURIComponent(text);
};

// Instagram'da doğrudan mesaj (DM) ekranını açar
window.igLink = function () {
  const u = (window.APP_CONFIG && window.APP_CONFIG.INSTAGRAM || "").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  return u ? "https://ig.me/m/" + u : "";
};
window.igProfile = function () {
  const u = (window.APP_CONFIG && window.APP_CONFIG.INSTAGRAM || "").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  return u ? "https://instagram.com/" + u : "";
};

window.buyMessage = function (program, plan, who) {
  const price = plan === "monthly" ? program.price_monthly : program.price_once;
  const planTxt = plan === "monthly" ? "aylık" : "tek seferlik";
  let msg = "Merhaba " + (window.APP_CONFIG.TRAINER_NAME || "") + " Hocam, \"" + program.title +
    "\" hizmetini " + planTxt + " (" + TL(price) + ") olarak almak istiyorum.";
  if (who) msg += "\nAdım: " + who.name + (who.contact ? "\nHesabım: " + who.contact : "");
  return msg;
};

window.CAMPAIGN = { count: 3, gift: "1 aylık koçluk hediye" };
window.campaignMessage = function () {
  return "Merhaba " + window.APP_CONFIG.TRAINER_NAME + " Hocam, 3 hizmet alana 1 aylık koçluk hediye kampanyasından yararlanmak istiyorum. Almak istediğim hizmetler: ";
};
window.zoomMessage = function () {
  return "Merhaba " + window.APP_CONFIG.TRAINER_NAME + " Hocam, Zoom üzerinden online özel ders / danışmanlık almak istiyorum. Uygun gün ve saatleriniz nelerdir?";
};

/* ---------- Site görselleri (kapak + Hakkımda fotoğrafları) ----------
   Antrenör panelden yükleme yapmadıysa aşağıdaki varsayılanlar görünür.
   Yüklenen fotoğraflar Supabase'deki herkese açık "site" klasöründe durur. */
window.SITE_IMAGES_DEFAULT = {
  hero: "assets/ipek-kapak.jpg",
  about: ["assets/ipek-yatay-2.jpg", "assets/ipek-yatay.jpg"]
};
window.SITE_IMAGES_MAX_ABOUT = 12;
// Kayıtlı yolu güvenli bir görsel adresine çevirir (geçersizse "")
window.siteImgUrl = function (p) {
  if (typeof p !== "string" || !p) return "";
  if (/^assets\/[\w.-]+\.(jpe?g|png|webp)$/i.test(p)) return p;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)) return p; // demo modu
  const base = (window.APP_CONFIG && window.APP_CONFIG.SUPABASE_URL || "").replace(/\/$/, "");
  if (base && /^[a-z]+\/[\w.-]+\.(jpe?g|png|webp)$/i.test(p)) return base + "/storage/v1/object/public/site/" + p;
  return "";
};
// Ayarları varsayılanlarla birleştirir → { hero, about[], heroCustom, aboutCustom }
window.resolveSiteImages = function (v) {
  const D = window.SITE_IMAGES_DEFAULT;
  v = v && typeof v === "object" ? v : {};
  const heroCustom = !!window.siteImgUrl(v.hero);
  const aboutCustom = Array.isArray(v.about);
  return {
    hero: heroCustom ? v.hero : D.hero,
    about: (aboutCustom ? v.about : D.about).filter(p => window.siteImgUrl(p)).slice(0, window.SITE_IMAGES_MAX_ABOUT),
    heroCustom, aboutCustom
  };
};
