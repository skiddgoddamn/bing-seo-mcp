import { bingCall } from "../api.js";
import { text } from "../types.js";
import type { ToolDef, Handler } from "../types.js";

const siteUrl = { type: "string", description: "Verified site URL, e.g. https://example.com" } as const;

export const webmasterTools: ToolDef[] = [
  { name: "bing_sites_get", description: "Bing: list all sites for the authenticated user.", inputSchema: { type: "object", properties: {} } },
  { name: "bing_site_add", description: "Bing: add a site to the account.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_site_verify", description: "Bing: trigger verification for a site (after placing the verification token).", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_site_roles", description: "Bing: get roles/owners of a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },

  { name: "bing_submit_url", description: "Bing: submit a single URL for indexing.", inputSchema: { type: "object", properties: { site_url: siteUrl, url: { type: "string", description: "URL to submit" } }, required: ["site_url", "url"] } },
  { name: "bing_submit_url_batch", description: "Bing: submit multiple URLs for indexing in one batch.", inputSchema: { type: "object", properties: { site_url: siteUrl, urls: { type: "array", items: { type: "string" }, description: "URLs to submit" } }, required: ["site_url", "urls"] } },
  { name: "bing_submit_content", description: "Bing: submit a URL together with its HTTP content (content submission API).", inputSchema: { type: "object", properties: { site_url: siteUrl, url: { type: "string" }, http_message: { type: "string", description: "Base64 of the full HTTP response (headers+body) per Bing spec" }, structured_data: { type: "string" }, dynamic_serving: { type: "integer", description: "0 none,1 desktop,2 mobile,3 AMP" } }, required: ["site_url", "url", "http_message"] } },
  { name: "bing_url_quota", description: "Bing: get daily/monthly URL submission quota for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },

  { name: "bing_sitemaps_get", description: "Bing: list submitted sitemaps/feeds for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_sitemap_submit", description: "Bing: submit a sitemap/feed URL for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl, feed_url: { type: "string", description: "Sitemap URL" } }, required: ["site_url", "feed_url"] } },

  { name: "bing_rank_traffic_stats", description: "Bing: get rank and traffic stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_query_stats", description: "Bing: get search query stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_page_stats", description: "Bing: get per-page traffic stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_page_query_stats", description: "Bing: get query stats for a specific page.", inputSchema: { type: "object", properties: { site_url: siteUrl, page: { type: "string", description: "Page URL" } }, required: ["site_url", "page"] } },
  { name: "bing_crawl_stats", description: "Bing: get crawl stats for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_crawl_issues", description: "Bing: get crawl issues (errors) for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },

  { name: "bing_keyword_get", description: "Bing: get impression/keyword data for an exact query.", inputSchema: { type: "object", properties: { q: { type: "string", description: "Keyword/query" }, country: { type: "string", description: "Country code, e.g. us, ru" }, language: { type: "string", description: "Language code, e.g. en-US, ru-RU" }, start_date: { type: "string", description: "YYYY-MM-DD" }, end_date: { type: "string", description: "YYYY-MM-DD" } }, required: ["q", "country", "language", "start_date", "end_date"] } },
  { name: "bing_related_keywords", description: "Bing: get related keywords for a query.", inputSchema: { type: "object", properties: { q: { type: "string" }, country: { type: "string" }, language: { type: "string" }, start_date: { type: "string" }, end_date: { type: "string" } }, required: ["q", "country", "language", "start_date", "end_date"] } },

  { name: "bing_blocked_urls_get", description: "Bing: list blocked URLs for a site.", inputSchema: { type: "object", properties: { site_url: siteUrl }, required: ["site_url"] } },
  { name: "bing_block_url_add", description: "Bing: block a URL or directory from Bing search.", inputSchema: { type: "object", properties: { site_url: siteUrl, blocked_url: { type: "string" }, entity_type: { type: "integer", description: "0 Page, 1 Directory" }, date: { type: "string", description: "Optional expiry date" } }, required: ["site_url", "blocked_url", "entity_type"] } },
  { name: "bing_block_url_remove", description: "Bing: remove a URL block.", inputSchema: { type: "object", properties: { site_url: siteUrl, blocked_url: { type: "string" }, entity_type: { type: "integer", description: "0 Page, 1 Directory" } }, required: ["site_url", "blocked_url", "entity_type"] } },
  { name: "bing_deep_link_block", description: "Bing: add a deep link block.", inputSchema: { type: "object", properties: { site_url: siteUrl, market: { type: "string" }, search_url: { type: "string" }, deep_link_url: { type: "string" } }, required: ["site_url", "market", "search_url", "deep_link_url"] } },
];

const get = (method: string, params: Record<string, unknown>): Handler => async (args, ctx) =>
  text(await bingCall(method, ctx, { httpMethod: "GET", params: mapParams(params, args) }));
const post = (method: string, mapBody: (a: Record<string, unknown>) => Record<string, unknown>): Handler => async (args, ctx) =>
  text(await bingCall(method, ctx, { httpMethod: "POST", body: mapBody(args) }));

function mapParams(spec: Record<string, unknown>, args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [apiKey, argKey] of Object.entries(spec)) {
    const v = args[String(argKey)];
    if (v !== undefined && v !== null) out[apiKey] = v;
  }
  return out;
}

export const webmasterHandlers: Record<string, Handler> = {
  bing_sites_get: get("GetUserSites", {}),
  bing_site_add: post("AddSite", (a) => ({ siteUrl: a.site_url })),
  bing_site_verify: post("VerifySite", (a) => ({ siteUrl: a.site_url })),
  bing_site_roles: get("GetSiteRoles", { siteUrl: "site_url" }),

  bing_submit_url: post("SubmitUrl", (a) => ({ siteUrl: a.site_url, url: a.url })),
  bing_submit_url_batch: post("SubmitUrlBatch", (a) => ({ siteUrl: a.site_url, urlList: a.urls })),
  bing_submit_content: post("SubmitContent", (a) => ({ siteUrl: a.site_url, url: a.url, httpMessage: a.http_message, structuredData: a.structured_data, dynamicServing: a.dynamic_serving })),
  bing_url_quota: get("GetUrlSubmissionQuota", { siteUrl: "site_url" }),

  bing_sitemaps_get: get("GetFeeds", { siteUrl: "site_url" }),
  bing_sitemap_submit: post("SubmitFeed", (a) => ({ siteUrl: a.site_url, feedUrl: a.feed_url })),

  bing_rank_traffic_stats: get("GetRankAndTrafficStats", { siteUrl: "site_url" }),
  bing_query_stats: get("GetQueryStats", { siteUrl: "site_url" }),
  bing_page_stats: get("GetPageStats", { siteUrl: "site_url" }),
  bing_page_query_stats: get("GetPageQueryStats", { siteUrl: "site_url", page: "page" }),
  bing_crawl_stats: get("GetCrawlStats", { siteUrl: "site_url" }),
  bing_crawl_issues: get("GetCrawlIssues", { siteUrl: "site_url" }),

  bing_keyword_get: get("GetKeyword", { q: "q", country: "country", language: "language", startDate: "start_date", endDate: "end_date" }),
  bing_related_keywords: get("GetRelatedKeywords", { q: "q", country: "country", language: "language", startDate: "start_date", endDate: "end_date" }),

  bing_blocked_urls_get: get("GetBlockedUrls", { siteUrl: "site_url" }),
  bing_block_url_add: post("AddBlockedUrl", (a) => ({ siteUrl: a.site_url, blockedUrl: a.blocked_url, entityType: a.entity_type, date: a.date })),
  bing_block_url_remove: post("RemoveBlockedUrl", (a) => ({ siteUrl: a.site_url, blockedUrl: a.blocked_url, entityType: a.entity_type })),
  bing_deep_link_block: post("AddDeepLinkBlock", (a) => ({ siteUrl: a.site_url, market: a.market, searchUrl: a.search_url, deepLinkUrl: a.deep_link_url })),
};
