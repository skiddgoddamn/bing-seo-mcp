# bing-seo-mcp — дизайн

Дата: 2026-06-19
Статус: одобрен к реализации

## 1. Цель

MCP-сервер для полной работы с SEO в Bing через Bing Webmaster Tools API:
управление сайтами и верификация, отправка URL/контента на индексацию, карты
сайта, статистика трафика/запросов/обхода, исследование ключевых слов, блокировки.

Построен по образцу `f:\projects\metrika-mcp` (пакет `yandex-marketing-mcp`):
TypeScript + `@modelcontextprotocol/sdk`, транспорт stdio, сборка `tsc`, тесты
`node:test`. Архитектура файлов держится параллельно шаблону и `google-seo-mcp`.

## 2. Архитектура

```
bing-seo-mcp/
  src/
    index.ts        stdio-сервер, реестр инструментов, dispatch, защита READONLY/CONFIRM
    auth.ts         авторизация по API-ключу + инструменты авторизации
    config.ts       ~/.bing-seo-mcp/config.json
    log.ts          логирование в stderr (env-префикс B_)
    types.ts        ToolDef / Handler / text() — идентично шаблону
    api.ts          HTTP-клиент Bing Webmaster + requestWithRetry
    tools/
      webmaster.ts
  test/             dispatch + проверка apikey (моки fetch)
  README.md  .env.example  tsconfig.json  package.json
```

Механизм `dispatch()` повторяет шаблон:
- мутирующие операции по токенам в имени (`_add`, `_submit`, `_remove`, `_block`,
  `_verify`);
- `B_READONLY=true` блокирует мутации; `B_CONFIRM=true` требует `confirm=true`;
- `requestWithRetry` — экспоненциальная пауза на 429/5xx;
- ошибка авторизации → `authRequiredPayload` (подсказка задать apikey).

`package.json`: name `bing-seo-mcp`, bin `bing-seo-mcp`, type module,
engines node >= 20, dep `@modelcontextprotocol/sdk`, dev `typescript/tsx/@types/node`.

## 3. Авторизация (API-ключ)

Bing Webmaster Tools использует API-ключ, без OAuth.
- `b_set_apikey(apikey)` — сохраняет ключ; перед сохранением валидируется вызовом
  `GetUserSites`. Невалидный ключ не сохраняется.
- `b_auth_status` — задан ли ключ и валиден ли он.

Все вызовы: `https://ssl.bing.com/webmaster/api.svc/json/{Method}?apikey=<KEY>`.
GET для чтения, POST с JSON-телом для записи. Ключ берётся из config или
`BING_API_KEY`.

Где взять ключ: Bing Webmaster Tools → Settings → API access → API Key.

## 4. Инструменты (`webmaster.ts`, префикс `bing_`, плюс `b_*` для авторизации)

### Сайты и верификация
- `bing_sites_get` — `GetUserSites`
- `bing_site_add` — `AddSite`
- `bing_site_verify` — `VerifySite`
- `bing_site_roles` — `GetSiteRoles`

### Отправка на индексацию
- `bing_submit_url` — `SubmitUrl`
- `bing_submit_url_batch` — `SubmitUrlBatch` (пакетная отправка)
- `bing_submit_content` — `SubmitContent` (URL + HTML)
- `bing_url_quota` — `GetUrlSubmissionQuota` (дневная/месячная квота)

### Карты сайта
- `bing_sitemaps_get` — `GetFeeds`
- `bing_sitemap_submit` — `SubmitFeed`

### Статистика
- `bing_rank_traffic_stats` — `GetRankAndTrafficStats`
- `bing_query_stats` — `GetQueryStats`
- `bing_page_stats` — `GetPageStats`
- `bing_page_query_stats` — `GetPageQueryStats`
- `bing_crawl_stats` — `GetCrawlStats`
- `bing_crawl_issues` — `GetCrawlIssues`

### Ключевые слова
- `bing_keyword_get` — `GetKeyword`
- `bing_related_keywords` — `GetRelatedKeywords`

### Блокировки
- `bing_blocked_urls_get` — `GetBlockedUrls`
- `bing_block_url_add` — `AddBlockedUrl`
- `bing_block_url_remove` — `RemoveBlockedUrl`
- `bing_deep_link_block` — `AddDeepLinkBlock`

## 5. Обработка ошибок
- Ошибка Bing (`ErrorCode`/`Message` в теле) → читаемое сообщение.
- Невалидный/просроченный ключ → `AuthError` → `authRequiredPayload`
  (подсказка `b_set_apikey`).
- Для `SubmitUrlBatch` — аннотация частичного успеха по элементам пакета.

## 6. Тесты (node:test)
- маршрутизация `dispatch` по имени инструмента;
- `isMutating` + блокировка при `B_READONLY=true`;
- «требуется авторизация», когда нет apikey;
- happy-path: мок `GetUserSites` для валидации ключа (мок `fetch`).

## 7. Документация (README.md)
- Где включить API access и взять API Key в Bing Webmaster Tools.
- Пошагово: `b_set_apikey` → `bing_sites_get`.
- Таблица env-переменных (`B_READONLY`, `B_CONFIRM`, `BING_MCP_CONFIG_DIR`,
  `B_LOG_LEVEL`, `BING_API_KEY`).
- Сниппет конфигурации MCP-сервера для Claude.
- Лицензия MIT, автор `skiddgoddamn <zaytsv.business@mail.ru>`.

## 8. Вне рамок (YAGNI)
- Microsoft Clarity (нет публичного API создания счётчика).
- Bing Ads (отдельный крупный API — не нужен для SEO).
- Отдельный IndexNow-хелпер (отправка URL покрыта `bing_submit_url*`).
- Google — отдельный проект `google-seo-mcp`.
