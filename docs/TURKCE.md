# Handestro 15.1.0 · Hızlı başlangıç

**[Windows x64 için indir (ZIP)](https://github.com/Ulises647/Handestro/releases/download/v15.1.0/Handestro-v15.1.0-Windows-x64.zip)** · [SHA256SUMS.txt](https://github.com/Ulises647/Handestro/releases/download/v15.1.0/SHA256SUMS.txt)

Paket imzasız olduğu için Windows SmartScreen açılışta uyarı gösterebilir. Bilgisayarında Microsoft Edge veya Google Chrome kurulu olmalı. Kamera modelleri ve belge okuyucuları pakete dahildir. GitHub’daki **Code → Download ZIP** ve **Source code** bağlantıları yalnızca kaynak kodunu içerir.

1. Eski sürüm açıksa **F10** ile kapat. Yukarıdaki Windows ZIP’inin tamamını yeni bir klasöre çıkar. **Handestro.exe** dosyasını normal kullanıcı olarak çalıştır.
2. İlk açılış İngilizcedir. Sağ üstteki sekiz dil arasından **Türkçe** seç. [Güncel kaynak koddan derlenen uygulamada](BUILDING.md) Masaüstü, Sunum, 3B Sunumlar, 3B Stüdyo, Eğitim ve Öğrenme de Türkçe açılır. Diğer dil seçimlerinde bu ekranlar İngilizce açılır. v15.1.0 indirme paketindeki 3B araçları, Eğitim ve Öğrenme hâlâ Türkçedir. İlk üç slaytta kamerayı açmadan düğmeleri ve ok tuşlarını dene.
3. **Dosya aç** ile HTML, HTM, PDF, PPTX, DOCX veya DOC seç. Dosyayı sürükleyip bırakabilirsin. **Etkileşimli HTML** yalnızca güvendiğin, kodu ve görselleri kendi içinde bulunan HTML sunumları içindir. Geçişler sunumun desteklediği tuş ve düğmelere bağlıdır.
4. **Hareket rehberi** ile her modun hareketlerini gör. **Kamerayı başlat** kamerayı başlatır. F8 belge kamerasını kapatır, klasik modda kontrolü durdurur. F10 Windows’ta uygulamayı kapatır.
5. Üstteki düğmelerden çalışma modunu seç. Klasik panelde **Belgelere dön** ile ana ekrana gelirsin. Panel değiştirince açık belge kapanır. **F5** ile yenilediğinde uygulama açık kalır. Kamera ve dış kontrol durur. Belgeni tekrar açman gerekir. Bu sürüm mikrofon kullanmaz.

<details>
<summary>İndirdiğim dosyayı nasıl doğrularım?</summary>

Yukarıdaki **SHA256SUMS.txt** dosyasını ayrı olarak indir. ZIP’in bulunduğu klasörde PowerShell’i açıp şu komutu çalıştır.

```powershell
Get-FileHash .\Handestro-v15.1.0-Windows-x64.zip -Algorithm SHA256
```

Sonucu indirdiğin listedeki ZIP satırıyla karşılaştır. Değerler farklıysa programı çalıştırma ve paketi yeniden indir. ZIP’in içindeki ikinci `SHA256SUMS.txt` dosyası ise `Handestro.exe` dahil klasöre çıkardığın dosyaların doğrulama değerlerini içerir.

</details>

İsteğe bağlı WebView2 panelini kendin derlediysen ve doğrudan tarayıcıda açmak istersen uygulamanın klasöründe PowerShell’den `.\Handestro.exe --browser` komutunu çalıştır.

## USB kamera seçimi

1. Belgeler ekranında **Kamerayı başlat** düğmesinin üstündeki listeyi aç. USB kameranı seç ve kamerayı başlat. Listeyi sağındaki dairesel okla yenileyebilirsin.
2. Aygıt adları görünmüyorsa **Kamerayı başlat** ile izin verip listeyi yenile. Kamera çalışırken de aygıtı değiştirebilirsin. Bağlantı kesilirse yeniden bağla, listeyi yenile ve kamerayı başlat.
3. Klasik araçlarda **Ayarlar → Kamera → Yenile → Kaydet** yolunu kullan. Aygıt değişince hareket alanı sıfırlanır. Eğitim menüsündeki **Kamera türü** alanı yalnızca rapora bilgi ekler.

Kamera başka bir uygulamada açıksa o uygulamayı kapat. Gerekirse tarayıcı iznini ve Windows kamera gizliliği ayarlarını kontrol et. Seçim, aynı tarayıcı profilinde ve yerel adreste depolama izni varsa hatırlanır.

El takibi dosyalarının eksik olduğu uyarısını alırsan Windows paketini yeniden indirip tamamını çıkar. Kaynak koddan derliyorsan önce `node scripts/setup.mjs` komutunu çalıştırıp programı yeniden derle. Yalnızca gövde takibi dosyaları eksikse Sunum ayarlarında **Sunumda gövde ve bilek takibi** seçeneğini kapatıp el takibiyle devam edebilirsin. İnternetsiz kurulum adımları [derleme rehberinde](BUILDING.md#prepare-the-assets).

## Sayfaya gitme ve metin okuma

Sayfa sayacına tıkla, istediğin numarayı yazıp **Enter** tuşuna bas. **Esc** ile vazgeçebilirsin. PDF sayfasındaki **Sayfa metni** bölümünü açarak metni ekran okuyucuyla dinleyebilirsin. Yalnızca görüntü içeren taramalarda metin bulunmayabilir.

## İleri ve geri

Kendi sağına ve soluna göre hareket et. İki yönü de aynı elle veya el değiştirerek kullanabilirsin. Parmaklarını rahatça açık tut. Avucun kameraya dönük kalmak zorunda değil.

- **İleri** için sağdan sola, **geri** için soldan sağa kaydır. Kolunu taşıyabilir, bileğini kısa bir tokat hareketi gibi çevirebilir veya avucun sabitken parmaklarını savurabilirsin.
- Hemen geri topladığın el ikinci bir komut göndermesin diye aynı elin ters yönünde belirgin bir bilek dönüşünde yaklaşık 1 saniye, normal kaydırmada 1,4 saniye koruma var. Arka arkaya komut vermek için arada elini kısaca indir. El kamerada kayboluyorsa biraz daha geniş ve yavaş kaydır.
- **Belgeler ve Sunum** modlarında başparmağı 0,4 saniye yukarı tutmak ileri, aşağı tutmak geri götürür. Tekrar için elini indir. Onaylı el hareketlerinde ayrı etkinleştirme adımı var.
- **Sunum** ile harici sunum penceresini öne al. Slayt modu sağ ve sol ok tuşlarını gönderir. İki açık avucunu birlikte yana da taşıyabilirsin.
- **Masaüstü** bölümünde İleri ve geri açıkken hareket etkin pencereye tarayıcının ileri veya geri komutunu gönderir. Sekmenin geçmişinde gidecek sayfa yoksa değişiklik olmaz. Başka bir sekmeye geçmez. Windows'a komut vermek için kontrolü ayrıca başlat.

## Diğer hareketler

- Belgelerde işaret parmağınla göster. V yapıp yukarı ya da aşağı hareket ettirerek kaydır. İki açık elini ayırınca yakınlaşır, yaklaştırınca uzaklaşır. Yakınlaştırılmış sayfayı baş ve işaret parmağını birleştirip taşı. Yüzdeye basınca yakınlaştırma sıfırlanır.
- **Etkileşimli HTML** içinde desteklenen bir düğmeyi göster, baş ve işaret parmağını birleştirip ayır. Uyumlu 3B modelleri döndürmek için birleşik tutup hareket ettir. Tam ekran 3B kontrolleri için **3B Sunumlar** bölümünü kullan.
- Masaüstünde tek elle imleç, sol ve sağ tık, çift tık, sürükleme ve V ile kaydırma var. İki el seçeneği ile yakınlaştırma, görev görünümü, pencere büyütme ve küçültme komutları da kullanılabilir.
- Normal belge ve klasik kontrol modlarında avucunu ortada 1,1 saniye tutarak duraklat veya devam et. Kamerayı kapatmak için sağ üstte 2,2 saniye tut. Onaylı el hareketlerinde kamerayı F8 ile kapatabilirsin.

## Masaüstü ayarları

- **Hareket alanını ayarla** düğmesine bas. Önce sol üst, sonra sağ alt köşeyi birer saniye sabit göster. Elin kaybolursa veya el değiştirirsen o köşeyi yeniden göster. **Esc** önceki alanı korur.
- **Ayarlar → Hareket alanı kayıtları** altında normal ve 2× alanları bir adla saklayabilirsin. Kamera değiştirince ayarları kaydet, kontrol duraklatılmışken ayarları tekrar açıp kaydı seç ve **Uygula** düğmesine bas. Bu kayıtlar profil dışa aktarımına dahil edilmez.
- Hareket rehberinde **Sabit tutarak tıkla** seçeneğini açarsan bekleme süresini 1,2, 1,8 veya 2,4 saniye olarak seçebilirsin.

## Eğitim

- Üstte **Eğitim** düğmesine bas. Örneğin 150 cm ve Harici USB seçebilir, hazır olduğunda **Kamerayı aç ve başla** diyebilirsin.
- Dokuz adımın ilk iki turunda beş komut ve dört doğal hareket gösterilir. Üçüncü tur sınamadır. TCN seçeneğini açarsan hareket örnekleri bu cihazda tutulabilir. Eğitimden sonra **Öğrenme** bölümünde model durumunu, örnekleri ve düzeltme seçeneklerini görebilirsin.
- Klasik paneldeki profil ve TCN, Belgeler ekranındaki bağımsız hareket denetiminden ayrıdır. Özel işaretler için Belgeler ekranında **Onaylı el hareketleri → Hareketleri kişiselleştir** yolunu kullan.
- İki denemenin sonuç JSON dosyalarını karşılaştırmak için paketteki **Kamera_Karsilastirma.html** (kaynak sürümünde **tools** klasöründe) dosyasını tarayıcıda aç.

## Onaylı el hareketleri

**Onaylı el hareketleri** açıkken normal kaydırma hareketleri durur. Tek elinle açık avucunu 0,85 saniye göster. Dört saniye içinde aşağıdaki pozlardan birini 0,55 saniye tut. Komuttan sonra elini en az çeyrek saniye kadrajdan çıkar.

| Poz | Komut |
| --- | --- |
| Başparmak yukarı | İleri |
| Başparmak aşağı | Geri |
| İşaret ve orta parmak V şeklinde | Yakınlaştır |
| Kapalı yumruk | Uzaklaştır |

**Hareketleri kişiselleştir** menüsünde komut seçip **Öğren** düğmesine bas. Benzersiz bir el pozunu yaklaşık bir saniye sabit tut. Açık avuç etkinleştirme için ayrıldı. **Hareketleri bu cihazda kaydet** işaretliyse sayısal şablonlar bu bilgisayarda saklanır. **Tümünü sıfırla** kişisel pozları siler. Bu araç komutları tanır. İşaret dilinde söylenenleri çeviremez. Doğal işaretleşme sırasında yanlış komut ihtimalini ortadan kaldırmak için kamerayı kapatabilirsin.

## Görüntüleme sınırları

Word belgesinde metin yeniden akar, eski DOC dosyalarında desteklenen ana metin okunur. PPTX okuyucusunda animasyonlar ve gömülü ses ya da videolar oynatılmaz. Yazı tipleri ve karmaşık şekiller farklı görünebilir. Normal HTML görünümünde betikler çalışmaz. Özgün sayfa yerleşimi önemliyse PDF kullan. Dosyalar kaynağında düzenlenmez. Gerçek ellerle ölçülmüş bir doğruluk oranı yok. Sonuçlar uzaklığa, ışığa ve donanıma bağlıdır. [Örnek gösterimde](demo.gif) uygulamaya yapay el konumları verildi.
