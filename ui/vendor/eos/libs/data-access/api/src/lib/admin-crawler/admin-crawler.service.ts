import { apiFetchJson, type ApiContext } from '@yeos/data-access/shared';
import type {
  CrawlerDiscoverRequest,
  CrawlerDiscoverResponse,
  CrawlerIngestRequest,
  CrawlerIngestResponse,
} from './admin-crawler.schemas';
import {
  crawlerDiscoverRequestSchema,
  crawlerDiscoverResponseSchema,
  crawlerIngestRequestSchema,
  crawlerIngestResponseSchema,
} from './admin-crawler.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/admin/crawler`;

export async function discoverCrawlerLinks(
  payload: CrawlerDiscoverRequest,
  context?: ApiContext,
): Promise<CrawlerDiscoverResponse> {
  return apiFetchJson(
    `${baseUrl}/discover`,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: crawlerDiscoverRequestSchema,
      schema: crawlerDiscoverResponseSchema,
    },
  );
}

export async function ingestCrawlerUrls(
  payload: CrawlerIngestRequest,
  context?: ApiContext,
): Promise<CrawlerIngestResponse> {
  return apiFetchJson(
    `${baseUrl}/ingest`,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: crawlerIngestRequestSchema,
      schema: crawlerIngestResponseSchema,
    },
  );
}
