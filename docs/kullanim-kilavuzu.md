# ScopeGuard Kullanım Kılavuzu

**Sürüm tarihi: 28 Aralık 2026**

Bu kılavuz, ScopeGuard platformunun kurulumunu, yerel yapay zekâ (Ollama) entegrasyonunu, tüm web paneli ekranlarını ve sık karşılaşılan sorunların çözümlerini adım adım açıklar.

## 1. ScopeGuard nedir?

ScopeGuard, yazılım geliştirme ekiplerinin kod kalitesini, güvenliğini ve sprint hedeflerine uyumunu tek panelde analiz eden **yerel ve hibrit LLM destekli** bir denetim platformudur:

- **Kod incelemesi:** Kaynak dosyalarda güvenlik, bakım, performans, hata riski ve kod kokusu bulgularını tespit eder; önerilen düzeltme kodu (`corrected_code`) üretir.
- **Çoklu kaynak entegrasyonu:** GitHub, GitLab (alt gruplar dahil) ve Jira kayıtlarını tek çalışma alanında birleştirir; imzalı webhook desteği sunar.
- **Yerel yapay zekâ (Ollama):** API anahtarı ve bulut bağlantısı olmadan doğrudan kendi bilgisayarınızda (`qwen2.5-coder:3b`) çalışır. İsterseniz panelden tek kutucukla açıp kapatabilirsiniz.
- **Sprint sadakat analizi ve PDF raporlama:** Görev tamamlama, commit/PR uyumu, semantik uyum ve kapsam dışı iş cezasını ölçerek Türkçe PDF raporu üretir.

ScopeGuard uzak depolara yazma yapmaz; tüm düzenleme, durum değişikliği ve sprint atamaları kendi PostgreSQL veritabanında tutulur.

## 2. Hızlı Kurulum (Yerleşik Ollama Dahil)

### Yöntem A — Docker Compose (Önerilen)

`docker compose up --build` komutu **PostgreSQL + Ollama + otomatik model indirici (`ollama-init`) + FastAPI Backend + React Frontend** servislerini tek seferde başlatır.

```bash
python3 scripts/configure_env.py
docker compose up --build
```

NVIDIA GPU bulunan bilgisayarlarda GPU hızlandırmasını açmak için:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build
```

> **Model dosyası hakkında:** `qwen2.5-coder:3b` ağırlıkları (~1,9 GB) GitHub dosya boyutu sınırı (100 MB) nedeniyle Git deposuna gömülmez. İlk çalıştırmada `ollama-init` servisi modeli kalıcı `ollama_data` volume'üne otomatik indirir; sonraki açılışlarda tekrar indirme yapmaz.

### Yöntem B — Doğrudan Linux Kurulumu (Docker Olmadan)

```bash
python3 scripts/configure_env.py
./scripts/setup_local_llm.sh
./scripts/start_local.sh
```

- `scripts/setup_local_llm.sh`: Ollama'yı kullanıcı alanına (`~/.local`) kurar, her oturum açılışında otomatik başlaması için `systemd --user` servisi (`ollama.service`) oluşturur ve `qwen2.5-coder:3b` modelini indirir.
- `scripts/start_local.sh`: Ollama, kalıcı yerel PostgreSQL 16 (`~/.local/share/scopeguard/pgdata`, port `5433`), Alembic migration, FastAPI backend (`8000`) ve Vite frontend (`5173`) servislerini tek komutla başlatır.
- `scripts/stop_local.sh`: Backend, frontend ve PostgreSQL'i durdurur (`--all` ile Ollama'yı da durdurur).

### Erişim Adresleri

| Adres | Açıklama |
|---|---|
| `http://localhost:5173` | ScopeGuard Web Paneli |
| `http://localhost:8000/docs` | OpenAPI / Swagger API Dokümantasyonu |
| `http://localhost:8000/health/ready` | Backend ve PostgreSQL sağlık durumu |
| `http://127.0.0.1:11434` | Yerel Ollama API |

## 3. İlk Kullanım ve Roller

1. Tarayıcıda `http://localhost:5173` adresini açıp ilk hesabı oluşturun (ilk hesap otomatik **Admin** olur; sonraki hesaplar **Geliştirici** rolündedir).
2. **Projeler → Proje oluştur** ile çalışma projenizi açın ve sol üstteki **Aktif proje** seçicisinde doğru projeyi seçin.
3. Demo veriyle hemen denemek isterseniz `.env` içinde `DEMO_MODE=true` ayarlayın veya proje kökünde `.venv/bin/python scripts/seed_demo.py` çalıştırın.

| İşlem | Admin | Yönetici | Geliştirici |
|---|---|---|---|
| Proje / depo / sprint / görev oluşturma, düzenleme, silme | Evet | Evet (üye olduğu projede) | Hayır |
| Senkronizasyon, kod analizi, sprint analizi, bulgu inceleme | Evet | Evet | Evet |
| PDF rapor oluşturma / silme | Evet | Evet | Hayır (indirebilir) |
| GitHub / GitLab / Jira / Webhook ve Yerel LLM ayarları | Evet | Görüntüleme | Görüntüleme |
| Kullanıcı rolleri ve proje üyelik yönetimi | Evet | Üye çıkarma | Hayır |

## 4. Panel Sayfaları

### 4.1 Ana Panel
Aktif projenin **Güvenlik Skoru**, **Kod Kalitesi**, **Sprint Uyumu**, **Açık Bulgular** kartlarını, depo özetlerini, sprint ilerleme grafiğini, son Pull Request'leri ve son bulguları tek ekranda gösterir. Henüz analiz yapılmamış değerler `—` ile gösterilir.

### 4.2 Projeler ve Depolar
- **Projeler:** Oluşturma, ad/açıklama düzenleme ve onaylı silme.
- **Depolar:** **GitHub** veya **GitLab** sağlayıcısını seçerek depo ekleme. GitLab alt grupları için depo sahibine `grup/alt-grup`, depo adına yalnızca depo adını girin.
- **Depo Detayı:**
  - **Senkronize et:** Son 10 commit, en fazla 100 PR/MR ve 100 Issue alınır. Kapalı PR/Issue uçları (HTTP 404/410) senkronizasyonu durdurmaz; tokensız GitHub modunda kota dostu çağrı yapılır (dosya okumaları `raw.githubusercontent.com` üzerinden yürütülür).
  - **Analiz başlat:** En fazla 20 metin tabanlı kaynak dosyası (dosya başı ≤100 KB) commit SHA'sına sabitlenerek statik kurallar (Python AST/Ruff, JS/TS, C/C++, ortak güvenlik kontrolleri) ve etkin LLM ile incelenir.

### 4.3 Pull Request'ler ve Issues
- **Pull Request'ler:** GitHub PR ve GitLab MR kayıtlarını arama, durum/depo filtreleme ve kaynak bağlantısıyla görüntüleme.
- **Issues:** GitHub/GitLab görevleri, **Jira** görevleri (`PROJ-42` biçiminde) ve manuel görevler tek listede yer alır. Yönetici/admin görevleri sprint'e atayabilir, düzenleyebilir veya onaylı silebilir. Jira ayarlıysa **Jira'dan eşitle** düğmesi görünür.

### 4.4 Sprint Analizi
Sprint hedefi, tarih aralığı ve durum bilgisiyle sprint oluşturulur. **Uyumu analiz et** çalıştırıldığında aşağıdaki açık formül uygulanır:

`Skor = clamp(0.40 × Tamamlama + 0.30 × Kod Uyumu + 0.20 × Semantik Uyum + 10 − Kapsam Dışı Ceza, 0, 100)`

- **Semantik uyum:** Yerel Ollama veya yapılandırılmış LLM etkinse model değerlendirmesi kullanılır ve sonuçta `AI · ollama` (veya ilgili sağlayıcı) rozeti görünür. LLM kapalıysa veya erişilemezse deterministik kelime eşleştirme yedeği kullanılır ve uyarı gösterilir.
- Commit veya PR metninde `#issue_no` ya da Jira anahtarı (`PROJ-42`) geçmesi görev eşleştirmesini doğrular.

### 4.5 Bulgular ve Raporlar
- **Bulgular:** Önem (`Kritik/Yüksek/Orta/Düşük/Bilgi`), kategori (`Güvenlik/Bakım/Performans/Hata riski/Kod kokusu`), durum (`Açık/Kabul edildi/Çözüldü/Yanlış pozitif`) ve depo filtreleri. Bulgu detayında açıklama, öneri ve varsa `corrected_code` düzeltme örneği görünür.
- **Raporlar:** Sprint ve güvenlik/kalite anlık görüntüsünden Türkçe PDF rapor üretilir, kalıcı olarak veritabanında saklanır, indirilebilir ve onaylı silinebilir.

## 5. Ayarlar ve Yerel LLM'i Siteden Yönetme

**Ayarlar → Analiz sağlayıcısı** kartından (Admin hesabı ile) hiçbir sunucuyu yeniden başlatmadan proje bazlı yerel LLM ayarları yönetilebilir:

1. **Sağlayıcı** olarak **Ollama** veya **OpenAI uyumlu yerel sunucu** seçin (`API anahtarı` zorunlu değildir).
2. **Sunucu adresi** (`http://127.0.0.1:11434` veya Docker içinde `http://ollama:11434`) ve **Model adı** (`qwen2.5-coder:3b`) girin.
3. **`Bağlantıyı test et`** düğmesine basın. Kurulu modeller otomatik listelenir; tıklayarak seçebilirsiniz.
4. **`Yerel LLM'i etkinleştir`** kutusu değişikliği hemen kaydeder. Kapatıldığında backend `.env` varsayılanlarına döner; açıkken yerel sunucuya hiçbir bulut API anahtarı gönderilmez.

Aynı sayfada ayrıca **GitHub**, **GitLab**, **Jira** ve imzalı **Webhook** ayarları (Fernet ile şifreli saklanır, tarayıcıya geri gönderilmez), **Kullanıcılar ve roller** ve **Proje üyeleri** yönetimi bulunur.

## 6. Sık Karşılaşılan Sorunlar

| Sorun | Çözüm |
|---|---|
| GitHub anonim API kotası doldu (saatte 60 istek) | Hata metnindeki yenilenme saatini bekleyin veya Ayarlar'dan salt okuma GitHub tokenı ekleyin. |
| Yerel LLM `Bağlantıyı test et` ulaşılamadı diyor | `ollama serve` (veya `systemctl --user status ollama.service`) çalışıyor mu kontrol edin. Docker içinde adres `http://ollama:11434` olmalıdır. |
| İlk yerel LLM analizi yavaş sürdü | Model diskten GPU/RAM'e ilk kez yüklenirken birkaç saniye/dakika alabilir; sonraki çağrılar VRAM'den ~1–2 saniyede döner. |
| Ollama terminalde "dosya aç/oku" yapamıyor | Ollama yalnızca metin/JSON üreten yerel AI motorudur; dosya okuma işini ScopeGuard veya editör/CLI araçları yapar. |
| Sprint skoru `—` görünüyor | Sprint'e en az bir görev bağlayın ve `Uyumu analiz et` çalıştırın. |
| Veritabanına erişilemiyor | `./scripts/start_local.sh` veya `docker compose up -d --wait postgres` çalıştırın. |
