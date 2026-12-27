# F5 Panel

Adisyo Patron'dan ürün satışlarını canlı çeken telefon uygulaması (PWA). Excel gerekmez; uygulama telefondan doğrudan Adisyo'ya bağlanır. Bilgisayarın açık olması gerekmez.

Adres: **https://bahce-netizen.github.io/f5-panel/** (GitHub Pages, depo: github.com/bahce-netizen/f5-panel). Depoda satış verisi yoktur, yalnızca kod ve ürün eşleştirme tablosu vardır.

## Dosyalar

- `index.html`: arayüz ve stil
- `app.js`: Adisyo girişi, veri çekme ve hesaplama (Excel'deki ÜRÜN ÇIKIŞ RAPORU ile aynı mantık)
- `mapping.json`: ürün eşleştirme tablosu (Excel'lerin EŞLEŞTİRME sayfasından üretilir)
- `sw.js`: uygulama dosyalarını telefonda önbelleğe alır
- `manifest.webmanifest`, `icons/`: ana ekrana ekleme bilgileri
- `yayinla.ps1`: dosyaları GitHub'a yükler

## Kullanım

1. İlk açılışta Adisyo Patron kullanıcı adı ve şifresiyle giriş yapın. "Beni hatırla" açıksa bilgiler sadece telefonda saklanır ve oturum bitince (7 günde bir) uygulama kendisi yeniden giriş yapar.
2. Üstten şube seçin (Tüm şubeler, F1 BURGER, FULL PİZZA, 777 Burger).
3. Dönem seçin:
   - **Anlık**: bugün 07:00'den şu ana kadar; dakikada bir kendiliğinden yenilenir, dünün aynı saatiyle karşılaştırılır.
   - **Günlük**: dün (‹ › ile önceki günler); önceki günle karşılaştırılır.
   - **Haftalık**: bu hafta Pazartesi 07:00'den itibaren; önceki haftanın aynı dönemiyle karşılaştırılır.
   - **Aylık**: bu ayın 1'i 07:00'den itibaren; önceki ayın aynı dönemiyle karşılaştırılır.
4. Alt sekmeler: Özet, Ürünler, Kanallar, Gruplar, Eşleşmeyen.

## Hesaplama

- Veri: Adisyo Patron `reporting/productbasedsales` (Patron'daki Ürün Satış Raporu ile aynı kaynak; Excel İndir'deki sütunların aynısı).
- Ürünler, Adisyo ürün adı ile eşleştirme tablosunun "Adisyo Ürün Adı" sütunu eşleştirilerek bulunur (büyük/küçük harf ve boşluk fark etmez).
- Burger çıkışı = Σ(toplam adet × Burger Çarpanı), Pizza çıkışı = Pizza grubunun toplam adedi (menü içi 0 TL pizzalar dahil). Dost / Trio / 4x4 menülerinin burger ve pizzaları Adisyo'dan 0 TL satır olarak gelip zaten sayıldığı için bu menülerin çarpanı 0'dır; çarpan verilirse iki kez sayılır (Kasım verisiyle doğrulandı: F1 BURGER'de 0 TL burger 331 = Dost 120×2 + Trio 17×3 + 4x4 9×4 + Combo 4). İçecek çıkışı = Σ(toplam adet × İçecek Çarpanı); içecek Özet'teki Ürün grupları listesinde gösterilir.
- Ücretli satış = birim fiyatı > 0, menü içi = birim fiyatı 0, toplam çıkış = hepsi. Ciro = satış tutarı toplamı.
- Kanallar: Trendyol by Uber Eats, DeliveryHero (Yemeksepeti), Getir by Uber Eats + Getir Yemek (Getir), Migros Yemek, Uber Eats (Trendyol + Getir) ortak; Paket, Gel Al ve diğerleri Diğer.
- Eşleşmeyen sekmesindeki ürün adları tabloya eklenmezse burger/içecek çıkışına sayılmaz.

## Gider

Alt menüdeki **Gider** (`gider.html`): e-Portal gelen e-faturaları ve elle girilen faturasız giderler (kira, maaş vb.), aylık kategori özeti ve önceki ayla karşılaştırma.

- Fatura verisi GitHub'a konmaz; cihazın tarayıcısında (localStorage) durur. Veri → Otomatik eşitleme'ye bağlantı kodu girilirse özel depo üzerinden cihazlar arasında eşitlenir. Bağlı değilse taşımak için Veri → Yedek al / Dosya yükle.
- Faturalar bilgisayarda e-Portal Gelen E-Faturalar sayfasında "e-Fatura indir" yer imiyle JSON olarak indirilir (yer imi Gider > Veri'de). Yer imi yalnızca listeyi okur.
- Tutarlar KDV hariç, iadeler eksi. Platform komisyonu ve "Gider değil" işaretliler işletme giderine sayılmaz. Bütün faturalar "Ortak" şubededir.

## Eşleştirme tablosunu güncelleme

Excel'deki EŞLEŞTİRME sayfası güncellenince `mapping.json` yeniden üretilip `yayinla.ps1` ile yüklenir; telefondaki uygulama bir sonraki açılışta yeni tabloyu alır.

## Telefona kurma

1. Telefonda Chrome ile adresi açın.
2. **⋮** menüsü → **Yükle ve kısayol oluştur** → **Yükle**.
3. Ana ekrandaki **F5 Panel** simgesiyle açın ve Adisyo ile giriş yapın.
