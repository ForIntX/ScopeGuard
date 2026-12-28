# ScopeGuard skorları

## Güvenlik ve kalite

Başlangıç 100. Aktif ve durumu `open` veya `accepted` olan bulgular için critical 25, high 15, medium 7, low 2, info 0 puan düşülür. Sonuç 0–100'e sınırlandırılır. `resolved`, `false_positive` ve son analizde artık aktif olmayan bulgular etkilemez.

Güvenlik skoruna yalnızca `security` kategorisi; kalite skoruna maintainability, performance, bug-risk ve code-smell kategorileri girer. Açık bulgu sayısı yalnızca aktif `open` kayıtlarını sayar; kabul edilmiş risk skor üzerinde etkisini sürdürür. Kod analizi yoksa skor ve bulgu sayısı `null` döner, arayüz `—` gösterir.

Skorlar tüm deponun güvenlik garantisi değildir. Kod analizi en fazla 20 dosya/100 KB sınırını uygular ve kapsamı sonuçta belirtir.

## Sprint uyumu

Geliştirme metnindeki ağırlıklar uygulanır:

```text
score = clamp(
  0.40 * task_completion_score
  + 0.30 * code_alignment_score
  + 0.20 * semantic_alignment_score
  + 10 - unplanned_work_penalty,
  0, 100
)
```

- **Tamamlama:** sprint'e atanmış tamamlanan görev sayısı / görev sayısı × 100.
- **Kod uyumu:** görevlerle eşleşen commit/PR sayısı / sprint tarih aralığındaki commit/PR sayısı × 100. Commit mesajında veya PR başlık/açıklamasında GitHub ve GitLab için `#42`, Jira için `PROJ-42` gibi bir referans geçmesi veya görev metniyle kelime Jaccard benzerliğinin en az 0,12 olması eşleşme sayılır.
- **Semantik uyum:** hedefteki anlamlı kelimelerin görev/commit/PR metinlerinde kapsanan oranı × 100. Türkçe/İngilizce temel stopword'ler ve üç karakterden kısa kelimeler çıkarılır. Bu yöntem mock modunda ve LLM değerlendirmesi alınamadığında kullanılır.
- **Kapsam dışı ceza:** eşleşmeyen commit/PR oranı × 10.

Sprint tarihi Europe/Istanbul gün sınırlarına göre uygulanır. Görev yoksa skor `null` olur ve görev ekleme açıklaması döner. Görev olup kod çıktısı yoksa kod uyumu 0 ve kapsam dışı ceza 0 olur. Bu durum açıklamada görünür; görev tamamlama tek başına tam uyum anlamına gelmez.

Formül bileşenleri, ağırlıklar, uyumlu/kapsam dışı çıktılar ve eksik görevler analiz sonucuyla saklanır. Ana Panel son kaydedilen sprint analizini gösterir; görevleri değiştirdikten sonra yeniden analiz gerekir. PDF üretimi güncel sprint analizini tekrar hesaplayarak snapshot oluşturur.

## Semantik değerlendirme ve veri güncelliği

`MOCK_LLM=false` ve geçerli sağlayıcı ayarlarıyla model, maskelenmiş ve kısaltılmış hedef, görev ve çıktı metinlerini değerlendirir. Yanıt 0–100 arasında `semantic_alignment_score` ve 1–2000 karakterlik `summary` içermelidir. Geçerli yanıtta yalnızca %20 ağırlıklı semantik bileşen değişir. Özet açıklamaya eklenir, `ai_generated=true` ve sağlayıcı adı kaydedilir. Yapılandırma eksikse veya iki deneme de başarısızsa deterministik sonuçla birlikte `warnings` döner.

Jira anahtarında büyük/küçük harf ayrımı yapılmaz. `[proj-42]` eşleşir, `PROJ-420` ve `XPROJ-42` doğrudan referans sayılmaz. GitLab merge request kayıtları PR olarak değerlendirilir.

Doğrulanmış webhook'lar depo verilerini eşitler. Jira eşitlemesi ayrıca başlatılır. Eşitlemeden veya görev silindikten sonra güncel skor için analizi yenileyin. Rapor veya üyelik silmek skoru yeniden hesaplamaz. Sprint silinince analiz geçmişi ve bağlı raporlar da silinir. [Silme uçları](api.md#silme) ve [demo verisi](../README.md#demo-verisi) ayrı açıklanmıştır. `DEMO_MODE` ve `scripts/seed_demo.py` ile hazırlanan örnek sprint aynı formülü deterministik modda kullanır.

## Doğrulama

Testler; boş sprint, tam uyum, düşük/yüksek bulgu cezaları, çözülen bulguların etkisizliği ve alt sınır 0 senaryolarını kapsar. Ağırlıklar açıkça `services/scoring.py` içinde tutulur.
