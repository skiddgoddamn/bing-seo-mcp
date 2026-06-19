# bing-seo-mcp

A TypeScript stdio MCP server that exposes the full **Bing Webmaster Tools API** for SEO site management — URL submission, sitemaps, crawl/rank/query stats, keyword research, and URL blocking. Designed for use with Claude via the Model Context Protocol.

## Prerequisites

- Node.js >= 20
- A Bing Webmaster Tools account with at least one verified site

## Getting Your API Key

1. Sign in at [Bing Webmaster Tools](https://www.bing.com/webmasters/)
2. Go to **Settings** → **API access** → **API Key**
3. Copy the key — you'll set it via `b_set_apikey` or the `BING_API_KEY` env var

## Install & Build

```bash
npm install && npm run build
```

## Claude MCP Configuration

Add to your Claude MCP config (e.g. `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "bing-seo": { "command": "node", "args": ["F:/projects/bing-seo-mcp/build/index.js"], "env": { "BING_API_KEY": "" } }
  }
}
```

## Setup Flow

1. Start Claude with the MCP server connected
2. Call `b_set_apikey` with your Bing Webmaster API key — it validates the key against the live API before saving
3. Call `bing_sites_get` to list your verified sites
4. Use any tool below

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `BING_API_KEY` | — | Fallback API key (overridden by saved config) |
| `BING_MCP_CONFIG_DIR` | `~/.bing-seo-mcp` | Directory where `config.json` is stored |
| `B_READONLY` | `false` | Block all mutating tools (`_add`, `_submit`, `_remove`, `_block`, `_verify`) |
| `B_CONFIRM` | `false` | Require `confirm=true` on every mutating call |
| `B_LOG_LEVEL` | `INFO` | Log level: `DEBUG`, `INFO`, `WARNING`, `ERROR` |
| `B_LOG_BODIES` | `false` | Log full request/response bodies to stderr |
| `B_LOG_FILE` | — | Optional path to append log lines to a file (default: none, stderr only) |

> **Note:** `B_READONLY=true` blocks all tools whose name contains `_add`, `_submit`, `_remove`, `_block`, or `_verify`.

## Tool Reference

### Auth tools

| Tool | Description |
|---|---|
| `b_auth_status` | Show whether an API key is configured and valid |
| `b_set_apikey` | Save and validate the Bing Webmaster API key |

### Site management

| Tool | Description |
|---|---|
| `bing_sites_get` | List all sites for the authenticated user |
| `bing_site_add` | Add a site to the account |
| `bing_site_verify` | Trigger ownership verification for a site |
| `bing_site_roles` | Get roles/owners of a site |

### URL submission

| Tool | Description |
|---|---|
| `bing_submit_url` | Submit a single URL for indexing |
| `bing_submit_url_batch` | Submit multiple URLs in one batch |
| `bing_submit_content` | Submit a URL with its full HTTP content |
| `bing_url_quota` | Get daily/monthly URL submission quota |

### Sitemaps

| Tool | Description |
|---|---|
| `bing_sitemaps_get` | List submitted sitemaps/feeds for a site |
| `bing_sitemap_submit` | Submit a sitemap/feed URL |

### Stats & Analytics

| Tool | Description |
|---|---|
| `bing_rank_traffic_stats` | Rank and traffic stats for a site |
| `bing_query_stats` | Search query stats for a site |
| `bing_page_stats` | Per-page traffic stats |
| `bing_page_query_stats` | Query stats for a specific page |
| `bing_crawl_stats` | Crawl stats for a site |
| `bing_crawl_issues` | Crawl issues/errors for a site |

### Keywords

| Tool | Description |
|---|---|
| `bing_keyword_get` | Impression data for an exact keyword |
| `bing_related_keywords` | Related keywords for a query |

### URL blocking

| Tool | Description |
|---|---|
| `bing_blocked_urls_get` | List blocked URLs for a site |
| `bing_block_url_add` | Block a URL or directory from Bing search |
| `bing_block_url_remove` | Remove a URL block |
| `bing_deep_link_block` | Add a deep link block |

## License

MIT — skiddgoddamn <zaytsv.business@mail.ru>
