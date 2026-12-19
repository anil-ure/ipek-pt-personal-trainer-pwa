# İpek PT · Online Kişisel Antrenör Sitesi ve Uygulaması

Online koçluk yapan bir kişisel antrenör için hazırlanmış **tanıtım sitesi + telefona yüklenebilen web uygulaması (PWA)**. Danışanlar kendilerine özel antrenman ve diyet programlarını, mesajlarını, ölçümlerini, su ve öğün takiplerini tek yerden yönetir; antrenör tüm danışanlarını kendi panelinden izler, programları kişiye özel yazar ve ödeme gelince kilidini açar.

🔗 **Canlı site:** https://ipek-pt.busraipek.workers.dev
📱 **Uygulama:** https://ipek-pt.busraipek.workers.dev/app.html

> Canlı site gerçek kullanımdadır. Uygulamayı örnek verilerle denemek için aşağıdaki **Demo modu** bölümüne bakın.

![Ana sayfa](docs/onizleme-ana-sayfa.png)

<img src="docs/onizleme-antrenor-icerik.png" alt="Antrenör: danışana özel program" width="300">

## Özellikler

**Tanıtım sitesi (`index.html`)**
- Antrenör tanıtımı, önce/şimdi fotoğrafları, hizmetler (aylık ve tek seferlik fiyatlar)
- "3 hizmet al, 1 ay koçluk hediye" kampanyası, Zoom ile özel ders bölümü, ücretsiz ön görüşme
- Memnuniyet yorumları, SSS, WhatsApp ve Instagram ile iletişim
- Kapak ve "Hakkımda" fotoğrafları antrenör panelinden kod yazmadan değiştirilebilir

**Uygulama (`app.html`)**
- **Giriş / kayıt:** e-posta **veya** telefon numarası + şifre (yaş ve spor geçmişi ile)
- **Kişiye özel programlar:** her kategori (Kilo Verme, Kilo Alma, Ev, Salon, Diyet…) kilitli durur; antrenör her danışana ayrı antrenman ve diyet bölümleri yazar (metin, link, PDF, fotoğraf), ödeme gelince aylık ya da tek seferlik kilit açar, süre dolunca kendiliğinden kilitlenir
- **Mesajlaşma:** yazı, fotoğraf ve sesli mesaj
- **Gelişim takibi:** kilo, bel, kalça, göğüs, kol, bacak, yağ oranı ölçümleri ve grafikler
- **Beslenme ve su:** beslenme planı, öğün günlüğü ve antrenör yorumu, günlük su hedefi
- **Antrenör paneli:** danışan listesi, uyarılar (uzun süredir giriş yapmayan / ölçüm girmeyen), özel notlar, danışan memnuniyetleri, site görselleri
- **PWA:** telefona uygulama gibi yüklenir, çevrimdışı açılış

**Güvenlik**
- Tüm tablolarda Row Level Security: danışan sadece kendi verisini ve sadece kilidi açık programını görür (sunucu tarafında)
- Özel dosyalar gizli bucket'larda, kısa süreli imzalı bağlantılarla açılır; boyut ve tür sınırı var
- `_headers` ile sıkı Content-Security-Policy (satır içi JavaScript yok), XSS'e karşı tüm kullanıcı metni temizlenir
- Yetki korumaları: danışan kendini antrenör yapamaz, başkasının mesajını değiştiremez vb.

## Demo modu

`config.js` içindeki Supabase bilgileri boşken uygulama **demo modunda** örnek verilerle açılır (veriler sadece tarayıcınızda saklanır). Bu repodaki `config.js` bu yüzden boş bırakılmıştır.

| Rol | E-posta | Şifre |
|---|---|---|
| Antrenör | `ipek@demo.com` | `demo123` |
| Danışan | `ayse@demo.com` | `demo123` |

Giriş ekranındaki **"Antrenör olarak dene" / "Danışan olarak dene"** butonları da çalışır.

## Kullanılan teknolojiler
- HTML, CSS, JavaScript (framework ve build adımı yok)
- [Supabase](https://supabase.com): Auth, PostgreSQL, Storage, Row Level Security
- PWA: Web App Manifest + Service Worker
- Yayın: Cloudflare (statik dosyalar, `_headers` ile güvenlik başlıkları)
- Fontlar sunucuda barındırılır (dış CDN yok)

## Proje yapısı
```
index.html              Tanıtım sitesi
app.html                Uygulama (danışan + antrenör paneli)
config.js               Ayarlar (Supabase bilgileri boşsa demo modu)
_headers                Güvenlik başlıkları (CSP vb.)
sw.js, manifest.webmanifest   PWA
js/store.js             Veri katmanı (Supabase veya demo/localStorage)
js/app.js               Uygulama ekranları
js/landing.js           Tanıtım sitesi
js/defaults.js          Varsayılan hizmetler, fiyatlar, görseller
supabase/kurulum.sql                 Tablolar ve güvenlik kuralları
supabase/ek-site-gorselleri.sql      Site görselleri eklentisi
supabase/ek-kisiye-ozel-program.sql  Kişiye özel program eklentisi
KURULUM.md              Adım adım kurulum rehberi
```

## Kendi bilgisayarınızda çalıştırma
Klasörü indirip bir yerel sunucuyla açın (ör. `npx serve .` ya da `python -m http.server`) ve `http://localhost:...` adresine gidin. Gerçek veritabanıyla kurmak için [KURULUM.md](KURULUM.md) dosyasındaki adımları izleyin.

---

### English summary
A landing page + installable web app (PWA) for an online personal trainer. Clients get personalised workout and diet programs that unlock after payment (monthly or one-off, auto-locking on expiry), chat with the trainer (text, photo, voice), and track measurements with charts, meals and water intake. The trainer has a dashboard with client alerts, private notes, testimonials and a no-code editor for the site's photos. Built with vanilla HTML/CSS/JS and Supabase (Auth, Postgres, Storage, Row Level Security), served as static files on Cloudflare with a strict CSP. Runs in demo mode with sample data when no Supabase keys are set. **Live site:** https://ipek-pt.busraipek.workers.dev
