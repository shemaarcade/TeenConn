import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { AdOrderItem } from '../types';

let cachedAds: AdOrderItem[] | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 30_000;

export function invalidateSponsoredAdsCache() {
  cachedAds = null;
  cachedAt = 0;
}

export function useSponsoredAds() {
  const [ads, setAds] = useState<AdOrderItem[]>(() => cachedAds || []);

  useEffect(() => {
    const now = Date.now();
    if (cachedAds && now - cachedAt < CACHE_TTL_MS) {
      setAds(cachedAds);
      return;
    }
    let cancelled = false;
    apiFetch<{ ads: AdOrderItem[] }>('/api/ads/feed')
      .then((res) => {
        const list = res.ads || [];
        cachedAds = list;
        cachedAt = Date.now();
        if (!cancelled) setAds(list);
      })
      .catch(() => {
        if (!cancelled) setAds([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return ads;
}
