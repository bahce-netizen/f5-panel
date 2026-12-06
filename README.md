# F5 Panel

Adisyo "Ürün Satış Raporu" Excel dosyasından ürün çıkış istatistiklerini gösteren telefon uygulaması (PWA). Dosya tamamen telefonda okunur; sunucu, hesap veya veri gönderimi yok.

## Dosyalar

- `index.html`: arayüz ve stil
- `app.js`: Excel okuma ve hesaplama (Excel'deki ÜRÜN ÇIKIŞ RAPORU ile aynı mantık)
- `vendor/xlsx.mini.min.js`: SheetJS 0.20.3 (yerel kopya, internet gerekmez)
- `sw.js`: çevrimdışı önbellek ve "Paylaş → F5 Panel" desteği
- `manifest.webmanifest`, `icons/`: ana ekrana ekleme bilgileri

## Kullanım

1. **Dosya**: Excel'i seçin (OneDrive uygulaması veya Dosyalar). Son veri telefonda saklanır; uygulama açılınca hemen görünür.
2. **Yenile**: son seçilen dosyayı yeniden okur. Android'de tarayıcı dosyanın yalnızca seçildiği anki kopyasını verir; Excel değiştiyse **Dosya** ile yeniden seçin.
3. Uygulama ana ekrana kuruluysa OneDrive'da dosyaya uzun basıp **Paylaş → F5 Panel** de seçebilirsiniz.

## Hesaplama

- Ürünler, Excel'in ilk sayfasındaki ham satırların F sütunu (Ürün) ile EŞLEŞTİRME sayfasının A sütunu eşleştirilerek bulunur (büyük/küçük harf ve baştaki/sondaki boşluk fark etmez).
- Burger çıkışı = Σ(toplam adet × Burger Çarpanı), İçecek çıkışı = Σ(toplam adet × İçecek Çarpanı).
- Ücretli satış = birim fiyatı > 0 olan satırlar, menü içi = birim fiyatı 0 olan satırlar, toplam çıkış = hepsi.
- Ciro = Toplam Tutar sütunu toplamı.
- Kanallar: Trendyol by Uber Eats, DeliveryHero (Yemeksepeti), Getir by Uber Eats + Getir Yemek (Getir), Migros Yemek, Uber Eats (Trendyol + Getir) ortak; geri kalanı Diğer. Not: Excel raporu "Getir Yemek"i Diğer'e yazar, uygulama Getir'e yazar.
- EŞLEŞTİRME sayfası olmayan bir dosya (ör. Adisyo'dan yeni indirilen ham rapor) seçilirse son kayıtlı eşleştirme kullanılır.

Doğrulama (06.12.2026): aylık dosyada Burger 1.523, İçecek 735, ciro 1.583.029 ₺; yıllık dosyada Burger 16.375, İçecek 7.549, eşleşmeyen 3.151 adet. İkisi de Excel raporuyla aynı.

## Telefona kurma

Adres: **https://bahce-netizen.github.io/f5-panel/** (GitHub Pages, depo: github.com/bahce-netizen/f5-panel). Depoda satış verisi yoktur, yalnızca kod vardır.

1. Telefonda Chrome ile yukarıdaki adresi açın.
2. Sağ üstteki **⋮** menüsü → **Ana ekrana ekle** (veya **Uygulamayı yükle**) → **Yükle**.
3. Ana ekrandaki **F5 Panel** simgesiyle açın, **Dosya** ile Excel'i seçin.

claude.ai bağlantısı ile açılan sürüm tarayıcıda çalışır ama claude.ai çerçevesi service worker'a izin vermediği için çevrimdışı açılma ve Paylaş menüsü orada çalışmaz.

## Güncelleme

Dosyalar değişince `C:\Users\akdem\AppData\Local\Temp\claude\...\push.ps1` benzeri bir betikle GitHub CLI (`D:\claude\tools\gh`) üzerinden depoya yeniden yüklenir; telefondaki uygulama bir sonraki açılışta yeni sürümü alır.

## Bilgisayarda deneme

Herhangi bir yerel sunucu ile `index.html` açılabilir (dosyayı doğrudan çift tıklayarak açmak service worker'ı çalıştırmaz).
