# ScopeGuard

**LLM Destekli Kod Denetimi ve Sprint Sadakat Analiz Platformu**

ScopeGuard; kaynak kod kalitesini, güvenlik risklerini ve sprint hedefleriyle geliştirme çıktılarının uyumunu tek çalışma alanında değerlendiren bir bitirme projesidir. FastAPI, PostgreSQL ve React kullanan tek backend'li bir monorepodur.

**Akademik teslim ve kullanım belgeleri:**
- **Final Raporu (İstanbul Nişantaşı Üniversitesi LEE formatı):** [PDF](docs/ScopeGuard_LEE_Final_Raporu.pdf) · [DOCX](docs/ScopeGuard_LEE_Final_Raporu.docx)
- **Proje Sunumu (LEE formatı, 16:9):** [PDF](docs/ScopeGuard_LEE_Sunumu.pdf) · [PPTX](docs/ScopeGuard_LEE_Sunumu.pptx)
- **Türkçe Kullanım Kılavuzu:** [Markdown](docs/kullanim-kilavuzu.md) · [PDF](docs/ScopeGuard_Kullanim_Kilavuzu.pdf)

## Çalışan sayfalar

| Sayfa | İşlevler |
|---|---|
| Giriş / kayıt | Argon2 parola hash'i, JWT oturumu, ilk hesap için admin kurulumu. Sonraki hesaplar geliştirici olarak açılır. |
| Projeler | Oluşturma, düzenleme, onayla silme ve aktif proje seçimi. |
| Depolar | GitHub veya GitLab depo bilgilerini ekleme, arama, kaldırma, detay, commit'ler ve işlem geçmişi. |
| Pull Request'ler | GitHub PR ve GitLab merge request kayıtları, filtreler, açıklama ve kaynak bağlantısı. |
| Issues | GitHub, GitLab, Jira ve manuel görevler, durum/atanan kişi düzenleme, sprint'e bağlama ve filtreleme. |
| Sprint Analizi | Sprint oluşturma/düzenleme, tarih/hedef, görev istatistikleri, açık formül ve uyum analizi. |
| Bulgular | Önem/kategori/depo/durum filtreleri, dosya/satır, öneri, açık/kabul/çözülmüş/yanlış pozitif durumları. |
| Raporlar | Gerçek backend PDF üretimi, kalıcı rapor listesi ve yetkilendirilmiş indirme. |
| Ayarlar | Şifreli GitHub, GitLab, Jira ve webhook ayarları, sağlayıcı durumu, admin kullanıcı rolleri, proje üyeleri ve bağlantı kontrolü. |
| Ana Panel | Seçilen projenin gerçek skorları, depoları, son PR/bulguları ve sprint grafiği. |

Varsayılan ayarlarda örnek veri eklenmez. Analiz yapılmamış skorlar `—` gösterilir. Formlar ve işlemler PostgreSQL'e bağlıdır; çalışma verileri frontend mock'larından üretilmez.

## Docker ile çalıştırma (yerleşik Ollama LLM dahil)

Docker Engine / Desktop ve Compose v2 çalışır durumda olmalıdır. İlk hazırlık için Python 3 yeterlidir; secret oluşturma betiği yalnızca standart kütüphaneyi kullanır:

```bash
python3 scripts/configure_env.py
docker compose up --build
```

NVIDIA GPU bulunan makinelerde Ollama'nın GPU kullanması için:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build
```

`docker compose up --build` komutu **PostgreSQL + Ollama + otomatik model indirme (`qwen2.5-coder:3b`) + Backend + Frontend** servislerini tek seferde ayağa kaldırır. 1,9 GB boyutundaki model ağırlıkları GitHub'ın 100 MB dosya sınırı nedeniyle Git deposunda tutulmaz; ilk açılışta `ollama-init` servisi tarafından kalıcı `ollama_data` volume'üne otomatik indirilir.

Yerel Linux kurulumda (Docker olmadan) tek komutla Ollama kurulumu ve otomatik başlatma:

```bash
./scripts/setup_local_llm.sh
./scripts/start_local.sh
```

Betik `.env` yoksa örnek dosyadan oluşturur; boş JWT ve entegrasyon şifreleme anahtarlarını rastgele üretir. **Mevcut değerleri değiştirmez ve anahtarları yazdırmaz.** Yerel örnek veritabanı parolasını yayınlama öncesinde uygun bir değere değiştirin.

| Adres | İşlev |
|---|---|
| http://localhost:5173 | ScopeGuard paneli |
| http://localhost:8000/docs | OpenAPI / Swagger |
| http://localhost:8000/health | Backend liveness |
| http://localhost:8000/health/ready | PostgreSQL readiness |
| http://127.0.0.1:11434 | Yerel Ollama LLM API |

İlk açılışta panelden hesabınızı oluşturun. İlk kullanıcı admin olur; bu işlem veritabanı kilidiyle seri hale getirilir. Ardından **Projeler → Proje oluştur → Depolar → Depo ekle** akışını kullanın. Özel depolar için Ayarlar'dan ilgili sağlayıcının tokenını kaydedin.

```bash
docker compose ps
docker compose logs backend
docker compose down
```

Veritabanı named volume içinde korunur. `.env` parolasını değiştirmek mevcut PostgreSQL rolünün parolasını otomatik değiştirmez. Entegrasyon şifreleme anahtarını koruyun; değiştirilirse kayıtlı tokenları yeniden girmeniz gerekir.

## Yerel geliştirme

Python 3.12+, Node 22.12+ ve PostgreSQL 16 gerekir. Proje kökünde:

```bash
python3 scripts/configure_env.py
docker compose up -d --wait postgres
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements-dev.lock
python -m pip install --no-deps -e backend
cd backend
alembic upgrade head
uvicorn app.main:create_app --factory --reload --host 127.0.0.1 --port 8000
```

Başka terminalde, proje kökünden:

```bash
cd frontend
npm ci
npm run dev
```

Global Node eskiyse sistem kurulumunu değiştirmeden proje kökünde ayrı Node kullanabilirsiniz:

```bash
npm install --prefix .tools --no-save node@22
export PATH="$PWD/.tools/node_modules/.bin:$PATH"
cd frontend
npm ci
npm run dev
```

Vite ve Nginx `/api`, `/health`, `/docs` ve `/openapi.json` isteklerini backend'e iletir. JWT tarayıcı sessionStorage'ında tutulur; çıkışta temizlenir. Yeni sekmede giriş gerekebilir.

## GitHub, GitLab ve analiz kullanımı

1. Depo eklerken sağlayıcıyı seçin. GitLab alt grupları için depo sahibine `grup/alt-grup`, depo adına yalnızca depo adını yazın.
2. Gerekiyorsa Ayarlar'dan token ekleyin. GitHub fine-grained token için yalnızca gerekli depolarda Contents, Issues ve Pull Requests salt okuma erişimi verin.
3. Depo detayında **Senkronize et**: son 10 commit, en fazla 100 PR ve 100 Issue alınır. Tekrarlanan senkronizasyon kayıtları çoğaltmaz.
4. **Analiz başlat**: programlama dili zorunluluğu yoktur; C/C++ dahil metin tabanlı kaynak dosyaları kabul edilir. Python için AST/Ruff, JS/TS ve C/C++ için basit kurallar; diğer diller için ortak güvenlik kontrolleri ve seçili LLM kullanılır. Aynı commit SHA'sına sabitlenmiş en fazla 20 dosya incelenir. Dosya sınırı 100 KB'dir; binary, dokümantasyon ve derleme çıktıları elenir. Bu, tüm diller için tam kapsamlı statik analiz garantisi değildir.
5. Bulguları inceleyip durumlarını değiştirin. Aynı kimlikle yeniden bulunan bulgunun inceleme durumu korunur; yeni commit yeni bulgu kimliği üretir. Sınırlı taramada incelenmeyen dosyaların önceki bulguları otomatik kapatılmaz.
6. Sprint oluşturun, Issues üzerinden görevleri atayın ve uyum analizini çalıştırın. Sonuç ve formül bileşenleri saklanır.
7. Sprint detayından veya Raporlar sayfasından PDF oluşturun ve indirin.

Uzak depoya yazma, PR birleştirme veya otomatik kod düzeltme yapılmaz. Issues düzenlemeleri ScopeGuard'da tutulur. Eşitlemede tekrar alınan durum, atanan kişi ve açıklama alanları uzak kaynakla güncellenir; sprint ataması korunur.

## Jira ve webhook kurulumu

1. Admin olarak **Ayarlar → Jira entegrasyonu** bölümüne sunucu adresini, e-postayı, API tokenını ve proje anahtarını girin. Yönetici veya admin, **Jira görevlerini eşitle** ya da **Issues → Jira'dan eşitle** ile son güncellenen en fazla 100 görevi alabilir. Commit veya PR metninde `PROJ-42` gibi bir anahtar kullanın.
2. **Webhook entegrasyonu** bölümünde 16–500 karakterlik ortak bir sır kaydedin. İlgili proje adresini depo sağlayıcısında dışarıdan erişilebilir HTTPS adresiyle tanımlayın. Yerel adresleri uzak sağlayıcılar doğrudan çağıramaz.
3. GitHub için JSON gövdesi ve HMAC-SHA256 imzasını, GitLab için aynı sırrı taşıyan `X-Gitlab-Token` başlığını kullanın. Push, PR/MR ve issue olayları kayıtlı depoyu eşitler. [Olaylar ve yanıtlar](docs/api.md#webhook-doğrulaması).

Yönetici ve admin görev, sprint, rapor ve proje üyeliği silebilir. Sprint silinince ilişkili analiz ve raporlar silinir, görevler sprint dışında kalır. Uzak görevler sonraki eşitlemede yeniden gelebilir. [DELETE uçları](docs/api.md#silme).

## Demo verisi

Yalnızca izole geliştirme ortamında `DEMO_MODE=true` ile backend'i başlatın veya migration uygulanmış veritabanında proje kökünden `.venv/bin/python scripts/seed_demo.py` çalıştırın. Betik bayraktan bağımsızdır. Proje varsa iki yöntem de işlemi atlar. Örnek proje, depo etkinlikleri, sprint, bulgular, düzeltme örnekleri ve PDF birlikte oluşturulur.

Kullanıcı yoksa `demo@scopeguard.local` (admin) ve `dev@scopeguard.local` (geliştirici) hesapları `ScopeGuardDemo2026!` parolasıyla açılır. Bayrağı kapatmak kayıtları silmez. Bu hesapları üretimde kullanmayın.

## LLM yapılandırması

Varsayılan `MOCK_LLM=true` dış LLM çağrısı yapmaz. Bu modda kod bulguları statik analizden, sprint semantik uyumu deterministik kelime karşılaştırmasından üretilir. Gerçek yapay zekâ çıktısı gibi sunulmaz.

### Projeye özel yerel LLM

Admin olarak projeyi seçin ve **Ayarlar → Analiz sağlayıcısı** bölümünü açın. Ollama veya OpenAI uyumlu yerel sunucuyu seçin. Backend’in erişebileceği güvenilir bir adres girin. **Bağlantıyı test et** ile sunucudaki modelleri listeleyin ve bir modele tıklayın. Test ayarları kaydetmez ve çıkarım yapmaz.

**Yerel LLM'i etkinleştir** kutusu değişikliği hemen kaydeder. Sonraki adres ve model değişiklikleri için **Kaydet** düğmesini kullanın. Ayarlar `INTEGRATION_ENCRYPTION_KEY` ile şifrelenir. Yeni kod analizleri, sprint analizleri ve raporlar yeniden başlatma gerekmeden proje ayarını kullanır. Yerel sunucuya bulut API anahtarı gönderilmez.

Kutuyu kapatınca kayıt korunur ve backend varsayılanlarına dönülür. Varsayılan sağlayıcı bir bulut servisi olabilir. [Yerel LLM API uçları](docs/api.md#projeye-özel-yerel-llm) üzerinden kaydı tamamen kaldırabilirsiniz.

### Yerel modeller için backend varsayılanları

Ollama sunucusu çalışırken ve model yüklüyken aşağıdaki ayarları kullanın. ScopeGuard doğrudan `/api/chat` ucunu çağırır ve API anahtarı göndermez.

```dotenv
MOCK_LLM=false
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5-coder:3b
LLM_TIMEOUT=120
```

OpenAI uyumlu yerel bir sunucu için adresi ve model adını sunucunuza göre düzenleyin. `LLM_PROVIDER=local` da aynı sağlayıcıyı seçer.

```dotenv
MOCK_LLM=false
LLM_PROVIDER=openai-compatible
OPENAI_BASE_URL=http://127.0.0.1:8080/v1
OPENAI_MODEL=qwen2.5-coder:3b
OPENAI_API_KEY=
LLM_TIMEOUT=120
```

`OPENAI_API_KEY` boşsa veya tanımlı değilse `Authorization` başlığı gönderilmez. Doluysa anahtar seçilen sunucuya Bearer olarak iletilir. Yerel sunucuya geçerken önceki sağlayıcının anahtarını temizleyin.

Docker'da `127.0.0.1` backend konteynerini gösterir. Model başka bir konteynerde veya ana makinede çalışıyorsa backend'in erişebildiği adresi kullanın. Ayarlar sayfasındaki rozetler yapılandırmayı gösterir, sunucu bağlantısını sınamaz.

### API anahtarı kullanan servisler

Gemini için `GEMINI_API_KEY` zorunludur.

```dotenv
MOCK_LLM=false
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-key
GEMINI_MODEL=gemini-2.5-flash
```

OpenAI servisinin kendi API adresi için geçerli bir anahtar girin.

```dotenv
MOCK_LLM=false
LLM_PROVIDER=openai-compatible
OPENAI_API_KEY=your-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

Model adları ayarlanabilir; kullandığınız sağlayıcının hesabınızda desteklediği modeli seçin. Kod 80 satırlık parçalara bölünür, bilinen secret kalıpları maskelenir ve analiz başına en fazla 20 LLM parçası gönderilir; önce her seçili dosyaya sıra verilir. Yanıt Pydantic ile doğrulanır; bir kez yeniden denenir, başarısızsa statik sonuçlar korunur ve uyarı kaydedilir. Sprint analizi ve PDF üretiminde model, maskelenmiş ve kısaltılmış hedef, görev ve commit/PR metinlerinden semantik uyumu (%20) değerlendirir. Yapılandırma eksikse veya iki deneme başarısızsa kelime karşılaştırması kullanılır ve uyarı gösterilir.

Sağlayıcı protokolleri [official OpenAI documentation](https://developers.openai.com/api/docs/guides/structured-outputs) ve [Gemini API reference](https://ai.google.dev/api/generate-content) esas alınarak uygulanmıştır. OpenAI-compatible adapter JSON mode kullanır; şema uyumluluğunu uygulamadaki Pydantic doğrulaması sağlar.

## Ortam ayarları

| Değişken | Kullanımı |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose PostgreSQL ayarları. Parola URL açısından güvenli harf/rakam/`-`/`_` içermelidir. |
| `POSTGRES_PORT` | Yerel PostgreSQL portu `5433`; konteyner içinde `5432`. |
| `DATABASE_URL` | Yerel backend/Alembic bağlantısı. Compose backend kendi `postgres` servis adresini kullanır. |
| `JWT_SECRET` | En az 32 karakter; hazırlık betiği rastgele üretir. |
| `INTEGRATION_ENCRYPTION_KEY` | Fernet anahtarı; entegrasyon bilgileri için hazırlık betiği üretir. |
| `CORS_ORIGINS` | JSON dizisi biçiminde izin verilen origin'ler. |
| `FRONTEND_PORT`, `BACKEND_PORT` | Compose yerel portları; `5173`, `8000`. |
| `VITE_PROXY_TARGET`, `VITE_API_BASE_URL` | Yerel proxy ve isteğe bağlı tarayıcı API adresi. `VITE_` değerlerine gizli bilgi koymayın. |
| `MOCK_LLM`, `LLM_PROVIDER` | Mock, Gemini, OpenAI uyumlu sunucu veya Ollama seçimi. |
| `LLM_TIMEOUT` | Gemini, OpenAI uyumlu sunucular ve Ollama için HTTP zaman aşımı, varsayılan 120 saniye. |
| `OLLAMA_BASE_URL` | Ollama sunucu adresi, varsayılan `http://127.0.0.1:11434`. |
| `OLLAMA_MODEL` | Ollama model adı, varsayılan `qwen2.5-coder:3b`. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini erişimi/modeli. |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | OpenAI uyumlu sunucunun adresi, modeli ve isteğe bağlı anahtarı. |
| `GITLAB_BASE_URL` | GitLab REST API kökü, varsayılan `https://gitlab.com/api/v4`. Paneldeki depo bağlantısı gitlab.com kullanır. |
| `DEMO_MODE` | Varsayılan `false`. `true` ise başlangıçta proje bulunmadığında demo verisi oluşturur. |

`.env` Git ve Docker build dışında tutulur. Entegrasyon sırları istemciye geri verilmez. Docker ortam değişkenleriyle anahtarlar backend'e geçer.

## Testler

```bash
source .venv/bin/activate
pytest -c backend/pyproject.toml tests/backend
ruff check --config backend/pyproject.toml backend/app backend/alembic tests/backend scripts
cd frontend
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Makinede Chrome kuruluysa `CHROME_PATH=/usr/bin/google-chrome npm run test:e2e` kullanılabilir. PostgreSQL entegrasyon testleri için migration uygulanmış ayrı test veritabanını `TEST_DATABASE_URL` ile belirtin. Test kayıtları transaction sonunda geri alınır; gerçek uygulama veritabanını kullanmayın.

## Başlatma sorunları

`Cannot connect to the Docker daemon` alırsanız Linux Docker Engine servisini başlatın:

```bash
sudo systemctl start docker
docker info
docker compose up -d --wait postgres
```

Docker Desktop için uygulamayı açıp `docker context use desktop-linux` seçin. `password authentication failed` durumunda önce `DATABASE_URL` ve `POSTGRES_PORT` değerlerinin 5433'ü gösterdiğini kontrol edin; 5432'de sistem PostgreSQL'i bulunabilir. Mevcut `.env` dosyasını örnekle ezmeyin.

Yeni backend bağımlılıkları veya ortam ayarları eklendiğinde yerel Uvicorn'u durdurup tekrar başlatın. Docker'da `docker compose up --build` kullanın. `JWT_SECRET ayarlanmalı` hatasında `python3 scripts/configure_env.py` çalıştırıp backend'i yeniden başlatın.

## Mimari ve belgeler

```text
backend/       FastAPI API'leri, modeller, servisler ve Alembic
frontend/      React sayfaları, ortak bileşenler ve arayüz testleri
docs/          Mimari, API, skorlar ve teslimat doğrulamaları
docker/        Dockerfile'lar ve Nginx proxy
tests/backend/ Birim, güvenlik ve PostgreSQL API testleri
scripts/       Yerel yapılandırma ve demo verisi
```

- [Mimari](docs/architecture.md)
- [API](docs/api.md)
- [Skorlar](docs/scoring.md)
- [Sayfa teslimatı ve test sonuçları](docs/pages-validation.md)
- [Faz 1 geçmiş doğrulaması](docs/phase-1-validation.md)

Sınırlar: GitLab kaynak taraması ilk 100 ağaç girdisiyle sınırlıdır. JS/TS statik analizleri basit kurallardır; tam bir güvenlik denetimi değildir. Analiz arka plan işleri tek FastAPI sürecinde çalışır, Celery/Redis yoktur. Mevcut akademik rapor ve poster korunmuştur.
