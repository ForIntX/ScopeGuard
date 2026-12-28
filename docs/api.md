# API

OpenAPI: `/openapi.json`, Swagger: `/docs`. İş API'leri `/api/v1` altındadır. Webhook uçları kendi doğrulamasını kullanır. Diğer korumalı uçlarda `Authorization: Bearer <access_token>` gerekir. Sağlık ve giriş/kayıt uçları public'tir.

| Uç | İşlev |
|---|---|
| `GET /health`, `GET /health/ready` | Backend / DB sağlık kontrolü; DB yoksa readiness 503. |
| `GET /api/v1/auth/status` | İlk hesap kurulumu gerekiyor mu? |
| `POST /api/v1/auth/register`, `POST /api/v1/auth/login` | JWT + public kullanıcı bilgileri; hash/parola dönmez. |
| `GET /api/v1/auth/me` | Aktif kullanıcının adı, rolü ve e-postası. |
| `GET/POST /api/v1/projects` | Görünür proje listesi / proje oluşturma. |
| `PUT/DELETE /api/v1/projects/{id}` | Proje düzenleme / silme. |
| `GET/POST /api/v1/projects/{id}/members` | Üyeler / üyelik ekleme. |
| `GET/POST /api/v1/repositories` | Proje depoları / depo ekleme. `provider` varsayılanı `github`, diğer seçenek `gitlab`. `owner` en fazla beş grup bileşeni ve 150 karakter kabul eder. |
| `GET/DELETE /api/v1/repositories/{id}` | Depo bilgileri, commit/PR/bulgu sayıları ve geçmiş / kaldırma. |
| `POST /api/v1/repositories/{id}/sync` | GitHub veya GitLab senkronizasyon işi; 202 + job. |
| `POST /api/v1/repositories/{id}/analyze` | Statik/LLM analiz işi; 202 + job. |
| `GET /api/v1/jobs/{id}` | pending/running/completed/failed durumu, güvenli hata ve sonuç. |
| `GET /api/v1/pull-requests` | Erişilebilir depoların PR kayıtları. |
| `GET/POST /api/v1/issues` | Görev listesi / manuel görev oluşturma. |
| `PUT /api/v1/issues/{id}` | Görev durumu, assignee ve sprint atamasını düzenleme. |
| `GET/POST /api/v1/sprints` | Sprint listesi / oluşturma. |
| `GET/PUT /api/v1/sprints/{id}` | Görevler + son analiz / sprint düzenleme. |
| `POST /api/v1/sprints/{id}/analyze` | Sprint skoru ve semantik değerlendirme. Sonuçta sağlayıcı (`provider`), AI kullanımı (`ai_generated`) ve varsa `warnings` yer alır. |
| `GET /api/v1/findings` | project_id, repository_id, severity, category, status filtreleri. |
| `GET/PATCH /api/v1/findings/{id}` | Açıklama/öneri / bulgu durumunu değiştirme. |
| `GET /api/v1/dashboard` | Seçili projenin gerçek metrikleri ve sprint grafiği. |
| `GET /api/v1/integrations` | `?project_id=UUID` ile entegrasyon durumları, LLM sağlayıcısı, Jira proje anahtarı ve sunucu adresi. Sırlar ve Jira e-postası dönmez. |
| `POST/DELETE /api/v1/integrations/github` | Tokenı şifreleyerek kaydetme / kaldırma. |
| `GET /api/v1/users`, `PATCH /api/v1/users/{id}` | Admin kullanıcı listesi / rol değişikliği. |
| `GET /api/v1/reports` | Kalıcı PDF raporlarının public metadata ve snapshot'ı. |
| `POST /api/v1/reports/sprint/{id}` | Sprint'in güncel verisinden PDF oluşturma. |
| `GET /api/v1/reports/{id}/download` | Yetkilendirilmiş PDF binary yanıtı. |

## Entegrasyonlar

Aşağıdaki yollar `/api/v1` altındadır. Yalnızca admin ayar kaydedebilir veya kaldırabilir. POST gövdesinde `project_id` ile birlikte şu alanları gönderin. Başarıda 201 ve ilgili yapılandırma durumu döner. DELETE için `?project_id=UUID` kullanın.

| POST / DELETE | Ek alanlar |
|---|---|
| `/integrations/github`, `/integrations/gitlab` | `token` |
| `/integrations/jira` | `base_url` (HTTP/HTTPS), `email`, `api_token`, `project_key` |
| `/integrations/webhook` | `secret` (16–500 karakter) |

`POST /integrations/jira/sync?project_id=UUID` yönetici ve admin için eşzamanlı çalışır. Başarıda 200 ile `{"synced":12,"project_key":"PROJ"}` biçiminde sonuç döner. Ayar yoksa 404, sağlayıcı hatasında 502 döner. Şifre çözülemezse durum sorgusunda Jira adresi ve proje anahtarı `null` olur.

## Projeye özel yerel LLM

`GET /api/v1/integrations?project_id=UUID` etkin `llm_provider` değerini ve `local_llm_enabled`, `local_llm_provider`, `local_llm_base_url`, `local_llm_model` alanlarını döndürür. Aşağıdaki işlemler admin yetkisi gerektirir.

| Uç | İşlev |
|---|---|
| `POST /api/v1/integrations/llm` | JSON gövdesinde `project_id`, `enabled` (varsayılan true), `provider` (ollama veya local), `base_url` ve `model` alır. Şifreli kayıttan sonra 200 ve yukarıdaki beş alanı döndürür. `enabled=false` sunucu varsayılanlarını etkinleştirir. |
| `POST /api/v1/integrations/llm/test` | Aynı gövdede `enabled` gönderilmez, `model` isteğe bağlıdır. Kaydetmeden Ollama için `/api/tags`, local için `/models` sorgulanır. Zaman aşımı 5 saniyedir. |
| `DELETE /api/v1/integrations/llm?project_id=UUID` | Proje ayarını kaldırır ve 204 döndürür. |

Test sonucu 200 ile `reachable`, `models` ve `model_available` alanlarını içerir. Model belirtilmezse dolu liste yeterlidir. Bağlantı veya yanıt hatasında `reachable=false`, boş liste ve güvenli bir `error` mesajı döner.

## Webhook doğrulaması

| POST | Doğrulama ve olaylar |
|---|---|
| `/api/v1/webhooks/github/{project_id}` | `X-Hub-Signature-256` değeri `sha256=` ve ham gövdenin proje sırrıyla hesaplanmış HMAC-SHA256 onaltılık özetidir. `X-GitHub-Event` için `push`, `pull_request`, `issues` desteklenir. `ping` için 200 ve `pong` döner. |
| `/api/v1/webhooks/gitlab/{project_id}` | `X-Gitlab-Token` proje sırrıyla eşleşmelidir. `X-Gitlab-Event` için `Push Hook`, `Merge Request Hook`, `Issue Hook` desteklenir. |

Sır yoksa 404, doğrulama başarısızsa 401, geçersiz JSON için 400 döner. Eşitleme kabul edilirse 202 ve `status=accepted`, `job_id` döner. Atlanan olaylarda 202 ile `status=ignored` ve `reason` alanında `unsupported_event`, `repository_not_found` veya `job_already_running` döner.

## Silme

Yönetici veya admin, erişebildiği projede aşağıdaki işlemleri yapabilir. Başarıda 204 döner.

| Uç | Etki |
|---|---|
| `DELETE /api/v1/issues/{id}` | Yerel görevi kaldırır. |
| `DELETE /api/v1/sprints/{id}` | Analizleri ve raporları siler, görevlerin sprint bağını kaldırır. |
| `DELETE /api/v1/reports/{id}` | PDF ve kayıtlı sonuç kopyasını siler. |
| `DELETE /api/v1/projects/{project_id}/members/{user_id}` | Hesabı koruyarak üyeliği kaldırır. |

Demo verisi için HTTP ucu yoktur. [Başlangıç ayarı ve betik](../README.md#demo-verisi) kullanılabilir.

## Yetkiler ve hata davranışı

- Admin tüm projeleri görür; manager/developer yalnızca üye oldukları projeleri görür. Oturum gerektiren her kaynak uç noktası kaynak düzeyinde proje kontrolü yapar; erişilemeyen kaynak 404 döner.
- Proje/depo/sprint/görev oluşturma-düzenleme manager/admin; kullanıcı rolü ve token yönetimi admin; atanmış proje bulgusu inceleme ve analiz başlatma tüm proje üyelerine açıktır.
- Kayıt API'si rol seçtirmez. İlk kullanıcı admin, diğerleri developer olur. Son admin'in rolü düşürülemez.
- Token 8 saat geçerlidir. 401 giriş/oturum hatası, 403 yetki hatası, 404 bulunamayan kaynak, 409 çakışma, 422 doğrulama hatasıdır.
- Silme uçları 204 döner. Elle başlatılan analiz/senkronizasyon aynı depo için devam eden iş varken 409 döner.
- GitHub, GitLab, Jira ve LLM ham hata gövdeleri/logları istemciye gönderilmez. PDF binary içeriği rapor listesi JSON'una eklenmez.

İstek/yanıt şemalarının tam ve çalışan sürümleri OpenAPI'de bulunur. Form doğrulaması Pydantic ile yapılır. Sprint'e başka projeden görev bağlanamaz.
