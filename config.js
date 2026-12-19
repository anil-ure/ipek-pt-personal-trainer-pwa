/* =========================================================
   İPEK PT — AYARLAR
   Sadece bu dosyayı düzenlemeniz yeterli.
   ========================================================= */
window.APP_CONFIG = {
  // Supabase bilgileri (KURULUM.md → Adım 3). Boş bırakılırsa site
  // "DEMO MODU"nda çalışır: örnek verilerle, sadece sizin tarayıcınızda.
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",

  // Antrenör bilgileri
  TRAINER_NAME: "İpek",
  BRAND: "İpek PT",
  // WhatsApp numarası (ülke kodu ile, başında + veya 0 olmadan)
  WHATSAPP: "905XXXXXXXXX",
  INSTAGRAM: "busra.ipekqx", // Instagram kullanıcı adı (boşsa gizlenir)

  // Telefonla kayıt olanlar için arka planda kullanılan sahte e-posta alan adı
  PHONE_EMAIL_DOMAIN: "telefon.ipekpt.app",

  // Uyarı eşikleri (antrenör paneli)
  ALERT_NO_LOGIN_DAYS: 4,
  ALERT_NO_MEASURE_DAYS: 10,
  DEFAULT_WATER_GOAL_ML: 3000
};
