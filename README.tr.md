# English Coach — seni hatırlayan İngilizce koçu

Türkçe konuşanlar için yapay zekâ destekli bir İngilizce koçu. Normal bir sohbet bittiğinde her şey unutulur. Bu uygulama ise seni hatırlar: beceri bazında seviyelerini, aralıklı tekrarla planlanan kelime kartlarını, türüne göre etiketlenmiş her düzeltmeyi ve her seansta ne yaptığını saklar. Koç bunları her derste kullanır. Açıklamaları Türkçe yapar, alıştırmaları İngilizce yaptırır ve özellikle **senin** tekrar tekrar yaptığın hatalara odaklanır.

## Neler var?

- **Seviye tespiti:** 5 ya da 15 dakikalık uyarlanabilir test, sonuç her beceri için ayrı verilir.
- **Günlük ders:** Önce vakti gelen kelimelerin tekrarı, sonra kuralı örneklerden kendin bulursun, alıştırma yaparsın, en sonda kısa bir konuşma.
- **Konuşma pratiği:** Finans stajı mülakatı, banka şubesi, otel resepsiyonu, marinada yat karşılama, müşteri şikâyeti, BT destek gibi 12 gerçekçi senaryo.
- **Yazma kliniği:** Hatalar kodlarıyla işaretlenir, metni sen yeniden yazarsın, sonra 4 ölçütte puan alırsın. İstersen LanguageTool ikinci göz olarak devreye girer.
- **Dinleme ve dikte:** Metni gizli ses oynatıcıları ve mini hikâyeler.
- **Telaffuz:** CMUdict'ten IPA ve vurgu, yaklaşık Türkçe okunuş, minimal çiftler ve mikrofonla kontrol.
- **Kendi metnimden ders:** Bir iş ilanı, menü ya da e-posta yapıştırırsın. Uygulama metnin ne kadarının seviyenin üstünde olduğunu CEFR-J listesiyle ölçer.
- **Tekrar:** Kartlar FSRS algoritmasıyla tam unutmak üzereyken karşına çıkar.
- **İlerleme:** Seri, günlük etkinlik, son 14 günün hatalarının bir önceki 14 günle karşılaştırması, seviye geçmişi.
- **MCP sunucusu:** Aynı hafızaya Claude, Gemini CLI ya da başka bir MCP istemcisinden de ulaşabilirsin.

Uygulama bir PWA: telefonda aç, "Ana ekrana ekle" de, uygulama gibi çalışsın.

## Kurulum (Docker)

```bash
cp .env.example .env      # LLM_PROVIDER seç ve anahtarını gir (denemek için "mock" kalabilir)
docker compose up -d --build
# tarayıcıda http://localhost:8000
```

Ücretsiz ve yerelde çalışan bir model istersen: Ollama'yı kur, `ollama pull llama3.1` çalıştır, `.env` dosyasına `LLM_PROVIDER=openai` yaz.

Telefondan aynı Wi-Fi üzerinden bağlanacaksan `.env` dosyasında mutlaka bir `APP_TOKEN` belirle. Aynı anahtarı uygulamanın Ayarlar ekranına da gir.

## Hafıza nasıl çalışıyor?

Koç her cevabının sonuna senin görmediğin küçük bir JSON bloğu ekler: düzeltmeler, yeni kelimeler, seviye güncellemeleri ve seans özeti. Sunucu bu bloğu doğrulayıp veritabanına yazar. Bir sonraki derste koça şunlar verilir:
- en sık yaptığın hata türleri ve 14 günlük eğilimleri,
- bugün tekrar zamanı gelen kelimeler,
- son seansların özeti ve sana verilen görev.

Yedek almak için Ayarlar ekranındaki **Yedeği indir** düğmesini kullan. Oradan öğrenme günlüğünü CSV olarak da indirebilirsin.

Ayrıntılar, API ve MCP kurulumu için İngilizce [README](README.md) dosyasına bak.
