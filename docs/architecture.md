# ScopeGuard mimarisi

Tek FastAPI süreci, React paneli ve PostgreSQL kullanılır. İş API'leri `/api/v1` altında, frontend Nginx/Vite proxy üzerinden aynı origin'dedir. JWT oturumu, Argon2 parola hash'i ve proje üyeliği ile kaynak erişimi uygulanır.

```mermaid
flowchart LR
  UI[React sayfaları] --> API[FastAPI /api/v1]
  API --> DB[(PostgreSQL)]
  Hooks[GitHub / GitLab webhook] --> API
  API --> Jira[Jira REST API]
  Jira --> DB
  API --> Jobs[BackgroundTasks]
  Jobs --> Provider[RepositoryProvider / GitHub / GitLab]
  Provider --> Static[AST / Ruff / JS kuralları]
  Static --> LLM[Mock / Gemini / OpenAI-compatible]
  LLM --> DB
  DB --> Score[Sprint skor servisi]
  Score --> LLM
  Score --> PDF[ReportLab PDF]
  PDF --> API
```

## Modüller

- `api/auth`, `core/security`: ilk admin kurulumu, JWT ve rol kontrolü. Proje üyeliği `services/access` üzerinden denetlenir.
- `api/workspace`: proje/depo CRUD ve kullanıcı rolleri. UUID ve proje üyeliği ilişkileri PostgreSQL'de tutulur.
- `services/github`, `services/gitlab` ve `services/sync` aynı depo arayüzünü kullanır. GitLab alt grup yolu URL için kodlanır, merge request kayıtları PR biçimine çevrilir. GitLab API kökü `GITLAB_BASE_URL` ile seçilir. Değişmeyen SHA verilerinin önbelleği tokenlara göre ayrılır.
- `services/jira` en son güncellenen 100 görevi JQL ile alır, ADF açıklamalarını metne dönüştürür. Durum kategorileri `done → completed`, `indeterminate → in_progress`, diğerleri `open` olarak eşlenir.
- `api/webhooks` GitHub ham gövde imzasını (HMAC-SHA256) veya GitLab tokenını sabit zamanlı karşılaştırmayla doğrular. Proje, sağlayıcı ve depo yolu eşleşirse elle eşitlemeyle aynı kilitli iş oluşturma akışını kullanır.
- `services/static_analysis`: dil kısıtı olmadan kaynak kabulü; Python AST/Ruff, JS/TS ve temel C/C++ kalıp kuralları, diğer dillerde ortak güvenlik kontrolleri. Kaynak kod hiçbir zaman çalıştırılmaz; Ruff ayrı geçici dosyada ve shell kullanmadan çağrılır.
- `services/llm`, `analysis`: kaynak parçalama, bilinen secret maskeleme, JSON doğrulama/tek retry, static/mock fallback ve bulgu kalıcılığı.
- `api/resources`, `services/scoring`: görevler, sprintler, bulgu inceleme, grafik verileri ve açık skor formülü.
- `services/pdf`, `api/reports`: Türkçe font desteği, HTML/XML escape, skor/bulgu snapshot'ı ve yetkili PDF indirme.
- `frontend/src/pages`: her alan için ayrı liste, filtre, detay ve form. Ortak modal, geri bildirim, kart ve başlık bileşenleri kullanılır.

## Veri modeli

User, Project, ProjectMember, Repository, Commit, PullRequest, Sprint, SprintTask, SprintAnalysis, AnalysisJob, Finding, AIRecommendation, IntegrationConfig ve Report tabloları bulunur. Güvenlik ve kalite bulguları tekrar eden ayrı tablolar yerine kategorili ortak Finding şemasındadır; kod analizinin durumu ve sonuçları AnalysisJob içinde saklanır.

GitHub ve GitLab görevleri depo ve görev numarasıyla, Jira görevleri proje ve görev anahtarıyla bulunur. Jira kayıtlarında `repository_id` boştur. Eşitleme sprint atamasını korur ve uzak kaynağa yazmaz. Jira güncellemeleri proje satırı kilitlenerek yapılır. Rapor PDF'si bytea olarak, oluşturulduğu andaki sonuç JSON'u ile birlikte saklanır. Tokenlar Fernet ile şifrelenir; hiçbir public serializer şifreli tokenı dahi geri vermez.

## Arka plan yaşam döngüsü

Depo eşitleme veya kod analizi isteği önce pending işi kaydeder ve 202 döner. BackgroundTasks ayrı SQLAlchemy session ile running/completed/failed durumlarını kaydeder. Frontend iki saniyede bir durumu sorgular ve tamamlanınca ekran verisini yeniler. Aynı depoda eşzamanlı iki iş başlatılmaz.

Bu MVP tek backend süreci içindir. Celery/Redis eklenmemiştir. Önceki sunucu sürecinde kalmış pending/running işler, durum sorgulandığında veya aynı depoda yeni işlem başlatıldığında failed olarak işaretlenir. Açıklama kullanıcıya yeniden başlatmayı önerir; işlem otomatik devam ettirilmez.

## Kapsam ve güvenlik

GitHub ve GitLab kaynakları commit SHA'sına sabitlenir. En fazla 20 dosya, dosya başına 100 KB ve en fazla 20 LLM parçası kullanılır; sınırlı kapsam sonuçta belirtilir. Tüm depo tek prompt'a gönderilmez. Pydantic doğrulaması dış LLM şemasını denetler. Mock/deterministik içerik AI çıktısı gibi etiketlenmez.

`.env` takip dışıdır; script yalnızca boş JWT/Fernet değerlerini üretir. CORS origin'leri yapılandırılır. API anahtarları tarayıcıya dönmez. Jira yapılandırması ve webhook sırrı da Fernet ile şifrelenir.

## Sprint ve kayıt yaşam döngüsü

Sprint analizi ve rapor üretimi aynı skor servisini çağırır. Gerçek LLM seçilirse maskelenmiş ve kısaltılmış hedef, görev ve çıktı metinlerinden yalnızca semantik bileşeni ve özeti üretir. Geçersiz yanıt bir kez yeniden denenir. Başarısızlıkta deterministik skor ve uyarı saklanır. Kod önerilerindeki isteğe bağlı `corrected_code`, AIRecommendation kaydında tutulur.

[Silme uçları](api.md#silme) görev, sprint, rapor ve üyelik üzerinde proje yetkisini denetler. Sprint silindiğinde görevlerin `sprint_id` alanı boşalır, ilişkili analiz ve raporlar silinir. Üyeliği kaldırmak kullanıcı hesabını silmez.

`DEMO_MODE=true` başlangıçta, `scripts/seed_demo.py` ise elle çalıştırıldığında aynı `seed_demo_data` servisini çağırır. Servis mevcut proje varsa işlem yapmaz. Boş kurulumda hesapları, örnek verileri, deterministik sprint analizini ve PDF'yi tek işlemde kaydeder. Varsayılan değer `false` olur.
