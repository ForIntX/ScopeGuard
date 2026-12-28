# ScopeGuard sayfa doğrulaması

Tarih: 28 Aralık 2026.

## Teslim edilen sayfalar

| Sayfa | Kapsam |
|---|---|
| Giriş ve kayıt | İlk admin hesabı, giriş ve oturum kontrolü. |
| Ana Panel | Proje skorları, son etkinlikler ve sprint grafiği. |
| Projeler | Proje seçimi, oluşturma, düzenleme ve silme. |
| Depolar ve depo detayı | GitHub veya GitLab seçimi, alt grup yolu, eşitleme, kod analizi ve iş geçmişi. |
| Pull Request'ler | PR ve merge request filtreleri, açıklama ve sağlayıcı bağlantısı. |
| Issues | Manuel görevler, depo görevleri, Jira eşitlemesi, sprint atama ve onaylı silme. |
| Sprint Analizi ve sprint detayı | Hedef, tarih, görevler, puan bileşenleri, LLM sağlayıcısı veya deterministik analiz, uyarılar ve silme. |
| Bulgular | Filtreler, dosya ve satır bilgisi, öneriler ve inceleme durumu. |
| Raporlar | PDF oluşturma, indirme ve onaylı silme. |
| Ayarlar | Bağlantı kontrolü, roller, proje üyeliği, GitHub, GitLab, Jira ve webhook ayarları. |

## Sonuçlar

| Kontrol | Sonuç |
|---|---|
| Backend pytest | İzole PostgreSQL 16 üzerinde **56 geçti, 0 atlandı, 0 başarısız** (1 Starlette `httpx` deprecation uyarısı). |
| Alembic | `alembic upgrade head` ve `alembic check` temiz (yeni migration gerekmiyor). |
| Backend lint | Ruff: `All checks passed!`. |
| Frontend birim testleri | Vitest ile **9 geçti, 0 başarısız** (sağlayıcı seçimi, GitLab alt grup gönderimi ve entegrasyon kartları dahil). |
| Üretim derlemesi | TypeScript (`tsc -b`) ve Vite production build başarılı. |
| Tarayıcı E2E | Playwright (Google Chrome) ile **4 geçti, 0 başarısız** (masaüstü gezinme, mobil menü/Escape, DB kesintisi ve toparlanma, proje/depo oluşturma). |
| Webhook | GitHub HMAC-SHA256 imzası, GitLab tokenı, hatalı istekler ve yinelenen iş kontrolü test edildi. |
| Sprint | Jira anahtarları, LLM yanıt doğrulaması ve deterministik yedek hesaplama test edildi. |
| Demo | `DEMO_MODE` başlangıç kontrolü, `scripts/seed_demo.py` ile ortak servisin tekrar çalıştırılması ve PDF kaydı test edildi. |

## Ortam ve sınırlamalar

[DELETE uçları](api.md#silme) görev, sprint, rapor ve proje üyeliği için PostgreSQL üzerinde doğrulandı. Sprint silinince görevler korunur, ilişkili raporlar ve analizler silinir.

Dış sağlayıcı yanıtları testlerde taklit edildi. Canlı GitLab, Jira ve LLM hesaplarıyla bağlantı, dışarıdan webhook teslimi ve Docker Compose servis başlangıcı (Docker daemon bu ortamda kapalı olduğu için) bu aşamada doğrulanmadı.
