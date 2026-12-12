'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js';

// ==========================================
// 0. Supabase クライアント初期化 & メディアURLヘルパー
// ==========================================
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = (supabaseUrl && supabaseAnonKey) ? createClient(supabaseUrl, supabaseAnonKey) : null;

const OFFICIAL_SHIBUYA_IMAGE_URL = 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=1200&auto=format&fit=crop';
const PIN_BLUE_COLOR = '#0284c7';
const MEDIA_BUCKET = 'wap-media';

// ユーザーネーム：.（ドット）、_（アンダースコア）、アルファベット（a-z, A-Z）のみ・上限30文字
const USERNAME_ALLOWED_REGEX = /^[a-zA-Z._]+$/;
const USERNAME_MAX_LEN = 30;
const USERNAME_CHANGE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const USERNAME_CHANGE_MAX_COUNT = 2;

function sanitizeUsernameInput(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[^a-zA-Z._]/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, USERNAME_MAX_LEN);
}

function validateUsernameFormat(candidate: string): { ok: boolean; reason: string } {
  const v = (candidate || '').trim().normalize('NFKC');
  if (!v || v.length < 2) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名は2文字以上で入力してください（空欄のままでは進めません）。',
    };
  }
  if (v.length > USERNAME_MAX_LEN) {
    return {
      ok: false,
      reason: `⚠️ ユーザー名は${USERNAME_MAX_LEN}文字以内で入力してください。`,
    };
  }
  if (!USERNAME_ALLOWED_REGEX.test(v)) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名はアルファベット（A-Z, a-z）・ドット（.）・アンダースコア（_）のみ使用できます。',
    };
  }
  if (v.startsWith('.') || v.endsWith('.')) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名の先頭または末尾にドット（.）は使えません。',
    };
  }
  if (v.includes('..')) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名にドット（.）を連続して使うことはできません。',
    };
  }
  return { ok: true, reason: '' };
}

function generateFriendCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = () =>
    Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `WAP-${part()}-${part()}`;
}

function normalizeFriendCode(raw: string): string {
  const cleaned = raw.trim().normalize('NFKC').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  const noHyphen = cleaned.replace(/-/g, '');
  if (noHyphen.startsWith('WAP') && noHyphen.length === 11) {
    return `WAP-${noHyphen.slice(3, 7)}-${noHyphen.slice(7, 11)}`;
  }
  return cleaned;
}

function parseFriendQrPayload(decodedText: string): {
  code: string;
  name: string;
  userId: string;
} {
  const trimmed = (decodedText || '').trim().normalize('NFKC');
  let rawCode = trimmed;
  let name = '';
  let userId = '';

  if (trimmed.startsWith('wap-friend://')) {
    const payload = trimmed.replace('wap-friend://', '').trim();
    const parts = payload.split('|');
    rawCode = parts[0] || '';
    name = parts[1] || '';
    userId = parts[2] || '';
  } else {
    const matchInText = trimmed.match(/WAP-[A-Z0-9]{4}-[A-Z0-9]{4}/i);
    if (matchInText) {
      rawCode = matchInText[0];
    }
  }

  return {
    code: normalizeFriendCode(rawCode),
    name: name.trim(),
    userId: userId.trim(),
  };
}

async function decodeQrFromImageFile(file: File): Promise<string> {
  const tryBarcodeDetectorOnSource = async (
    source: ImageBitmap | HTMLCanvasElement
  ): Promise<string | null> => {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
    try {
      const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
      const barcodes = await detector.detect(source);
      if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0].rawValue) {
        return String(barcodes[0].rawValue);
      }
    } catch {}
    return null;
  };

  const tryHtml5QrOnFile = async (targetFile: File): Promise<string | null> => {
    const tempId = `temp-file-scanner-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const tempDiv = document.createElement('div');
    tempDiv.id = tempId;
    tempDiv.style.display = 'none';
    document.body.appendChild(tempDiv);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const html5QrCode = new Html5Qrcode(tempId, false);
      const decodedText = await html5QrCode.scanFile(targetFile, false);
      try { html5QrCode.clear(); } catch {}
      return decodedText ? String(decodedText) : null;
    } catch {
      return null;
    } finally {
      if (tempDiv.parentNode) {
        tempDiv.parentNode.removeChild(tempDiv);
      }
    }
  };

  try {
    const bitmap = await createImageBitmap(file);
    const directDetector = await tryBarcodeDetectorOnSource(bitmap);
    if (directDetector) return directDetector;

    const scales = [1, 1.5, 2, 0.75];
    for (const scale of scales) {
      const margin = 56;
      const w = Math.max(160, Math.round(bitmap.width * scale));
      const h = Math.max(160, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w + margin * 2;
      canvas.height = h + margin * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, margin, margin, w, h);

      const detected = await tryBarcodeDetectorOnSource(canvas);
      if (detected) return detected;

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (blob) {
        const paddedFile = new File([blob], `qr-padded-${scale}.png`, { type: 'image/png' });
        const scanned = await tryHtml5QrOnFile(paddedFile);
        if (scanned) return scanned;
      }
    }
  } catch {}

  const fallbackResult = await tryHtml5QrOnFile(file);
  if (fallbackResult) return fallbackResult;
  throw new Error('QR code not detected');
}

function triggerDeviceBannerNotification(title: string, body: string, tag?: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    if (Notification.permission !== 'granted') return;
    const options: NotificationOptions = {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: tag || `wap-${Date.now()}`,
    };
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg && typeof reg.showNotification === 'function') {
            return reg.showNotification(title, options);
          }
          new Notification(title, options);
        })
        .catch(() => {
          try { new Notification(title, options); } catch {}
        });
    } else {
      new Notification(title, options);
    }
  } catch {}
}

function createCustomSpotPlaceholder(label = 'WAP', isVideo = false): string {
  const safeLabel = (label || 'WAP').slice(0, 8).replace(/[<>&"']/g, '');
  const badge = isVideo ? '▶ VIDEO' : '📷 SPOT';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0%" stop-color="#0284c7"/>
<stop offset="100%" stop-color="#0369a1"/>
</linearGradient>
</defs>
<rect width="320" height="320" fill="url(#g)"/>
<circle cx="160" cy="135" r="46" fill="rgba(255,255,255,0.18)"/>
<text x="160" y="144" fill="#ffffff" font-size="22" font-weight="900" font-family="sans-serif" text-anchor="middle">${badge}</text>
<text x="160" y="205" fill="#e0f2fe" font-size="18" font-weight="700" font-family="sans-serif" text-anchor="middle">${safeLabel}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function hasRealMediaOrValidSpot(spot: Spot): boolean {
  if (!spot) return false;
  const titleTrimmed = (spot.title || '').trim();
  if (titleTrimmed === '無題のスポット') return false;
  const firstMedia = spot.mediaList && spot.mediaList.length > 0 ? spot.mediaList[0] : undefined;
  const urls = [spot.fileUrl, spot.thumbUrl, firstMedia?.fileUrl, firstMedia?.thumbUrl].filter(
    (u): u is string => Boolean(u && u.trim())
  );
  if (urls.length === 0) return false;
  const allAreSvgPlaceholder = urls.every((u) => u.startsWith('data:image/svg+xml'));
  if (allAreSvgPlaceholder) return false;
  return true;
}

// 動画サムネイルを確実に取得（thumbUrl優先 → firstMedia.thumbUrl → それ以外の画像URL）
function resolveSpotThumbnailSrc(spot: Spot): string {
  const firstMedia = spot.mediaList && spot.mediaList.length > 0 ? spot.mediaList[0] : undefined;
  const candidates = [
    spot.thumbUrl,
    firstMedia?.thumbUrl,
    spot.fileType === 'image' ? spot.fileUrl : undefined,
    firstMedia?.fileType === 'image' ? firstMedia.fileUrl : undefined,
    spot.fileUrl,
    firstMedia?.fileUrl,
  ];
  for (const cand of candidates) {
    if (cand && cand.trim() !== '' && !isBlobUrl(cand)) {
      return cand.trim();
    }
  }
  return createCustomSpotPlaceholder(spot.title || spot.cityName || 'WAP', spot.fileType === 'video');
}

function resolveMediaSrc(
  primary?: string,
  secondary?: string,
  fallbackLabel = 'WAP',
  isVideo = false
): string {
  if (primary && primary.trim() !== '') return primary.trim();
  if (secondary && secondary.trim() !== '') return secondary.trim();
  return createCustomSpotPlaceholder(fallbackLabel, isVideo);
}
// ==========================================
// 2. タイムライン動画専用プレイヤー
// ==========================================
const TimelineAutoVideo = ({
  src,
  fallbackThumb,
  spotTitle,
  isMuted,
  onToggleMute,
}: {
  src: string;
  fallbackThumb?: string;
  spotTitle?: string;
  isMuted: boolean;
  onToggleMute: () => void;
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  const safePoster = resolveMediaSrc(fallbackThumb, '', spotTitle || 'VIDEO', true);

  useEffect(() => {
    setVideoFailed(false);
  }, [src]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || videoFailed) return;

    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const attemptPlay = () => {
      if (!vid || videoFailed) return;
      vid.muted = isMuted;
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch(() => {
          setTimeout(() => {
            if (vid && !videoFailed) {
              vid.muted = true;
              vid.play().catch(() => {});
            }
          }, 350);
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
            attemptPlay();
            stallTimer = setTimeout(() => {
              if (vid && vid.readyState < 2) {
                try {
                  vid.load();
                  attemptPlay();
                } catch {}
              }
            }, 2500);
          } else {
            if (stallTimer) {
              clearTimeout(stallTimer);
              stallTimer = null;
            }
            vid.pause();
          }
        });
      },
      { threshold: [0.2, 0.45, 0.8] }
    );

    observer.observe(vid);
    return () => {
      if (stallTimer) clearTimeout(stallTimer);
      observer.disconnect();
      vid.pause();
    };
  }, [src, videoFailed, isMuted]);

  if (!isUsableVideoUrl(src) || videoFailed) {
    return (
      <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
        <img
          src={safePoster}
          alt={spotTitle || 'video thumbnail'}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spotTitle || 'VIDEO', true);
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
      <video
        ref={videoRef}
        src={src}
        poster={safePoster}
        autoPlay
        loop
        muted={isMuted}
        playsInline
        preload="metadata"
        onLoadedData={() => {
          if (videoRef.current) {
            videoRef.current.play().catch(() => {});
          }
        }}
        onStalled={() => {
          if (videoRef.current && videoRef.current.readyState < 2) {
            try {
              videoRef.current.load();
              videoRef.current.play().catch(() => {});
            } catch {}
          }
        }}
        onError={() => setVideoFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
      {/* 右上の⛶フルスクリーンボタン（right: 12px）と重ならないよう right: 104px に配置 */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMute();
        }}
        title={isMuted ? '音声をオンにする' : 'ミュートにする'}
        style={{
          position: 'absolute',
          top: '12px',
          right: '104px',
          zIndex: 25,
          background: 'rgba(15,23,42,0.78)',
          color: '#ffffff',
          border: '1px solid rgba(255,255,255,0.32)',
          borderRadius: '20px',
          padding: '6px 11px',
          fontSize: '11px',
          fontWeight: 'bold',
          cursor: 'pointer',
          backdropFilter: 'blur(6px)',
          touchAction: 'manipulation',
          whiteSpace: 'nowrap',
        }}
      >
        {isMuted ? '🔇 消音' : '🔊 ON'}
      </button>
    </div>
  );
};

// ==========================================
// 3. Leaflet コンポーネント
//   ・押したピンを大きく拡大（scale(1.42)）し、他のピンを半透明・縮小（opacity: 0.42; scale(0.82)）
//   ・選択したピンのみ高画質化（devicePixelRatio + imageSmoothingQuality='high'）
//   ・動画投稿もサムネイル画像を表示し、複数ピンは一覧モーダルへ誘導
// ==========================================
const LeafletMapComponent = ({
  spots,
  center,
  zoom,
  targetCenter,
  targetZoom,
  theme,
  userLang = 'ja',
  baseCountryCode = 'JP',
  currentSeason,
  isViewModeActive = false,
  focusedSpotId,
  onFocusSpot,
  isVisibleTab,
  onMapReady,
  onMoveEnd,
  onSelectSpot,
  onSelectCluster,
  onDoubleTap,
}: {
  spots: Spot[];
  center: [number, number];
  zoom: number;
  targetCenter: [number, number] | null;
  targetZoom: number | null;
  theme: MapThemeType;
  userLang?: string;
  baseCountryCode?: string;
  currentSeason?: SeasonKey;
  isViewModeActive?: boolean;
  focusedSpotId: string | null;
  onFocusSpot: (spotId: string | null) => void;
  isVisibleTab?: boolean;
  onMapReady?: () => void;
  onMoveEnd: (center: [number, number], zoom: number) => void;
  onSelectSpot: (s: Spot) => void;
  onSelectCluster: (groupSpots: Spot[]) => void;
  onDoubleTap: (lat: number, lon: number) => void;
}) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const tileLayerRef = useRef<any>(null);
  const labelLayerRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);
  const leafletLibRef = useRef<any>(null);
  const thumbCacheRef = useRef<Record<string, string>>({});
  const hqThumbCacheRef = useRef<Record<string, string>>({});
  const onMapReadyRef = useRef(onMapReady);
  const onMoveEndRef = useRef(onMoveEnd);
  const onSelectSpotRef = useRef(onSelectSpot);
  const onSelectClusterRef = useRef(onSelectCluster);
  const onDoubleTapRef = useRef(onDoubleTap);
  const onFocusSpotRef = useRef(onFocusSpot);
  const focusedSpotIdRef = useRef(focusedSpotId);

  onMapReadyRef.current = onMapReady;
  onMoveEndRef.current = onMoveEnd;
  onSelectSpotRef.current = onSelectSpot;
  onSelectClusterRef.current = onSelectCluster;
  onDoubleTapRef.current = onDoubleTap;
  onFocusSpotRef.current = onFocusSpot;
  focusedSpotIdRef.current = focusedSpotId;

  const [thumbCache, setThumbCache] = useState<Record<string, string>>({});
  const [hqThumbCache, setHqThumbCache] = useState<Record<string, string>>({});
  const [mapTick, setMapTick] = useState<number>(0);
  const [currentZoomForCluster, setCurrentZoomForCluster] = useState<number>(zoom);
  const bgColor = getMapContainerBgColor(theme);
  const tileConfig = useMemo(() => getLeafletTileConfig(theme), [theme]);

  thumbCacheRef.current = thumbCache;
  hqThumbCacheRef.current = hqThumbCache;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const cssId = 'leaflet-css-cdn';
    if (!document.getElementById(cssId)) {
      const link = document.createElement('link');
      link.id = cssId;
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
  }, []);

  useEffect(() => {
    const prioritySpots = spots.slice(0, 30);
    prioritySpots.forEach((spot) => {
      const fallbackSvg = createCustomSpotPlaceholder(spot.title || 'WAP', spot.fileType === 'video');
      const url = resolveSpotThumbnailSrc(spot);
      if (!url || thumbCacheRef.current[url]) return;

      if (url.startsWith('data:')) {
        setThumbCache((prev) => (prev[url] ? prev : { ...prev, [url]: url }));
        return;
      }

      let settled = false;
      const saveCache = (val: string) => {
        if (settled) return;
        settled = true;
        setThumbCache((prev) => (prev[url] ? prev : { ...prev, [url]: val }));
      };

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 56;
          canvas.height = 56;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, 56, 56);
            const dataUri = canvas.toDataURL('image/jpeg', 0.8);
            saveCache(dataUri);
            return;
          }
        } catch {}
        saveCache(url);
      };
      img.onerror = () => {
        const plainImg = new Image();
        plainImg.onload = () => saveCache(url);
        plainImg.onerror = () => saveCache(fallbackSvg);
        plainImg.src = url;
      };
      img.src = url;

      setTimeout(() => {
        if (!settled) {
          saveCache(url);
        }
      }, 1600);
    });
  }, [spots]);

  useEffect(() => {
    if (!focusedSpotId) return;
    const targetSpot = spots.find((s) => s.id === focusedSpotId);
    if (!targetSpot) return;

    const firstMedia = targetSpot.mediaList && targetSpot.mediaList.length > 0 ? targetSpot.mediaList[0] : undefined;
    const hqCandidate =
      (targetSpot.fileType === 'image' && isUsableImageUrl(targetSpot.fileUrl) && targetSpot.fileUrl) ||
      (firstMedia?.fileType === 'image' && isUsableImageUrl(firstMedia.fileUrl) && firstMedia.fileUrl) ||
      resolveSpotThumbnailSrc(targetSpot);

    if (!hqCandidate || hqThumbCacheRef.current[targetSpot.id]) return;

    if (hqCandidate.startsWith('data:')) {
      setHqThumbCache((prev) => ({ ...prev, [targetSpot.id]: hqCandidate }));
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const dpr = typeof window !== 'undefined' ? Math.min(3, Math.max(2, window.devicePixelRatio || 2)) : 2;
        const size = Math.round(96 * dpr);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          const iw = img.naturalWidth || img.width;
          const ih = img.naturalHeight || img.height;
          const side = Math.min(iw, ih);
          const sx = Math.max(0, (iw - side) / 2);
          const sy = Math.max(0, (ih - side) / 2);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          const hqDataUrl = canvas.toDataURL('image/jpeg', 0.96);
          setHqThumbCache((prev) => ({ ...prev, [targetSpot.id]: hqDataUrl }));
          return;
        }
      } catch {}
      setHqThumbCache((prev) => ({ ...prev, [targetSpot.id]: hqCandidate }));
    };
    img.onerror = () => {
      if (!cancelled) {
        setHqThumbCache((prev) => ({ ...prev, [targetSpot.id]: hqCandidate }));
      }
    };
    img.src = hqCandidate;

    return () => {
      cancelled = true;
    };
  }, [focusedSpotId, spots]);

  useEffect(() => {
    if (typeof window === 'undefined' || !mapRef.current) return;

    let isCancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let rafId: number | null = null;
    let notifiedReady = false;

    const notifyReadyOnce = () => {
      if (notifiedReady || isCancelled) return;
      notifiedReady = true;
      onMapReadyRef.current?.();
    };

    const safetyReadyTimer = setTimeout(() => {
      notifyReadyOnce();
    }, 500);

    const setupMap = async () => {
      try {
        const LModule = await import('leaflet');
        const L = LModule.default || LModule;
        if (isCancelled || !mapRef.current || mapInstanceRef.current) return;

        leafletLibRef.current = L;

        const map = L.map(mapRef.current, {
          center: [center[0], center[1]],
          zoom: zoom,
          minZoom: 3,
          maxZoom: 18,
          zoomControl: false,
          attributionControl: false,
          doubleClickZoom: false,
          preferCanvas: true,
          zoomSnap: 1,
          wheelPxPerZoomLevel: 90,
        });

        mapInstanceRef.current = map;

        const layer = L.tileLayer(tileConfig.url, {
          maxZoom: 19,
          keepBuffer: 4,
          updateWhenZooming: false,
          updateWhenIdle: true,
          updateInterval: 100,
        }).addTo(map);
        layer.once('load', () => {
          notifyReadyOnce();
        });
        tileLayerRef.current = layer;

        const labelGroup = L.layerGroup().addTo(map);
        labelLayerRef.current = labelGroup;

        const markerGroup = L.layerGroup().addTo(map);
        markerLayerRef.current = markerGroup;

        setMapTick((v) => v + 1);

        const syncViewportState = () => {
          if (rafId !== null) return;
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (!mapInstanceRef.current || isCancelled) return;
            const c = mapInstanceRef.current.getCenter();
            const z = mapInstanceRef.current.getZoom();
            setCurrentZoomForCluster(z);
            setMapTick((v) => v + 1);
            onMoveEndRef.current([c.lat, c.lng], z);
          });
        };

        map.on('zoomend', syncViewportState);
        map.on('moveend', syncViewportState);

        map.on('click', () => {
          if (focusedSpotIdRef.current) {
            onFocusSpotRef.current(null);
          }
        });

        map.on('dblclick', (e: any) => {
          if (e?.latlng) {
            onDoubleTapRef.current(e.latlng.lat, e.latlng.lng);
          }
        });

        if (typeof ResizeObserver !== 'undefined' && mapRef.current) {
          resizeObserver = new ResizeObserver(() => {
            if (mapInstanceRef.current) {
              mapInstanceRef.current.invalidateSize({ debounceMoveend: true });
            }
          });
          resizeObserver.observe(mapRef.current);
        }

        setTimeout(() => {
          if (!isCancelled && mapInstanceRef.current) {
            mapInstanceRef.current.invalidateSize();
            setMapTick((v) => v + 1);
            notifyReadyOnce();
          }
        }, 140);
      } catch {
        notifyReadyOnce();
      }
    };

    setupMap();

    return () => {
      isCancelled = true;
      clearTimeout(safetyReadyTimer);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        tileLayerRef.current = null;
        labelLayerRef.current = null;
        markerLayerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const L = leafletLibRef.current;
    const map = mapInstanceRef.current;
    if (!L || !map) return;

    if (tileLayerRef.current) {
      tileLayerRef.current.setUrl(tileConfig.url);
    } else {
      tileLayerRef.current = L.tileLayer(tileConfig.url, {
        maxZoom: 19,
        keepBuffer: 4,
        updateWhenZooming: false,
        updateWhenIdle: true,
        updateInterval: 100,
      }).addTo(map);
    }
  }, [tileConfig.url]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setTimeout(() => {
      map.invalidateSize();
      setMapTick((v) => v + 1);
    }, 60);
  }, [theme, isVisibleTab]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !targetCenter || targetZoom === null) return;
    map.setView([targetCenter[0], targetCenter[1]], targetZoom, { animate: true, duration: 0.25 });
    setCurrentZoomForCluster(targetZoom);
  }, [targetCenter, targetZoom]);

  useEffect(() => {
    const L = leafletLibRef.current;
    const labelGroup = labelLayerRef.current;
    if (!L || !labelGroup) return;

    labelGroup.clearLayers();
    const activeZoom = currentZoomForCluster || 5;

    const textColor = theme === 'dark' ? '#f8fafc' : '#0f172a';
    const haloColor = theme === 'dark' ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.95)';
    const outlineShadow = theme === 'dark'
      ? '0 1px 4px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.98)'
      : '0 0 5px rgba(255,255,255,1), 0 1px 3px rgba(255,255,255,1)';
    const seenLabels = new Set<string>();

    if (activeZoom <= 7) {
      MAJOR_COUNTRY_LABEL_CODES.forEach((code) => {
        const c = COUNTRIES[code];
        if (!c) return;
        const label = getLocalizedLabelText(c.names, userLang);
        if (!label || seenLabels.has(label)) return;
        seenLabels.add(label);

        const safeLabel = escapeHtmlAttr(label);
        const fontSizePx = getCountryFontSizePx(code);
        const icon = L.divIcon({
          html: `<div style="font-size:${fontSizePx}px;font-weight:900;letter-spacing:0.03em;color:${textColor};text-shadow:${outlineShadow};white-space:nowrap;pointer-events:none;transform:translate(-50%,-50%);">${safeLabel}</div>`,
          className: 'wap-lang-country-label',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker([c.lat, c.lon], { icon, interactive: false }).addTo(labelGroup);
      });
    }

    if (activeZoom >= 6) {
      LOCALIZED_PLACE_LABELS.forEach((place) => {
        if (activeZoom < place.minZoom) return;
        const label = getLocalizedLabelText(place.names, userLang);
        if (!label || seenLabels.has(label)) return;
        seenLabels.add(label);

        const safeLabel = escapeHtmlAttr(label);
        const fontSize = activeZoom >= 9 ? '14px' : '12.5px';
        const icon = L.divIcon({
          html: `<div style="font-size:${fontSize};font-weight:900;letter-spacing:0.02em;color:${textColor};background:${haloColor};padding:2px 8px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.14);white-space:nowrap;pointer-events:none;transform:translate(-50%,-50%);border:1.5px solid rgba(100,116,139,0.35);">${safeLabel}</div>`,
          className: 'wap-lang-city-label',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker([place.lat, place.lon], { icon, interactive: false }).addTo(labelGroup);
      });
    }
  }, [userLang, currentZoomForCluster, theme, mapTick]);

  useEffect(() => {
    const L = leafletLibRef.current;
    const map = mapInstanceRef.current;
    const markerGroup = markerLayerRef.current;
    if (!L || !markerGroup) return;

    markerGroup.clearLayers();

    const activeZoom = currentZoomForCluster || 5;
    const clusterRadiusDeg =
      activeZoom <= 3 ? 4.2 :
      activeZoom <= 5 ? 1.8 :
      activeZoom <= 7 ? 0.65 :
      activeZoom <= 9 ? 0.18 :
      activeZoom <= 11 ? 0.035 :
      activeZoom <= 13 ? 0.006 : 0.0008;

    const clusters: { lat: number; lon: number; spots: Spot[]; score: number }[] = [];

    spots.forEach((spot) => {
      const sScore = computePriorityScore(spot, currentSeason, baseCountryCode, isViewModeActive);
      let matchedCluster: { lat: number; lon: number; spots: Spot[]; score: number } | null = null;
      for (const cl of clusters) {
        const dLat = Math.abs(cl.lat - spot.lat);
        const dLon = Math.abs(cl.lon - spot.lon);
        if (dLat <= clusterRadiusDeg && dLon <= clusterRadiusDeg) {
          matchedCluster = cl;
          break;
        }
      }
      if (matchedCluster) {
        const n = matchedCluster.spots.length;
        matchedCluster.lat = (matchedCluster.lat * n + spot.lat) / (n + 1);
        matchedCluster.lon = (matchedCluster.lon * n + spot.lon) / (n + 1);
        matchedCluster.spots.push(spot);
        matchedCluster.score = Math.max(matchedCluster.score, sScore);
      } else {
        clusters.push({ lat: spot.lat, lon: spot.lon, spots: [spot], score: sScore });
      }
    });

    let bounds: any = null;
    try {
      if (map) bounds = map.getBounds();
    } catch {}

    const inViewClusters: typeof clusters = [];

    clusters.forEach((cl) => {
      const isFocused = focusedSpotId && cl.spots.some((sp) => sp.id === focusedSpotId);
      const inBounds = !bounds || bounds.contains([cl.lat, cl.lon]) || isFocused;
      if (inBounds) {
        inViewClusters.push(cl);
      }
    });

    inViewClusters.sort((a, b) => {
      const aFocused = focusedSpotId && a.spots.some((sp) => sp.id === focusedSpotId) ? 1 : 0;
      const bFocused = focusedSpotId && b.spots.some((sp) => sp.id === focusedSpotId) ? 1 : 0;
      if (aFocused !== bFocused) return bFocused - aFocused;
      return b.score - a.score;
    });

    const top20InView = new Set(inViewClusters.slice(0, 20));

    clusters.forEach((cl) => {
      const groupSpots = [...cl.spots].sort(
        (a, b) =>
          computePriorityScore(b, currentSeason, baseCountryCode, isViewModeActive) -
          computePriorityScore(a, currentSeason, baseCountryCode, isViewModeActive)
      );
      const spot = groupSpots[0];
      const count = groupSpots.length;
      const isFocused = Boolean(focusedSpotId && groupSpots.some((sp) => sp.id === focusedSpotId));
      const hasAnyFocus = Boolean(focusedSpotId);
      const isTopThumbnail = top20InView.has(cl) || isFocused;

      // 押したピンは大きく拡大（1.42倍）・不透明度1、それ以外のピンは半透明（0.42）・縮小（0.82倍）
      const scaleStyle = isFocused
        ? 'transform: scale(1.42); opacity: 1;'
        : hasAnyFocus
        ? 'transform: scale(0.82); opacity: 0.42;'
        : 'transform: scale(1); opacity: 1;';

      const zIndexOffset = isFocused ? 1700 : isTopThumbnail ? 500 : 250;

      if (!isTopThumbnail) {
        const dotHtml = `
<div title="${escapeHtmlAttr(spot.title || '')}" style="width:18px;height:18px;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform 0.2s ease, opacity 0.2s ease;${scaleStyle}">
  <div style="width:12px;height:12px;border-radius:50%;background:${PIN_BLUE_COLOR};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.32);"></div>
</div>
`;
        const dotIcon = L.divIcon({
          html: dotHtml,
          className: 'wap-leaflet-dot-icon',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });
        const dotMarker = L.marker([cl.lat, cl.lon], { icon: dotIcon, zIndexOffset });
        dotMarker.on('click', (e: any) => {
          if (e?.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
          if (count > 1) {
            onSelectClusterRef.current(groupSpots);
            return;
          }
          if (!isFocused) {
            onFocusSpotRef.current(spot.id);
            return;
          }
          onSelectSpotRef.current(spot);
        });
        dotMarker.addTo(markerGroup);
        return;
      }

      const rawUrl = resolveSpotThumbnailSrc(spot);
      const fallbackSvg = escapeHtmlAttr(createCustomSpotPlaceholder(spot.title || 'WAP', spot.fileType === 'video'));
      const resolvedSrc = isFocused
        ? (hqThumbCache[spot.id] || thumbCache[rawUrl] || rawUrl)
        : (thumbCache[rawUrl] || rawUrl);
      const imgUrl = escapeHtmlAttr(resolvedSrc);
      const safeTitle = escapeHtmlAttr(
        count > 1 ? `${spot.title}（他${count - 1}件）` : (spot.title || '')
      );
      const isSeasonMatch = currentSeason && spot.season === currentSeason;

      const badgeHtml =
        count > 1
          ? `<div style="position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;padding:0 4px;border-radius:999px;background:#ef4444;color:#ffffff;border:2px solid #ffffff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.3);z-index:3;">+${Math.min(99, count - 1)}</div>`
          : isSeasonMatch
          ? `<div style="position:absolute;top:-2px;right:-2px;width:18px;height:18px;border-radius:999px;background:#0ea5e9;color:#ffffff;border:1.5px solid #ffffff;font-size:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 5px rgba(0,0,0,0.28);z-index:3;">${SEASON_META[currentSeason!].emoji}</div>`
          : '';

      const borderHighlight = isFocused
        ? 'border:3px solid #f59e0b;box-shadow:0 8px 22px rgba(245,158,11,0.65);'
        : 'border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.32);';

      const html = `
<div title="${safeTitle}" style="width:46px;height:52px;position:relative;cursor:pointer;transition:transform 0.2s ease, opacity 0.2s ease;transform-origin:bottom center;${scaleStyle}">
  <div style="width:38px;height:38px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0f172a;${borderHighlight}position:absolute;top:2px;left:4px;overflow:hidden;">
    <img src="${imgUrl}" alt="" onerror="this.onerror=null;this.src='${fallbackSvg}'" style="width:100%;height:100%;object-fit:cover;transform:rotate(45deg) scale(1.42);display:block;image-rendering:${isFocused ? 'auto' : 'optimizeSpeed'};" />
  </div>
  ${badgeHtml}
</div>
`;

      const icon = L.divIcon({
        html,
        className: 'wap-leaflet-pin-icon',
        iconSize: [46, 52],
        iconAnchor: [23, 50],
      });

      const marker = L.marker([cl.lat, cl.lon], { icon, zIndexOffset });
      marker.on('click', (e: any) => {
        if (e?.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
        if (count > 1) {
          onSelectClusterRef.current(groupSpots);
          return;
        }
        if (!isFocused) {
          onFocusSpotRef.current(spot.id);
          return;
        }
        onSelectSpotRef.current(spot);
      });
      marker.addTo(markerGroup);
    });
  }, [spots, thumbCache, hqThumbCache, currentZoomForCluster, mapTick, focusedSpotId, currentSeason, baseCountryCode, isViewModeActive]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'absolute', inset: 0, background: bgColor, touchAction: 'auto' }}>
      <style>{`
.wap-leaflet-pin-icon,
.wap-leaflet-dot-icon {
  background: transparent !important;
  border: none !important;
}
.wap-lang-country-label,
.wap-lang-city-label {
  background: transparent !important;
  border: none !important;
  z-index: 420 !important;
}
.wap-leaflet-tile-pane .leaflet-tile-pane {
  filter: ${tileConfig.filterCss};
  will-change: transform;
}
.wap-leaflet-tile-pane .leaflet-tile {
  will-change: transform;
}
`}</style>
      <div
        ref={mapRef}
        className="wap-leaflet-tile-pane"
        style={{ width: '100%', height: '100%', minHeight: '200px', background: bgColor }}
      />
    </div>
  );
};
// ==========================================
// 4. メインコンポーネント
// ==========================================
export default function WapApp() {
  const [isClient, setIsClient] = useState<boolean>(false);
  const [isMapReady, setIsMapReady] = useState<boolean>(false);
  const [isOnboarding, setIsOnboarding] = useState<boolean>(true);
  const [onboardingStep, setOnboardingStep] = useState<1 | 2 | 3 | 4>(1);
  const [isRestoredAccountSession, setIsRestoredAccountSession] = useState<boolean>(false);

  const [currentUserId, setCurrentUserId] = useState<string>('me');
  const [myFriendCode, setMyFriendCode] = useState<string>(() => generateFriendCode());

  const [userLangCode, setUserLangCode] = useState<string>('ja');
  const [userCountry, setUserCountry] = useState<string>('JP');
  const [countrySearchQuery, setCountrySearchQuery] = useState<string>('');

  const [userName, setUserName] = useState<string>('');
  const [savedUserName, setSavedUserName] = useState<string>('');
  const [usernameChangeTimestamps, setUsernameChangeTimestamps] = useState<number[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('wap_username_change_history_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed.map((n) => Number(n)).filter((n) => Number.isFinite(n));
        }
      } catch {}
    }
    return [];
  });
  const [nickname, setNickname] = useState<string>('');
  const [remoteTakenUserNames, setRemoteTakenUserNames] = useState<Set<string>>(() => new Set());
  const [userBio, setUserBio] = useState<string>('世界中を旅して記録中 🌏✈️');
  const [userAvatar, setUserAvatar] = useState<string>('');
  const [userAvatarZoom, setUserAvatarZoom] = useState<number>(1);
  const [userAvatarOffset, setUserAvatarOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isAvatarEditorOpen, setIsAvatarEditorOpen] = useState<boolean>(false);
  const [draftAvatarDataUrl, setDraftAvatarDataUrl] = useState<string>('');
  const [draftAvatarZoom, setDraftAvatarZoom] = useState<number>(1);
  const [draftAvatarOffset, setDraftAvatarOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const avatarDragRef = useRef<{ active: boolean; startX: number; startY: number }>({ active: false, startX: 0, startY: 0 });

  const [isMediaTypePickerOpen, setIsMediaTypePickerOpen] = useState<boolean>(false);

  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('wap_notifications_enabled_v1');
        if (saved !== null) return saved === 'true';
      } catch {}
    }
    return true;
  });
  const [browserNotifPermission, setBrowserNotifPermission] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'default';
  });
  const [notificationsList, setNotificationsList] = useState<AppNotificationItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('wap_notifications_list_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return [];
  });
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);

  const [fullscreenMediaInfo, setFullscreenMediaInfo] = useState<{
    items: MediaItem[];
    index: number;
    title: string;
  } | null>(null);
  const [fullscreenZoom, setFullscreenZoom] = useState<number>(1);
  const [fullscreenPan, setFullscreenPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const fullscreenSwipeStartXRef = useRef<number | null>(null);
  const fullscreenPinchDistRef = useRef<number | null>(null);
  const fullscreenPinchScaleRef = useRef<number>(1);
  const fullscreenDraggingRef = useRef<boolean>(false);
  const fullscreenDragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const detailSwipeStartXRef = useRef<number | null>(null);

  const [eulaChecked, setEulaChecked] = useState<boolean>(false);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState<boolean>(false);

  const [currentTab, setCurrentTab] = useState<TabType>('map');
  const [selectedCategories, setSelectedCategories] = useState<ViewCategory[]>([
    'view', 'gourmet', 'rain', 'cafe', 'onsen', 'shopping', 'cottage_villa', 'sauna', 'inn',
  ]);
  const [filterPetOk, setFilterPetOk] = useState<boolean>(false);
  const [filterParkingOk, setFilterParkingOk] = useState<boolean>(false);
  const [filterSavedOnly, setFilterSavedOnly] = useState<boolean>(false);
  const [focusedSpotId, setFocusedSpotId] = useState<string | null>(null);
  const [isModeSelectScreenOpen, setIsModeSelectScreenOpen] = useState<boolean>(false);
  const [mapTheme, setMapTheme] = useState<MapThemeType>('light');
  const [displayScope, setDisplayScope] = useState<DisplayScope>('world');
  const [mapSearchKeyword, setMapSearchKeyword] = useState<string>('');
  const [activeSearchFilter, setActiveSearchFilter] = useState<string>('');
  const [timelineSearchKeyword, setTimelineSearchKeyword] = useState<string>('');
  const [isSearchingLocation, setIsSearchingLocation] = useState<boolean>(false);
  const [mapSearchSuggestions, setMapSearchSuggestions] = useState<PlaceSuggestion[]>([]);

  const [isTimelineMuted, setIsTimelineMuted] = useState<boolean>(true);
  const [isDeletingAccount, setIsDeletingAccount] = useState<boolean>(false);
  const [isDeleteAccountConfirmStage, setIsDeleteAccountConfirmStage] = useState<boolean>(false);
  const [deleteSpotConfirmTargetId, setDeleteSpotConfirmTargetId] = useState<string | null>(null);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState<boolean>(false);
  const [isRefreshingLatest, setIsRefreshingLatest] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [isExportingMap, setIsExportingMap] = useState<boolean>(false);

  const [showOtherSeasons, setShowOtherSeasons] = useState<boolean>(false);
  const [activeFilterSeason, setActiveFilterSeason] = useState<SeasonKey>('spring');
  const [selectedSeasonalTagLabels, setSelectedSeasonalTagLabels] = useState<string[]>([]);

  const [postSeasonKey, setPostSeasonKey] = useState<SeasonKey>('spring');
  const [postShowAllSeasons, setPostShowAllSeasons] = useState<boolean>(false);
  const [selectedPostSeasonalTags, setSelectedPostSeasonalTags] = useState<string[]>([]);

  const [isTransferModalOpen, setIsTransferModalOpen] = useState<boolean>(false);
  const [backupCodeText, setBackupCodeText] = useState<string>('');
  const [restoreCodeInput, setRestoreCodeInput] = useState<string>('');
  const restoreCodeInputRef = useRef<HTMLInputElement>(null);

  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [networkErrorNotice, setNetworkErrorNotice] = useState<string | null>(null);
  const [isRetryingNetwork, setIsRetryingNetwork] = useState<boolean>(false);

  const [isLocationGuideOpen, setIsLocationGuideOpen] = useState<boolean>(false);

  const [isMyQrOpen, setIsMyQrOpen] = useState<boolean>(false);
  const [isScanQrOpen, setIsScanQrOpen] = useState<boolean>(false);
  const [scannerError, setScannerError] = useState<string>('');
  const [manualFriendCodeInput, setManualFriendCodeInput] = useState<string>('');
  const [isAddingFriend, setIsAddingFriend] = useState<boolean>(false);

  const [selectedFriend, setSelectedFriend] = useState<FriendUser | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const [calendarYear, setCalendarYear] = useState<number>(() => new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState<number>(() => new Date().getMonth() + 1);

  const [isMultiPostsModalOpen, setIsMultiPostsModalOpen] = useState<boolean>(false);
  const [multiPostsList, setMultiPostsList] = useState<Spot[]>([]);
  const [multiPostSearchKeyword, setMultiPostSearchKeyword] = useState<string>('');
  const [multiPostSortType, setMultiPostSortType] = useState<MultiPostSortType>('newest');

  const [replyTargetUser, setReplyTargetUser] = useState<string | null>(null);
  const [openCommentsForSpot, setOpenCommentsForSpot] = useState<Record<string, boolean>>({});

  const [reportTargetInfo, setReportTargetInfo] = useState<{
    spotId: string;
    commentId?: string;
    targetTitle: string;
    targetUserName: string;
  } | null>(null);
  const [selectedReportReason, setSelectedReportReason] = useState<ReportReasonId>('spam_scam');
  const [reportDetailNote, setReportDetailNote] = useState<string>('');

  const [blockStageInfo, setBlockStageInfo] = useState<{
    targetIdentifier: string;
    targetDisplayName: string;
    stage: 1 | 2;
    reason: BlockReasonId;
    note: string;
  } | null>(null);

  const [editingSpot, setEditingSpot] = useState<Spot | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editDescription, setEditDescription] = useState<string>('');
  const [editCategory, setEditCategory] = useState<ViewCategory>('view');
  const [editHasParking, setEditHasParking] = useState<boolean>(false);
  const [editIsPetFriendly, setEditIsPetFriendly] = useState<boolean>(false);
  const [editSeasonalTags, setEditSeasonalTags] = useState<string[]>([]);

  const [userGpsCoords, setUserGpsCoords] = useState<[number, number] | null>(null);

  const [currentMapCenter, setCurrentMapCenter] = useState<[number, number]>([36.2048, 138.2529]);
  const [currentMapZoom, setCurrentMapZoom] = useState<number>(5);

  const [targetCenter, setTargetCenter] = useState<[number, number] | null>(null);
  const [targetZoom, setTargetZoom] = useState<number | null>(null);

  const [likedSpotIds, setLikedSpotIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('wap_liked_spot_ids_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return [];
  });
  const likingSpotIdsRef = useRef<Set<string>>(new Set());

  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);
  const [reportedSpotIds, setReportedSpotIds] = useState<string[]>([]);
  const [reportedCommentIds, setReportedCommentIds] = useState<string[]>([]);

  const [deletedSpotIds, setDeletedSpotIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('wap_deleted_spot_ids_v1');
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return [];
  });

  const [deletedUserIds, setDeletedUserIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('wap_deleted_user_ids_v1');
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    return [];
  });

  const [spots, setSpots] = useState<Spot[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('wap_local_spots_v13');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.filter((sp: Spot) => hasRealMediaOrValidSpot(sp));
          }
        }
      } catch {}
    }
    return INITIAL_SPOTS;
  });

  const [friendsList, setFriendsList] = useState<FriendUser[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('wap_friends_v13');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return parsed.map((f: any) => ({
              ...f,
              status: f.status || 'accepted',
            }));
          }
        }
      } catch {}
    }
    return [];
  });

  const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
  const [activeMediaIndex, setActiveMediaIndex] = useState<number>(0);
  const [profileSubTab, setProfileSubTab] = useState<'posts' | 'timeline' | 'saved' | 'badges' | 'friends'>('posts');
  const [newCommentText, setNewCommentText] = useState<string>('');
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [currentUploadIndex, setCurrentUploadIndex] = useState<number>(0);
  const [separateCaptionsMode, setSeparateCaptionsMode] = useState<boolean>(false);
  const [postCategory, setPostCategory] = useState<ViewCategory>('view');
  const [selectedScopes, setSelectedScopes] = useState<DisplayScope[]>(['world', 'friends', 'my']);
  const [addressSearchQuery, setAddressSearchQuery] = useState<string>('');
  const [addressSuggestions, setAddressSuggestions] = useState<PlaceSuggestion[]>([]);
  const [manualLat, setManualLat] = useState<string>('');
  const [manualLon, setManualLon] = useState<string>('');
  const [manualAddressLabel, setManualAddressLabel] = useState<string>('');
  const [isCurrentLocationExif, setIsCurrentLocationExif] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [previewScale, setPreviewScale] = useState<number>(1);
  const [previewOffset, setPreviewOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState<boolean>(false);
  const [isEulaModalOpen, setIsEulaModalOpen] = useState<boolean>(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [translatedDescriptions, setTranslatedDescriptions] = useState<Record<string, string>>({});
  const [translatingSpotIds, setTranslatingSpotIds] = useState<Record<string, boolean>>({});

  const lastPostTimestampRef = useRef<number>(0);
  const lastCommentTimestampRef = useRef<number>(0);
  const lastCommentTextRef = useRef<string>('');
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportCancelTokenRef = useRef<number>(0);
  const scannerRef = useRef<HTMLDivElement>(null);
  const html5QrCodeRef = useRef<any>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const initialPinchDistRef = useRef<number | null>(null);
  const initialScaleRef = useRef<number>(1);
  const exportRef = useRef<HTMLDivElement>(null);
  const profileAvatarInputRef = useRef<HTMLInputElement>(null);
  const onboardingAvatarInputRef = useRef<HTMLInputElement>(null);
  const photoOnlyInputRef = useRef<HTMLInputElement>(null);
  const videoOnlyInputRef = useRef<HTMLInputElement>(null);

  const isBusyLoading =
    !isOnboarding &&
    (isSubmitting || isDeletingAccount || isExportingMap);

  const showStartupSplash = !isClient;

  const displayName = useMemo(() => {
    return (nickname || '').trim() || (userName || '').trim() || 'traveler';
  }, [nickname, userName]);

  const unreadNotificationCount = useMemo(
    () => notificationsList.filter((n) => !n.read).length,
    [notificationsList]
  );

  const nowDateObj = useMemo(() => new Date(), []);
  const currentActualYear = nowDateObj.getFullYear();
  const currentActualMonth = nowDateObj.getMonth() + 1;

  const currentCountrySeason = useMemo(
    () => getSeasonFromMonth(currentActualMonth, userCountry),
    [currentActualMonth, userCountry]
  );

  const isViewModePrioritized = useMemo(
    () => selectedCategories.includes('view'),
    [selectedCategories]
  );

  const availableFilterSeasonTags = useMemo(() => {
    const targetSeason = showOtherSeasons ? activeFilterSeason : currentCountrySeason;
    return getTagsForCountryAndSeason(userCountry, targetSeason);
  }, [userCountry, showOtherSeasons, activeFilterSeason, currentCountrySeason]);

  const availablePostSeasonTags = useMemo(() => {
    if (postShowAllSeasons) {
      const seen = new Set<string>();
      const list: SeasonNaturalTag[] = [];
      ALL_SEASON_KEYS.forEach((sKey) => {
        getTagsForCountryAndSeason(userCountry, sKey).forEach((tItem) => {
          if (!seen.has(tItem.label)) {
            seen.add(tItem.label);
            list.push(tItem);
          }
        });
      });
      return list;
    }
    return getTagsForCountryAndSeason(userCountry, postSeasonKey);
  }, [userCountry, postSeasonKey, postShowAllSeasons]);

  const isViewingPastMonth = useMemo(() => {
    if (calendarYear < currentActualYear) return true;
    if (calendarYear === currentActualYear && calendarMonth < currentActualMonth) return true;
    return false;
  }, [calendarYear, calendarMonth, currentActualYear, currentActualMonth]);

  const currentConfig = COUNTRIES[userCountry] || COUNTRIES.JP;
  const dict = useMemo(() => {
    return buildDictionaryForLang(userLangCode);
  }, [userLangCode]);

  const acceptedFriends = useMemo(
    () => friendsList.filter((f) => (f.status || 'accepted') === 'accepted'),
    [friendsList]
  );

  const receivedFriendRequests = useMemo(
    () => friendsList.filter((f) => f.status === 'pending_received'),
    [friendsList]
  );

  const sentFriendRequests = useMemo(
    () => friendsList.filter((f) => f.status === 'pending_sent'),
    [friendsList]
  );

  const myOwnerIds = useMemo(() => {
    return new Set<string>(['me', currentUserId]);
  }, [currentUserId]);

  const isMyOwnedSpot = useCallback(
    (s: Spot) => {
      return (
        myOwnerIds.has(s.userId) ||
        (Boolean(savedUserName) && (s.userHandle === savedUserName || s.userName === savedUserName)) ||
        (Boolean(userName) && (s.userHandle === userName || s.userName === userName)) ||
        (Boolean(nickname) && s.userName === nickname)
      );
    },
    [myOwnerIds, savedUserName, userName, nickname]
  );

  const filteredCountries = useMemo(() => {
    const groups: Record<string, [string, typeof COUNTRIES[string]][]> = {};
    const q = countrySearchQuery.toLowerCase();

    Object.entries(COUNTRIES).forEach(([code, c]) => {
      const nameJa = c.names.ja?.toLowerCase() || '';
      const nameEn = c.names.en?.toLowerCase() || '';
      const nameKo = c.names.ko?.toLowerCase() || '';
      const nameZh = c.names.zh?.toLowerCase() || '';

      const matches = code.toLowerCase().includes(q) || nameJa.includes(q) || nameEn.includes(q) || nameKo.includes(q) || nameZh.includes(q);
      if (matches) {
        if (!groups[c.region]) {
          groups[c.region] = [];
        }
        groups[c.region].push([code, c]);
      }
    });
    return groups;
  }, [countrySearchQuery]);

  const filteredSpots = useMemo(() => {
    return spots
      .filter((s) => {
        if (!hasRealMediaOrValidSpot(s)) return false;
        if (deletedSpotIds.includes(s.id)) return false;
        if (deletedUserIds.includes(s.userId)) return false;
        if (blockedUsers.includes(s.userId) || blockedUsers.includes(s.userName) || (s.userHandle && blockedUsers.includes(s.userHandle))) return false;
        if (reportedSpotIds.includes(s.id)) return false;
        if ((s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD) return false;
        if (!selectedCategories.includes(s.category)) return false;

        if (filterSavedOnly) {
          if (!likedSpotIds.includes(s.id)) return false;
        }

        if (filterPetOk) {
          const hasPetTag = s.tags?.some((tag) => tag.includes('ペット') || tag.toLowerCase().includes('pet'));
          const hasPetText = (s.title + s.description).includes('ペット');
          if (!s.isPetFriendly && !hasPetTag && !hasPetText) return false;
        }

        if (filterParkingOk) {
          const hasParkTag = s.tags?.some((tag) => tag.includes('駐車場') || tag.toLowerCase().includes('parking'));
          if (!s.hasParking && !hasParkTag) return false;
        }

        if (selectedSeasonalTagLabels.length > 0) {
          const spotSeasonTags = inferSpotSeasonalTags(s);
          const matchesSelectedTag = selectedSeasonalTagLabels.some((selectedLabel) =>
            spotSeasonTags.includes(selectedLabel)
          );
          if (!matchesSelectedTag) return false;
        }

        const isMyPost = isMyOwnedSpot(s);

        if (displayScope === 'friends') {
          const isFriendPost = acceptedFriends.some(
            (f) => (f.userId && f.userId === s.userId) || f.name === s.userName || (f.userName && f.userName === s.userName) || f.id === s.userId
          );
          if (!isMyPost && !isFriendPost) return false;
        } else if (displayScope === 'my') {
          if (!isMyPost) return false;
        }

        if (activeSearchFilter.trim().startsWith('#')) {
          const rawTag = activeSearchFilter.trim().toLowerCase().replace('#', '');
          return s.tags?.some((t) => t.toLowerCase().includes(rawTag)) || s.description.toLowerCase().includes(activeSearchFilter.trim().toLowerCase());
        }
        return true;
      })
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, isViewModePrioritized) -
          computePriorityScore(a, currentCountrySeason, userCountry, isViewModePrioritized)
      );
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, selectedCategories, filterSavedOnly, likedSpotIds, filterPetOk, filterParkingOk, selectedSeasonalTagLabels, displayScope, acceptedFriends, activeSearchFilter, isMyOwnedSpot, currentCountrySeason, userCountry, isViewModePrioritized]);

  const timelineSpots = useMemo(() => {
    const validSpots = spots.filter(
      (s) =>
        hasRealMediaOrValidSpot(s) &&
        !deletedSpotIds.includes(s.id) &&
        !deletedUserIds.includes(s.userId) &&
        !blockedUsers.includes(s.userId) &&
        !blockedUsers.includes(s.userName) &&
        !(s.userHandle && blockedUsers.includes(s.userHandle)) &&
        !reportedSpotIds.includes(s.id) &&
        (s.reportCount || 0) < AUTO_HIDE_REPORT_THRESHOLD
    );
    const baseCountrySpots = validSpots
      .filter(s => s.countryCode === userCountry)
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, isViewModePrioritized) -
          computePriorityScore(a, currentCountrySeason, userCountry, isViewModePrioritized)
      );
    const otherCountrySpots = validSpots
      .filter(s => s.countryCode !== userCountry)
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, isViewModePrioritized) -
          computePriorityScore(a, currentCountrySeason, userCountry, isViewModePrioritized)
      );
    const sortedSpots = [...baseCountrySpots, ...otherCountrySpots];

    if (!timelineSearchKeyword.trim()) return sortedSpots;
    const kw = timelineSearchKeyword.toLowerCase();
    return sortedSpots.filter(s => {
      if (kw.startsWith('#')) {
        const rawTag = kw.replace('#', '');
        return s.tags?.some(t => t.toLowerCase().includes(rawTag)) || s.description.toLowerCase().includes(kw);
      }
      return (
        s.title.toLowerCase().includes(kw) ||
        s.description.toLowerCase().includes(kw) ||
        formatSpotAddressDisplay(s, userLangCode).toLowerCase().includes(kw)
      );
    });
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, timelineSearchKeyword, userCountry, currentCountrySeason, isViewModePrioritized, userLangCode]);

  const rankingSpots = useMemo(() => {
    return [...spots]
      .filter(
        (s) =>
          hasRealMediaOrValidSpot(s) &&
          !deletedSpotIds.includes(s.id) &&
          !deletedUserIds.includes(s.userId) &&
          !blockedUsers.includes(s.userId) &&
          !blockedUsers.includes(s.userName) &&
          !(s.userHandle && blockedUsers.includes(s.userHandle)) &&
          !reportedSpotIds.includes(s.id) &&
          (s.reportCount || 0) < AUTO_HIDE_REPORT_THRESHOLD
      )
      .sort((a, b) => ((b.savedCount || 0) * 3 + (b.viewsCount || 0)) - ((a.savedCount || 0) * 3 + (a.viewsCount || 0)))
      .slice(0, 100);
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds]);

  const mySpots = useMemo(
    () =>
      spots.filter((s) => {
        if (!hasRealMediaOrValidSpot(s)) return false;
        if (deletedSpotIds.includes(s.id) || deletedUserIds.includes(s.userId)) return false;
        return isMyOwnedSpot(s);
      }),
    [spots, isMyOwnedSpot, deletedSpotIds, deletedUserIds]
  );

  const savedSpots = useMemo(
    () =>
      spots.filter(
        (s) =>
          hasRealMediaOrValidSpot(s) &&
          likedSpotIds.includes(s.id) &&
          !deletedSpotIds.includes(s.id) &&
          !deletedUserIds.includes(s.userId) &&
          !blockedUsers.includes(s.userId) &&
          !blockedUsers.includes(s.userName) &&
          !(s.userHandle && blockedUsers.includes(s.userHandle)) &&
          !reportedSpotIds.includes(s.id) &&
          (s.reportCount || 0) < AUTO_HIDE_REPORT_THRESHOLD
      ),
    [spots, likedSpotIds, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds]
  );

  const visitedCountryCount = useMemo(() => new Set(mySpots.map((s) => s.countryCode)).size, [mySpots]);
  const totalMySavedCount = useMemo(() => {
    const receivedSaves = mySpots.reduce((acc, cur) => acc + (cur.savedCount || 0), 0);
    const myLikedSaves = savedSpots.filter((s) => !isMyOwnedSpot(s)).length;
    return receivedSaves + myLikedSaves;
  }, [mySpots, savedSpots, isMyOwnedSpot]);
  const totalMyViewsCount = useMemo(
    () => mySpots.reduce((acc, cur) => acc + Math.max(0, Number(cur.viewsCount || 0)), 0),
    [mySpots]
  );
  const userRank = useMemo(() => getUserTitle(mySpots.length, userLangCode), [mySpots.length, userLangCode]);

  const monthlyLogSummary = useMemo(() => {
    const prefix = `${calendarYear}/${String(calendarMonth).padStart(2, '0')}/`;
    const matched = mySpots.filter((s) => {
      if (getSpotPhotoDateKey(s).startsWith(prefix)) return true;
      if (s.mediaList?.some((m) => normalizeDateKey(m.createdAt).startsWith(prefix))) return true;
      return false;
    });
    const countries = new Set(matched.map((s) => s.countryCode));
    return {
      postCount: matched.length,
      countryCount: countries.size,
    };
  }, [mySpots, calendarYear, calendarMonth]);

  const sortedAndFilteredMultiPosts = useMemo(() => {
    const kw = multiPostSearchKeyword.trim().toLowerCase();

    const baseSorted = [...multiPostsList]
      .filter(
        (s) =>
          hasRealMediaOrValidSpot(s) &&
          !deletedSpotIds.includes(s.id) &&
          !deletedUserIds.includes(s.userId) &&
          !blockedUsers.includes(s.userId) &&
          !blockedUsers.includes(s.userName) &&
          !(s.userHandle && blockedUsers.includes(s.userHandle)) &&
          !reportedSpotIds.includes(s.id) &&
          (s.reportCount || 0) < AUTO_HIDE_REPORT_THRESHOLD
      )
      .sort((a, b) => {
        if (multiPostSortType === 'likes') {
          return (b.savedCount || 0) - (a.savedCount || 0);
        }
        if (multiPostSortType === 'views') {
          return (b.viewsCount || 0) - (a.viewsCount || 0);
        }
        return (
          computePriorityScore(b, currentCountrySeason, userCountry, isViewModePrioritized) -
          computePriorityScore(a, currentCountrySeason, userCountry, isViewModePrioritized)
        );
      });

    if (!kw) return baseSorted;

    const isMatch = (s: Spot) => {
      const titleHit = (s.title || '').toLowerCase().includes(kw);
      const descHit = (s.description || '').toLowerCase().includes(kw);
      const userHit = (s.userName || '').toLowerCase().includes(kw);
      const addrHit = formatSpotAddressDisplay(s, userLangCode).toLowerCase().includes(kw);
      const tagHit = (s.tags || []).some((tag) => tag.toLowerCase().includes(kw.replace(/^#/, '')));
      const seasonalHit = inferSpotSeasonalTags(s).some((st) => st.toLowerCase().includes(kw));
      return titleHit || descHit || userHit || addrHit || tagHit || seasonalHit;
    };

    const matched = baseSorted.filter(isMatch);
    const unmatched = baseSorted.filter((s) => !isMatch(s));
    return [...matched, ...unmatched];
  }, [multiPostsList, multiPostSearchKeyword, multiPostSortType, blockedUsers, reportedSpotIds, deletedSpotIds, deletedUserIds, currentCountrySeason, userCountry, isViewModePrioritized, userLangCode]);

  const allUniqueSeasonalTagsForEdit = useMemo(() => {
    const seen = new Set<string>();
    const list: SeasonNaturalTag[] = [];
    SEASONAL_PHENOMENON_MASTER.forEach((tItem) => {
      if (!seen.has(tItem.label)) {
        seen.add(tItem.label);
        list.push(tItem);
      }
    });
    return list;
  }, []);

  const currentUserNameCheck = useMemo(
    () => validateUniqueUserName(userName, spots, friendsList, myOwnerIds, remoteTakenUserNames, myFriendCode),
    [userName, spots, friendsList, myOwnerIds, remoteTakenUserNames, myFriendCode]
  );

  const remainingUsernameChanges = useMemo(() => {
    const cutoff = Date.now() - USERNAME_CHANGE_WINDOW_MS;
    const recentCount = usernameChangeTimestamps.filter((ts) => ts > cutoff).length;
    return Math.max(0, USERNAME_CHANGE_MAX_COUNT - recentCount);
  }, [usernameChangeTimestamps]);
  // --- 関数定義 ---
  const t = (key: string) => dict[key] || buildDictionaryForLang('ja')[key] || key;

  const getSpotAvatarSrc = (spot: Spot): string => {
    if (isMyOwnedSpot(spot)) {
      return userAvatar || spot.userAvatar || '';
    }
    return spot.userAvatar || '';
  };

  const getCommentAvatarSrc = (comment: CommentItem): string => {
    const isSelf =
      (comment.userId && myOwnerIds.has(comment.userId)) ||
      (Boolean(userName) && comment.userName === userName) ||
      (Boolean(nickname) && comment.userName === nickname);
    if (isSelf) {
      return userAvatar || comment.userAvatar || '';
    }
    return comment.userAvatar || '';
  };

  const getSpotAuthorHandleLabel = (spot: Spot): string => {
    if (isMyOwnedSpot(spot) && (savedUserName || userName).trim()) return `@${(savedUserName || userName).trim()}`;
    const rawHandle = (spot.userHandle || '').trim();
    if (rawHandle) return `@${rawHandle}`;
    return `@${(spot.userName || 'traveler').trim()}`;
  };

  const getSpotAuthorBadgeLabel = (spot: Spot): string => {
    if (spot.isOfficial) return '👑 公式ガイド';
    if (isMyOwnedSpot(spot)) return userRank.title;
    if (spot.userBadge) return spot.userBadge;
    return '🎒 トラベラー';
  };

  const getCommentDisplayName = (c: CommentItem, spot: Spot): string => {
    const isSelf =
      (c.userId && myOwnerIds.has(c.userId)) ||
      (Boolean(userName) && c.userName === userName) ||
      (Boolean(nickname) && c.userName === nickname);
    if (isSelf) return displayName;
    if (c.nickname && c.nickname.trim()) return c.nickname.trim();
    if (c.userId && c.userId === spot.userId && spot.userName) return spot.userName;
    return c.userName || 'traveler';
  };

  const isAuthorOfSpot = (c: CommentItem, spot: Spot): boolean => {
    if (c.userId && spot.userId && c.userId === spot.userId) return true;
    if (
      isMyOwnedSpot(spot) &&
      ((c.userId && myOwnerIds.has(c.userId)) ||
        c.userName === displayName ||
        (Boolean(nickname) && c.userName === nickname) ||
        (Boolean(userName) && c.userName === userName))
    ) {
      return true;
    }
    return false;
  };

  const isSpotVisibleForUser = (s: Spot) => {
    if (!hasRealMediaOrValidSpot(s)) return false;
    if (deletedSpotIds.includes(s.id)) return false;
    if (deletedUserIds.includes(s.userId)) return false;
    if (blockedUsers.includes(s.userId) || blockedUsers.includes(s.userName) || (s.userHandle && blockedUsers.includes(s.userHandle))) return false;
    if (reportedSpotIds.includes(s.id)) return false;
    if ((s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD) return false;
    return true;
  };

  const isCommentVisibleForUser = (c: CommentItem) => {
    if (reportedCommentIds.includes(c.id)) return false;
    if (c.userId && (blockedUsers.includes(c.userId) || deletedUserIds.includes(c.userId))) return false;
    if (c.userName && blockedUsers.includes(c.userName)) return false;
    if (c.nickname && blockedUsers.includes(c.nickname)) return false;
    return true;
  };

  const showToast = (msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(String(msg || ''));
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  const showWarning = (msg: string) => {
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    setWarningMessage(String(msg || ''));
    warningTimerRef.current = setTimeout(() => {
      setWarningMessage(null);
      warningTimerRef.current = null;
    }, 3200);
  };

  const handleOpenNotificationsModal = () => {
    setNotificationsList((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      try {
        localStorage.setItem('wap_notifications_list_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    setIsNotificationsOpen(true);
  };

  const handleRequestDeviceNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showWarning('⚠️ お使いのブラウザは端末のバナー通知に対応していません。');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);
      if (perm === 'granted') {
        showToast('✅ 携帯・端末バナー通知をオンにしました');
        triggerDeviceBannerNotification(
          'wap',
          'いいね・コメント・ランクイン・申請・通報の通知バナーが有効になりました',
          'wap-test'
        );
      } else {
        showWarning('⚠️ 通知を表示するにはブラウザまたは端末の設定で通知を許可してください。');
      }
    } catch {
      showWarning('⚠️ 通知設定の更新に失敗しました。端末の設定をご確認ください。');
    }
  };

  const pushAppNotification = (
    kind: NotificationKind,
    title: string,
    body: string,
    actorName: string,
    targetSpotId?: string,
    customId?: string,
    forceRecord = false
  ) => {
    if (!notificationsEnabled && !forceRecord) return;
    const item: AppNotificationItem = {
      id: customId || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      kind,
      title,
      body,
      actorName,
      targetSpotId,
      createdAt: formatZeroPaddedDate(new Date()),
      read: false,
    };
    setNotificationsList((prev) => {
      if (customId && prev.some((existing) => existing.id === customId)) return prev;
      const next = [item, ...prev].slice(0, 50);
      try {
        localStorage.setItem('wap_notifications_list_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    if (notificationsEnabled) {
      triggerDeviceBannerNotification(`wap: ${title}`, body, item.id);
    }
  };

  const getSpotMediaItems = (spot: Spot): MediaItem[] => {
    if (spot.mediaList && spot.mediaList.length > 0) {
      return spot.mediaList;
    }
    return [
      {
        fileUrl: spot.fileUrl,
        thumbUrl: spot.thumbUrl || spot.fileUrl,
        fileType: spot.fileType,
        fileName: spot.fileName || 'media',
        title: spot.title,
        description: spot.description,
        createdAt: spot.createdAt,
        isExifLocation: spot.isExifLocation,
      },
    ];
  };

  const openFullscreenMedia = (items: MediaItem[], startIndex: number, title: string) => {
    if (!items || items.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(items.length - 1, startIndex));
    setFullscreenZoom(1);
    setFullscreenPan({ x: 0, y: 0 });
    setFullscreenMediaInfo({ items, index: clampedIdx, title });
  };

  const handleSelectLanguageWithNotice = (nextLangCode: string) => {
    setUserLangCode(nextLangCode);
    const langInfo = LANGUAGES[nextLangCode];
    if (langInfo) {
      showToast(`🌐 表示言語を「${langInfo.nativeName}」に変更しました`);
    }
  };

  const getSpotDistanceBadgeText = (spot: Spot): string => {
    if (!userGpsCoords) return '';
    const [refLat, refLon] = userGpsCoords;
    const km = calculateDistanceKm(refLat, refLon, spot.lat, spot.lon);
    const distStr = formatDistanceLabel(km);
    if (!distStr) return '';
    return `現在地から約${distStr}`;
  };

  const buildCompactBackupCode = (): string => {
    return encodeCompactTransferCode({
      app: 'wap',
      v: 1,
      p: {
        uid: currentUserId,
        fc: myFriendCode,
        un: savedUserName || userName,
        nn: nickname,
        ub: userBio,
        ua: userAvatar,
        ul: userLangCode,
        uc: userCountry,
        mt: mapTheme,
      },
      s: spots,
      f: friendsList,
      l: likedSpotIds,
      b: blockedUsers,
    });
  };

  const handleOpenDataTransferModal = () => {
    setBackupCodeText(buildCompactBackupCode());
    setIsTransferModalOpen(true);
  };

  const handleDownloadBackupJson = () => {
    try {
      const code = buildCompactBackupCode();
      setBackupCodeText(code);
      const blob = new Blob([code], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wap-transfer-${userName || nickname || 'traveler'}-${formatZeroPaddedDate(new Date()).replace(/\//g, '')}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('💾 引き継ぎバックアップファイルを保存しました');
    } catch {
      showWarning('⚠️ バックアップファイルの保存に失敗しました。');
    }
  };

  const syncSpotToSupabase = async (spot: Spot): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const { error } = await supabase
        .from('spots')
        .upsert(spotToSupabaseRow(spot), { onConflict: 'id' });
      if (!error) {
        return true;
      }
      console.log('Supabase spot upsert fallback:', error.message);
    } catch (err) {
      console.log('Supabase spot sync error:', err);
    }
    return false;
  };

  const registerSelfFriendDirectory = async (
    uid: string,
    fCode: string,
    uName: string,
    nick: string,
    uBio: string,
    uAvatar: string,
    silentWarning = false
  ): Promise<boolean> => {
    if (!supabase || !uid || !fCode) return false;
    const trimmedUName = (uName || '').trim();
    const trimmedNick = (nick || '').trim() || trimmedUName;
    if (!trimmedUName && !trimmedNick) return false;

    const basicPayload = {
      id: `self_${uid}`,
      owner_user_id: uid,
      owner_user_name: trimmedUName || trimmedNick,
      owner_friend_code: fCode,
      friend_user_id: uid,
      friend_name: trimmedNick || trimmedUName,
      friend_code: fCode,
      friend_avatar: uAvatar || '',
      friend_bio: uBio || '',
      posts_count: 0,
      status: 'accepted',
    };

    try {
      const fullPayload: Record<string, any> = {
        ...basicPayload,
        owner_nickname: trimmedNick || trimmedUName,
        friend_user_name: trimmedUName || trimmedNick,
        friend_nickname: trimmedNick || trimmedUName,
      };
      const { error } = await supabase.from('friends').upsert(fullPayload, { onConflict: 'id' });
      if (!error) return true;

      const { error: retryErr } = await supabase.from('friends').upsert(basicPayload, { onConflict: 'id' });
      if (!retryErr) return true;

      if (!silentWarning) showWarning(`⚠️ プロフィール同期に失敗しました: ${retryErr.message || error.message}`);
      return false;
    } catch (err: any) {
      try {
        const { error: retryErr } = await supabase.from('friends').upsert(basicPayload, { onConflict: 'id' });
        if (!retryErr) return true;
        if (!silentWarning) showWarning(`⚠️ プロフィール同期エラー: ${retryErr.message || err?.message || '通信エラー'}`);
      } catch {
        if (!silentWarning) showWarning('⚠️ 通信エラーのためプロフィールを同期できませんでした。');
      }
      return false;
    }
  };

  const fetchFriendsFromSupabase = async (uid: string, fCode: string, silentWarning = false) => {
    if (!supabase || !uid) return;
    const normMyCode = normalizeFriendCode(fCode);
    try {
      const { data: allRows, error: allErr } = await supabase.from('friends').select('*').limit(400);
      if (allErr) {
        if (!silentWarning) showWarning(`⚠️ フレンド情報の取得に失敗しました: ${allErr.message}`);
        return;
      }
      if (Array.isArray(allRows)) {
        const takenNames = new Set<string>();
        allRows.forEach((row: any) => {
          const rowOwnerId = String(row.owner_user_id || '');
          const rowFriendId = String(row.friend_user_id || '');
          const rowOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rowFriendCode = normalizeFriendCode(String(row.friend_code || ''));
          const isSelfRecord =
            rowOwnerId === uid ||
            rowFriendId === uid ||
            (normMyCode && (rowOwnerCode === normMyCode || rowFriendCode === normMyCode));

          if (!isSelfRecord) {
            if (row.owner_user_name) {
              takenNames.add(String(row.owner_user_name).trim().normalize('NFKC').toLowerCase());
            }
            if (row.friend_user_name) {
              takenNames.add(String(row.friend_user_name).trim().normalize('NFKC').toLowerCase());
            }
          }
        });
        setRemoteTakenUserNames(takenNames);

        const relatedRows = allRows.filter((row: any) => {
          const rowOwnerId = String(row.owner_user_id || '');
          const rowFriendId = String(row.friend_user_id || '');
          const rowOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rowFriendCode = normalizeFriendCode(String(row.friend_code || ''));
          return (
            rowOwnerId === uid ||
            rowFriendId === uid ||
            (normMyCode && (rowOwnerCode === normMyCode || rowFriendCode === normMyCode))
          );
        });

        const mapped: FriendUser[] = [];
        relatedRows.forEach((row: any) => {
          const rowOwnerId = String(row.owner_user_id || '');
          const rowFriendId = String(row.friend_user_id || '');
          const rowOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rowFriendCode = normalizeFriendCode(String(row.friend_code || ''));

          const isSelfRow =
            rowOwnerId === uid &&
            rowFriendId === uid &&
            rowOwnerCode === normMyCode &&
            rowFriendCode === normMyCode;
          if (isSelfRow) return;

          const isMyOwnerRow = rowOwnerId === uid || (normMyCode && rowOwnerCode === normMyCode);
          const isIncomingForMe =
            (rowFriendId === uid || (normMyCode && rowFriendCode === normMyCode)) && !isMyOwnerRow;

          const otherUserId = isIncomingForMe ? rowOwnerId : rowFriendId;
          const otherCode = isIncomingForMe ? rowOwnerCode : rowFriendCode;
          const otherNick = isIncomingForMe
            ? (row.owner_nickname || row.owner_user_name || rowOwnerCode || 'Friend')
            : (row.friend_nickname || row.friend_name || row.friend_user_name || rowFriendCode || 'Friend');
          const otherUserName = isIncomingForMe
            ? (row.owner_user_name || '')
            : (row.friend_user_name || '');

          if (!otherCode && !otherUserId && otherNick === 'Friend') return;
          if (otherUserId === uid && otherCode === normMyCode) return;

          const rawStatus = String(row.status || 'accepted');
          let normalizedStatus: FriendRelationStatus = 'accepted';
          if (isIncomingForMe) {
            normalizedStatus = rawStatus === 'accepted' ? 'accepted' : 'pending_received';
          } else {
            normalizedStatus =
              rawStatus === 'pending_sent' || rawStatus === 'pending_received'
                ? rawStatus
                : 'accepted';
          }

          mapped.push({
            id: row.id || `f_${otherCode || otherUserId || otherNick}`,
            userId: otherUserId || '',
            userName: otherUserName,
            friendCode: otherCode || '',
            name: otherNick,
            avatar: row.friend_avatar || '',
            bio: row.friend_bio || '',
            postsCount: Number(row.posts_count || 0),
            status: normalizedStatus,
          });
        });

        setFriendsList((prev) => {
          const validKeys = new Set<string>();
          mapped.forEach((f) => {
            const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
            if (key) validKeys.add(key);
          });

          const byKey = new Map<string, FriendUser>();
          prev.forEach((f) => {
            const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
            if (key && validKeys.has(key)) {
              byKey.set(key, f);
            }
          });
          mapped.forEach((f) => {
            const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
            const existing = byKey.get(key);
            if (existing) {
              const priority: Record<FriendRelationStatus, number> = {
                accepted: 3,
                pending_received: 2,
                pending_sent: 1,
              };
              const exStatus = existing.status || 'accepted';
              const nextStatus = f.status || 'accepted';
              const chosenStatus =
                priority[nextStatus] >= priority[exStatus] ? nextStatus : exStatus;
              byKey.set(key, {
                ...existing,
                ...f,
                name: f.name && f.name !== f.friendCode ? f.name : existing.name,
                userName: f.userName || existing.userName,
                status: chosenStatus,
              });
            } else if (key) {
              byKey.set(key, f);
            }
          });
          return Array.from(byKey.values());
        });
      }
    } catch (err: any) {
      if (!silentWarning) showWarning(`⚠️ フレンド同期エラー: ${err?.message || '通信エラー'}`);
    }
  };

  const flushPendingSpotsQueue = async () => {
    if (!supabase || typeof window === 'undefined') return;
    try {
      const rawQueue = localStorage.getItem('wap_pending_spots_queue_v1');
      if (!rawQueue) return;
      const queue = JSON.parse(rawQueue);
      if (!Array.isArray(queue) || queue.length === 0) return;

      const { error } = await supabase.from('spots').upsert(queue, { onConflict: 'id' });
      if (!error) {
        localStorage.removeItem('wap_pending_spots_queue_v1');
      }
    } catch {}
  };

  const flushPendingReportsQueue = async () => {
    if (!supabase || typeof window === 'undefined') return;
    try {
      const rawQueue = localStorage.getItem('wap_pending_reports_queue_v1');
      if (!rawQueue) return;
      const queue = JSON.parse(rawQueue);
      if (!Array.isArray(queue) || queue.length === 0) return;

      const { error } = await supabase.from('reports').insert(queue);
      if (!error) {
        localStorage.removeItem('wap_pending_reports_queue_v1');
      }
    } catch {}
  };

  const handleRestoreFromBackupCode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      showWarning('⚠️ 「WAP1-」から始まる引き継ぎコードを入力してください。');
      return;
    }
    try {
      const parsed = decodeCompactTransferCode(trimmed);
      if (!parsed || typeof parsed !== 'object') {
        showWarning('⚠️ 引き継ぎコードの形式が正しくありません。コピー内容をご確認ください。');
        return;
      }

      const prof = parsed.p || parsed.profile;
      let restoredUid = currentUserId;
      let restoredFc = myFriendCode;
      let restoredUserName = userName;
      let restoredNickname = nickname;
      let restoredBio = userBio;
      let restoredAvatar = userAvatar;

      if (prof) {
        const nextUid = prof.uid || prof.userId;
        const nextFc = prof.fc || prof.friendCode;
        const nextName = prof.un || prof.userName;
        const nextNick = prof.nn ?? prof.nickname ?? prof.un ?? prof.userName;
        const nextBio = prof.ub ?? prof.userBio;
        const nextAvatar = prof.ua ?? prof.userAvatar;
        const nextLang = prof.ul || prof.userLangCode;
        const nextCountry = prof.uc || prof.userCountry;
        const nextTheme = prof.mt || prof.mapTheme;

        if (nextUid) {
          restoredUid = String(nextUid);
          setCurrentUserId(restoredUid);
          localStorage.setItem('wap_device_user_id_v1', restoredUid);
        }
        if (nextFc) {
          restoredFc = normalizeFriendCode(String(nextFc));
          setMyFriendCode(restoredFc);
          localStorage.setItem('wap_my_friend_code_v1', restoredFc);
        }
        if (nextName) {
          restoredUserName = sanitizeUsernameInput(String(nextName));
          setUserName(restoredUserName);
          setSavedUserName(restoredUserName);
        }
        if (typeof nextNick === 'string') {
          restoredNickname = String(nextNick);
          setNickname(restoredNickname);
        }
        if (typeof nextBio === 'string') {
          restoredBio = nextBio;
          setUserBio(restoredBio);
        }
        if (typeof nextAvatar === 'string') {
          restoredAvatar = nextAvatar;
          setUserAvatar(restoredAvatar);
        }
        if (nextLang) setUserLangCode(String(nextLang));
        if (nextCountry && COUNTRIES[String(nextCountry)]) {
          setUserCountry(String(nextCountry));
        }
        if (nextTheme) setMapTheme(nextTheme as MapThemeType);
      }

      const restoredSpots = Array.isArray(parsed.s) ? parsed.s : parsed.spots;
      if (Array.isArray(restoredSpots) && restoredSpots.length > 0) {
        const cleanSpots = restoredSpots.filter((sp: Spot) => hasRealMediaOrValidSpot(sp));
        setSpots(cleanSpots);
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(cleanSpots));
        if (supabase) {
          for (const sp of cleanSpots) {
            try {
              await supabase.from('spots').upsert(spotToSupabaseRow(sp), { onConflict: 'id' });
            } catch {}
          }
        }
      }

      const restoredFriends = Array.isArray(parsed.f) ? parsed.f : parsed.friendsList;
      if (Array.isArray(restoredFriends)) {
        setFriendsList(restoredFriends);
        localStorage.setItem('wap_friends_v13', JSON.stringify(restoredFriends));
      }

      const restoredLikes = Array.isArray(parsed.l) ? parsed.l : parsed.likedSpotIds;
      if (Array.isArray(restoredLikes)) {
        setLikedSpotIds(restoredLikes);
      }

      const restoredBlocks = Array.isArray(parsed.b) ? parsed.b : parsed.blockedUsers;
      if (Array.isArray(restoredBlocks)) {
        setBlockedUsers(restoredBlocks);
      }

      const effectiveNick = (restoredNickname || '').trim() || (restoredUserName || '').trim() || 'traveler';
      if (restoredUserName.trim()) {
        await registerSelfFriendDirectory(restoredUid, restoredFc, restoredUserName.trim(), effectiveNick, restoredBio, restoredAvatar, true);
        await fetchFriendsFromSupabase(restoredUid, restoredFc, true);
      }

      setIsRestoredAccountSession(true);
      localStorage.setItem('wap_onboarded_v1', 'true');
      setIsMapReady(true);
      setIsOnboarding(false);
      setIsTransferModalOpen(false);
      setRestoreCodeInput('');
      showToast('✅ 引き継ぎコードからデータを復元しました！');
    } catch {
      showWarning('⚠️ 引き継ぎコードを読み込めませんでした。文字が途切れていないかご確認ください。');
    }
  };

  const upsertFriendRowWithFallback = async (
    fullRow: Record<string, any>,
    basicRow: Record<string, any>
  ): Promise<{ ok: boolean; errorMsg: string }> => {
    if (!supabase) {
      return { ok: false, errorMsg: 'Supabase not configured' };
    }
    const { error } = await supabase.from('friends').upsert(fullRow, { onConflict: 'id' });
    if (!error) {
      return { ok: true, errorMsg: '' };
    }
    const { error: retryErr } = await supabase.from('friends').upsert(basicRow, { onConflict: 'id' });
    if (!retryErr) {
      return { ok: true, errorMsg: '' };
    }
    return {
      ok: false,
      errorMsg: retryErr.message || error.message || 'DB error',
    };
  };

  const handleAddFriendByCode = async (rawInput: string) => {
    if (isAddingFriend) return;
    const parsedQr = parseFriendQrPayload(rawInput);
    const normalizedCode = parsedQr.code;

    if (!normalizedCode || !/^WAP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizedCode)) {
      showWarning('⚠️ フレンドコードは「WAP-XXXX-XXXX」の形式で入力してください。');
      return;
    }

    if (normalizedCode === normalizeFriendCode(myFriendCode)) {
      showWarning('⚠️ 自分自身のフレンドコードは追加できません。');
      return;
    }

    const existingRelation = friendsList.find(
      (f) => normalizeFriendCode(f.friendCode) === normalizedCode
    );
    if (existingRelation) {
      showToast(`ℹ️ 「${normalizedCode}」は既にフレンドまたは申請済みです`);
      setManualFriendCodeInput('');
      setIsScanQrOpen(false);
      return;
    }

    setIsAddingFriend(true);
    try {
      let targetUserId = parsedQr.userId;
      let targetUserName = parsedQr.name || normalizedCode;
      let targetAvatar = '';
      let targetBio = '';
      let targetPostsCount = 0;

      if (supabase) {
        const { data: selfRows, error: lookupErr } = await supabase
          .from('friends')
          .select('*')
          .eq('owner_friend_code', normalizedCode)
          .limit(10);

        if (lookupErr) {
          showWarning(`⚠️ フレンド検索に失敗しました: ${lookupErr.message}`);
          return;
        }

        if (Array.isArray(selfRows) && selfRows.length > 0) {
          const selfRow =
            selfRows.find((r: any) => String(r.id || '').startsWith('self_')) || selfRows[0];
          targetUserId = String(selfRow.owner_user_id || targetUserId || '');
          targetUserName = String(
            selfRow.owner_nickname ||
            selfRow.friend_name ||
            selfRow.owner_user_name ||
            targetUserName
          );
          targetAvatar = String(selfRow.friend_avatar || '');
          targetBio = String(selfRow.friend_bio || targetBio);
          targetPostsCount = Number(selfRow.posts_count || 0);
        } else {
          const { data: fallbackRows } = await supabase
            .from('friends')
            .select('*')
            .eq('friend_code', normalizedCode)
            .limit(10);
          if (Array.isArray(fallbackRows) && fallbackRows.length > 0) {
            const matchedRow = fallbackRows[0];
            targetUserId = String(matchedRow.friend_user_id || matchedRow.owner_user_id || targetUserId || '');
            targetUserName = String(
              matchedRow.friend_nickname ||
              matchedRow.friend_name ||
              matchedRow.owner_user_name ||
              targetUserName
            );
            targetAvatar = String(matchedRow.friend_avatar || '');
            targetBio = String(matchedRow.friend_bio || targetBio);
            targetPostsCount = Number(matchedRow.posts_count || 0);
          }
        }

        const effectiveNick = displayName;
        const sentId = `${currentUserId}_${normalizedCode}`;
        const receivedId = `${targetUserId || normalizedCode}_${myFriendCode}`;

        const sentBasic = {
          id: sentId,
          owner_user_id: currentUserId,
          owner_user_name: (savedUserName || userName).trim() || effectiveNick,
          owner_friend_code: myFriendCode,
          friend_user_id: targetUserId,
          friend_name: targetUserName,
          friend_code: normalizedCode,
          friend_avatar: targetAvatar,
          friend_bio: targetBio,
          posts_count: targetPostsCount,
          status: 'pending_sent',
        };
        const sentFull = {
          ...sentBasic,
          owner_nickname: effectiveNick,
          friend_nickname: targetUserName,
        };

        const sentRes = await upsertFriendRowWithFallback(sentFull, sentBasic);
        if (!sentRes.ok) {
          showWarning(`⚠️ フレンド申請の送信に失敗しました: ${sentRes.errorMsg}`);
          return;
        }

        const receivedBasic = {
          id: receivedId,
          owner_user_id: targetUserId || normalizedCode,
          owner_user_name: targetUserName,
          owner_friend_code: normalizedCode,
          friend_user_id: currentUserId,
          friend_name: effectiveNick,
          friend_code: myFriendCode,
          friend_avatar: userAvatar || '',
          friend_bio: userBio || '',
          posts_count: mySpots.length,
          status: 'pending_received',
        };
        const receivedFull = {
          ...receivedBasic,
          owner_nickname: targetUserName,
          friend_user_name: (savedUserName || userName).trim() || effectiveNick,
          friend_nickname: effectiveNick,
        };

        const receivedRes = await upsertFriendRowWithFallback(receivedFull, receivedBasic);
        if (!receivedRes.ok) {
          showWarning(`⚠️ 相手側への申請登録に失敗しました: ${receivedRes.errorMsg}`);
          return;
        }
      }

      const matchedSpotsCount = spots.filter(
        (s) => (targetUserId && s.userId === targetUserId) || (targetUserName && s.userName === targetUserName)
      ).length;

      setFriendsList((prev) => [
        ...prev,
        {
          id: `${currentUserId}_${normalizedCode}`,
          userId: targetUserId,
          friendCode: normalizedCode,
          name: targetUserName,
          avatar: targetAvatar,
          bio: targetBio,
          postsCount: matchedSpotsCount || targetPostsCount,
          status: 'pending_sent',
        },
      ]);

      setManualFriendCodeInput('');
      setIsScanQrOpen(false);
      showToast(`📨 「${targetUserName}（${normalizedCode}）」にフレンド申請を送りました`);
    } finally {
      setIsAddingFriend(false);
    }
  };

  const findBothSidesFriendRowIds = async (target: FriendUser): Promise<string[]> => {
    const ids = new Set<string>();
    if (target.id) ids.add(target.id);
    const normTargetCode = normalizeFriendCode(target.friendCode);
    const normMyCode = normalizeFriendCode(myFriendCode);

    if (normTargetCode && currentUserId) {
      ids.add(`${currentUserId}_${normTargetCode}`);
    }
    if (normMyCode && (target.userId || normTargetCode)) {
      ids.add(`${target.userId || normTargetCode}_${normMyCode}`);
    }

    if (!supabase) return Array.from(ids);

    try {
      const { data, error } = await supabase.from('friends').select('*').limit(500);
      if (!error && Array.isArray(data)) {
        data.forEach((row: any) => {
          const rowId = String(row.id || '');
          if (!rowId) return;
          const rOwnerId = String(row.owner_user_id || '');
          const rFriendId = String(row.friend_user_id || '');
          const rOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rFriendCode = normalizeFriendCode(String(row.friend_code || ''));

          const involvesMe =
            rOwnerId === currentUserId ||
            rFriendId === currentUserId ||
            (normMyCode && (rOwnerCode === normMyCode || rFriendCode === normMyCode));

          const involvesTarget =
            (normTargetCode && (rOwnerCode === normTargetCode || rFriendCode === normTargetCode)) ||
            (target.userId && (rOwnerId === target.userId || rFriendId === target.userId));

          if ((involvesMe && involvesTarget) || rowId === target.id) {
            ids.add(rowId);
          }
        });
      }
    } catch {}

    return Array.from(ids);
  };

  const handleApproveFriendRequest = async (target: FriendUser) => {
    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').update({ status: 'accepted' }).eq('id', id);
        if (error) {
          showWarning(`⚠️ フレンド承認に失敗しました: ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.map((f) =>
        normalizeFriendCode(f.friendCode) === normalizedCode || f.id === target.id
          ? { ...f, status: 'accepted' }
          : f
      )
    );

    showToast(`🎉 「${target.name}」さんとフレンドになりました！`);
  };

  const handleCancelOrDeclineFriendRequest = async (target: FriendUser, isSentByMe: boolean) => {
    const confirmMsg = isSentByMe
      ? `「${target.name}（${target.friendCode}）」へのフレンド申請を取り消しますか？`
      : `「${target.name}（${target.friendCode}）」からのフレンド申請を拒否しますか？`;
    if (!window.confirm(confirmMsg)) return;

    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').delete().eq('id', id);
        if (error) {
          showWarning(`⚠️ 申請の取り消しに失敗しました: ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.filter(
        (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
      )
    );

    showToast(isSentByMe ? '✓ フレンド申請を取り消しました' : '✓ フレンド申請を拒否しました');
  };

  const handleRemoveFriendWithConfirm = async (target: FriendUser) => {
    const confirmed = window.confirm(`「${target.name}（${target.friendCode}）」をフレンドから削除しますか？`);
    if (!confirmed) return;

    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').delete().eq('id', id);
        if (error) {
          showWarning(`⚠️ フレンド削除に失敗しました: ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.filter(
        (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
      )
    );
    if (selectedFriend && (selectedFriend.id === target.id || normalizeFriendCode(selectedFriend.friendCode) === normalizedCode)) {
      setSelectedFriend(null);
    }

    showToast(`🗑️ 「${target.name}」さんをフレンドから削除しました`);
  };

  const handleSaveProfileWithValidation = async (closeModalOnSuccess: boolean): Promise<boolean> => {
    if (isSavingProfile) return false;

    const trimmedNick = nickname.trim().normalize('NFKC');
    if (!trimmedNick || trimmedNick.length < 1 || trimmedNick.length > 20) {
      showWarning('⚠️ ニックネームは1〜20文字で入力してください。');
      return false;
    }

    const checkNick = checkSpamAndInappropriateContent(trimmedNick);
    if (checkNick.isViolating) {
      showWarning(checkNick.reason);
      return false;
    }

    const checkBio = checkSpamAndInappropriateContent(userBio);
    if (checkBio.isViolating) {
      showWarning(checkBio.reason);
      return false;
    }

    const nameValidation = validateUniqueUserName(
      userName,
      spots,
      friendsList,
      myOwnerIds,
      remoteTakenUserNames,
      myFriendCode
    );
    if (!nameValidation.ok) {
      showWarning(nameValidation.reason);
      return false;
    }

    const isChangingExistingUsername =
      Boolean(savedUserName) && nameValidation.normalizedName !== savedUserName;

    if (isChangingExistingUsername) {
      const nowTs = Date.now();
      const cutoff = nowTs - USERNAME_CHANGE_WINDOW_MS;
      const recentChanges = usernameChangeTimestamps.filter((ts) => ts > cutoff);
      if (recentChanges.length >= USERNAME_CHANGE_MAX_COUNT) {
        showWarning('⚠️ ユーザー名の変更は14日間に2回までです。期間経過後に再度お試しください。');
        return false;
      }
      const nextHistory = [...recentChanges, nowTs];
      setUsernameChangeTimestamps(nextHistory);
      try {
        localStorage.setItem('wap_username_change_history_v1', JSON.stringify(nextHistory));
      } catch {}
    }

    setIsSavingProfile(true);
    try {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setUserName(nameValidation.normalizedName);
      setSavedUserName(nameValidation.normalizedName);
      setNickname(trimmedNick);

      Promise.race([
        (async () => {
          await registerSelfFriendDirectory(
            currentUserId,
            myFriendCode,
            nameValidation.normalizedName,
            trimmedNick,
            userBio,
            userAvatar,
            true
          );
          await fetchFriendsFromSupabase(currentUserId, myFriendCode, true);
        })(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]).catch(() => {});

      if (closeModalOnSuccess) {
        setIsEditProfileOpen(false);
        showToast('✨ プロフィールを保存しました');
      }
      return true;
    } finally {
      setIsSavingProfile(false);
    }
  };
  // --- 関数定義 ---
  const t = (key: string) => dict[key] || buildDictionaryForLang('ja')[key] || key;

  const getSpotAvatarSrc = (spot: Spot): string => {
    if (isMyOwnedSpot(spot)) {
      return userAvatar || spot.userAvatar || '';
    }
    return spot.userAvatar || '';
  };

  const getCommentAvatarSrc = (comment: CommentItem): string => {
    const isSelf =
      (comment.userId && myOwnerIds.has(comment.userId)) ||
      (Boolean(userName) && comment.userName === userName) ||
      (Boolean(nickname) && comment.userName === nickname);
    if (isSelf) {
      return userAvatar || comment.userAvatar || '';
    }
    return comment.userAvatar || '';
  };

  const getSpotAuthorHandleLabel = (spot: Spot): string => {
    if (isMyOwnedSpot(spot) && (savedUserName || userName).trim()) return `@${(savedUserName || userName).trim()}`;
    const rawHandle = (spot.userHandle || '').trim();
    if (rawHandle) return `@${rawHandle}`;
    return `@${(spot.userName || 'traveler').trim()}`;
  };

  const getSpotAuthorBadgeLabel = (spot: Spot): string => {
    if (spot.isOfficial) return '👑 公式ガイド';
    if (isMyOwnedSpot(spot)) return userRank.title;
    if (spot.userBadge) return spot.userBadge;
    return '🎒 トラベラー';
  };

  const getCommentDisplayName = (c: CommentItem, spot: Spot): string => {
    const isSelf =
      (c.userId && myOwnerIds.has(c.userId)) ||
      (Boolean(userName) && c.userName === userName) ||
      (Boolean(nickname) && c.userName === nickname);
    if (isSelf) return displayName;
    if (c.nickname && c.nickname.trim()) return c.nickname.trim();
    if (c.userId && c.userId === spot.userId && spot.userName) return spot.userName;
    return c.userName || 'traveler';
  };

  const isAuthorOfSpot = (c: CommentItem, spot: Spot): boolean => {
    if (c.userId && spot.userId && c.userId === spot.userId) return true;
    if (
      isMyOwnedSpot(spot) &&
      ((c.userId && myOwnerIds.has(c.userId)) ||
        c.userName === displayName ||
        (Boolean(nickname) && c.userName === nickname) ||
        (Boolean(userName) && c.userName === userName))
    ) {
      return true;
    }
    return false;
  };

  const isSpotVisibleForUser = (s: Spot) => {
    if (!hasRealMediaOrValidSpot(s)) return false;
    if (deletedSpotIds.includes(s.id)) return false;
    if (deletedUserIds.includes(s.userId)) return false;
    if (blockedUsers.includes(s.userId) || blockedUsers.includes(s.userName) || (s.userHandle && blockedUsers.includes(s.userHandle))) return false;
    if (reportedSpotIds.includes(s.id)) return false;
    if ((s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD) return false;
    return true;
  };

  const isCommentVisibleForUser = (c: CommentItem) => {
    if (reportedCommentIds.includes(c.id)) return false;
    if (c.userId && (blockedUsers.includes(c.userId) || deletedUserIds.includes(c.userId))) return false;
    if (c.userName && blockedUsers.includes(c.userName)) return false;
    if (c.nickname && blockedUsers.includes(c.nickname)) return false;
    return true;
  };

  const showToast = (msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(String(msg || ''));
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  const showWarning = (msg: string) => {
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    setWarningMessage(String(msg || ''));
    warningTimerRef.current = setTimeout(() => {
      setWarningMessage(null);
      warningTimerRef.current = null;
    }, 3200);
  };

  const handleOpenNotificationsModal = () => {
    setNotificationsList((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      try {
        localStorage.setItem('wap_notifications_list_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    setIsNotificationsOpen(true);
  };

  const handleRequestDeviceNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showWarning('⚠️ お使いのブラウザは端末のバナー通知に対応していません。');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);
      if (perm === 'granted') {
        showToast('✅ 携帯・端末バナー通知をオンにしました');
        triggerDeviceBannerNotification(
          'wap',
          'いいね・コメント・ランクイン・申請・通報の通知バナーが有効になりました',
          'wap-test'
        );
      } else {
        showWarning('⚠️ 通知を表示するにはブラウザまたは端末の設定で通知を許可してください。');
      }
    } catch {
      showWarning('⚠️ 通知設定の更新に失敗しました。端末の設定をご確認ください。');
    }
  };

  const pushAppNotification = (
    kind: NotificationKind,
    title: string,
    body: string,
    actorName: string,
    targetSpotId?: string,
    customId?: string,
    forceRecord = false
  ) => {
    if (!notificationsEnabled && !forceRecord) return;
    const item: AppNotificationItem = {
      id: customId || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      kind,
      title,
      body,
      actorName,
      targetSpotId,
      createdAt: formatZeroPaddedDate(new Date()),
      read: false,
    };
    setNotificationsList((prev) => {
      if (customId && prev.some((existing) => existing.id === customId)) return prev;
      const next = [item, ...prev].slice(0, 50);
      try {
        localStorage.setItem('wap_notifications_list_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    if (notificationsEnabled) {
      triggerDeviceBannerNotification(`wap: ${title}`, body, item.id);
    }
  };

  const getSpotMediaItems = (spot: Spot): MediaItem[] => {
    if (spot.mediaList && spot.mediaList.length > 0) {
      return spot.mediaList;
    }
    return [
      {
        fileUrl: spot.fileUrl,
        thumbUrl: spot.thumbUrl || spot.fileUrl,
        fileType: spot.fileType,
        fileName: spot.fileName || 'media',
        title: spot.title,
        description: spot.description,
        createdAt: spot.createdAt,
        isExifLocation: spot.isExifLocation,
      },
    ];
  };

  const openFullscreenMedia = (items: MediaItem[], startIndex: number, title: string) => {
    if (!items || items.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(items.length - 1, startIndex));
    setFullscreenZoom(1);
    setFullscreenPan({ x: 0, y: 0 });
    setFullscreenMediaInfo({ items, index: clampedIdx, title });
  };

  const handleSelectLanguageWithNotice = (nextLangCode: string) => {
    setUserLangCode(nextLangCode);
    const langInfo = LANGUAGES[nextLangCode];
    if (langInfo) {
      showToast(`🌐 表示言語を「${langInfo.nativeName}」に変更しました`);
    }
  };

  const getSpotDistanceBadgeText = (spot: Spot): string => {
    if (!userGpsCoords) return '';
    const [refLat, refLon] = userGpsCoords;
    const km = calculateDistanceKm(refLat, refLon, spot.lat, spot.lon);
    const distStr = formatDistanceLabel(km);
    if (!distStr) return '';
    return `現在地から約${distStr}`;
  };

  const buildCompactBackupCode = (): string => {
    return encodeCompactTransferCode({
      app: 'wap',
      v: 1,
      p: {
        uid: currentUserId,
        fc: myFriendCode,
        un: savedUserName || userName,
        nn: nickname,
        ub: userBio,
        ua: userAvatar,
        ul: userLangCode,
        uc: userCountry,
        mt: mapTheme,
      },
      s: spots,
      f: friendsList,
      l: likedSpotIds,
      b: blockedUsers,
    });
  };

  const handleOpenDataTransferModal = () => {
    setBackupCodeText(buildCompactBackupCode());
    setIsTransferModalOpen(true);
  };

  const handleDownloadBackupJson = () => {
    try {
      const code = buildCompactBackupCode();
      setBackupCodeText(code);
      const blob = new Blob([code], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wap-transfer-${userName || nickname || 'traveler'}-${formatZeroPaddedDate(new Date()).replace(/\//g, '')}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('💾 引き継ぎバックアップファイルを保存しました');
    } catch {
      showWarning('⚠️ バックアップファイルの保存に失敗しました。');
    }
  };

  const syncSpotToSupabase = async (spot: Spot): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const { error } = await supabase
        .from('spots')
        .upsert(spotToSupabaseRow(spot), { onConflict: 'id' });
      if (!error) {
        return true;
      }
      console.log('Supabase spot upsert fallback:', error.message);
    } catch (err) {
      console.log('Supabase spot sync error:', err);
    }
    return false;
  };

  const registerSelfFriendDirectory = async (
    uid: string,
    fCode: string,
    uName: string,
    nick: string,
    uBio: string,
    uAvatar: string,
    silentWarning = false
  ): Promise<boolean> => {
    if (!supabase || !uid || !fCode) return false;
    const trimmedUName = (uName || '').trim();
    const trimmedNick = (nick || '').trim() || trimmedUName;
    if (!trimmedUName && !trimmedNick) return false;

    const basicPayload = {
      id: `self_${uid}`,
      owner_user_id: uid,
      owner_user_name: trimmedUName || trimmedNick,
      owner_friend_code: fCode,
      friend_user_id: uid,
      friend_name: trimmedNick || trimmedUName,
      friend_code: fCode,
      friend_avatar: uAvatar || '',
      friend_bio: uBio || '',
      posts_count: 0,
      status: 'accepted',
    };

    try {
      const fullPayload: Record<string, any> = {
        ...basicPayload,
        owner_nickname: trimmedNick || trimmedUName,
        friend_user_name: trimmedUName || trimmedNick,
        friend_nickname: trimmedNick || trimmedUName,
      };
      const { error } = await supabase.from('friends').upsert(fullPayload, { onConflict: 'id' });
      if (!error) return true;

      const { error: retryErr } = await supabase.from('friends').upsert(basicPayload, { onConflict: 'id' });
      if (!retryErr) return true;

      if (!silentWarning) showWarning(`⚠️ プロフィール同期に失敗しました: ${retryErr.message || error.message}`);
      return false;
    } catch (err: any) {
      try {
        const { error: retryErr } = await supabase.from('friends').upsert(basicPayload, { onConflict: 'id' });
        if (!retryErr) return true;
        if (!silentWarning) showWarning(`⚠️ プロフィール同期エラー: ${retryErr.message || err?.message || '通信エラー'}`);
      } catch {
        if (!silentWarning) showWarning('⚠️ 通信エラーのためプロフィールを同期できませんでした。');
      }
      return false;
    }
  };

  const fetchFriendsFromSupabase = async (uid: string, fCode: string, silentWarning = false) => {
    if (!supabase || !uid) return;
    const normMyCode = normalizeFriendCode(fCode);
    try {
      const { data: allRows, error: allErr } = await supabase.from('friends').select('*').limit(400);
      if (allErr) {
        if (!silentWarning) showWarning(`⚠️ フレンド情報の取得に失敗しました: ${allErr.message}`);
        return;
      }
      if (Array.isArray(allRows)) {
        const takenNames = new Set<string>();
        allRows.forEach((row: any) => {
          const rowOwnerId = String(row.owner_user_id || '');
          const rowFriendId = String(row.friend_user_id || '');
          const rowOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rowFriendCode = normalizeFriendCode(String(row.friend_code || ''));
          const isSelfRecord =
            rowOwnerId === uid ||
            rowFriendId === uid ||
            (normMyCode && (rowOwnerCode === normMyCode || rowFriendCode === normMyCode));

          if (!isSelfRecord) {
            if (row.owner_user_name) {
              takenNames.add(String(row.owner_user_name).trim().normalize('NFKC').toLowerCase());
            }
            if (row.friend_user_name) {
              takenNames.add(String(row.friend_user_name).trim().normalize('NFKC').toLowerCase());
            }
          }
        });
        setRemoteTakenUserNames(takenNames);

        const relatedRows = allRows.filter((row: any) => {
          const rowOwnerId = String(row.owner_user_id || '');
          const rowFriendId = String(row.friend_user_id || '');
          const rowOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rowFriendCode = normalizeFriendCode(String(row.friend_code || ''));
          return (
            rowOwnerId === uid ||
            rowFriendId === uid ||
            (normMyCode && (rowOwnerCode === normMyCode || rowFriendCode === normMyCode))
          );
        });

        const mapped: FriendUser[] = [];
        relatedRows.forEach((row: any) => {
          const rowOwnerId = String(row.owner_user_id || '');
          const rowFriendId = String(row.friend_user_id || '');
          const rowOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rowFriendCode = normalizeFriendCode(String(row.friend_code || ''));

          const isSelfRow =
            rowOwnerId === uid &&
            rowFriendId === uid &&
            rowOwnerCode === normMyCode &&
            rowFriendCode === normMyCode;
          if (isSelfRow) return;

          const isMyOwnerRow = rowOwnerId === uid || (normMyCode && rowOwnerCode === normMyCode);
          const isIncomingForMe =
            (rowFriendId === uid || (normMyCode && rowFriendCode === normMyCode)) && !isMyOwnerRow;

          const otherUserId = isIncomingForMe ? rowOwnerId : rowFriendId;
          const otherCode = isIncomingForMe ? rowOwnerCode : rowFriendCode;
          const otherNick = isIncomingForMe
            ? (row.owner_nickname || row.owner_user_name || rowOwnerCode || 'Friend')
            : (row.friend_nickname || row.friend_name || row.friend_user_name || rowFriendCode || 'Friend');
          const otherUserName = isIncomingForMe
            ? (row.owner_user_name || '')
            : (row.friend_user_name || '');

          if (!otherCode && !otherUserId && otherNick === 'Friend') return;
          if (otherUserId === uid && otherCode === normMyCode) return;

          const rawStatus = String(row.status || 'accepted');
          let normalizedStatus: FriendRelationStatus = 'accepted';
          if (isIncomingForMe) {
            normalizedStatus = rawStatus === 'accepted' ? 'accepted' : 'pending_received';
          } else {
            normalizedStatus =
              rawStatus === 'pending_sent' || rawStatus === 'pending_received'
                ? rawStatus
                : 'accepted';
          }

          mapped.push({
            id: row.id || `f_${otherCode || otherUserId || otherNick}`,
            userId: otherUserId || '',
            userName: otherUserName,
            friendCode: otherCode || '',
            name: otherNick,
            avatar: row.friend_avatar || '',
            bio: row.friend_bio || '',
            postsCount: Number(row.posts_count || 0),
            status: normalizedStatus,
          });
        });

        setFriendsList((prev) => {
          const validKeys = new Set<string>();
          mapped.forEach((f) => {
            const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
            if (key) validKeys.add(key);
          });

          const byKey = new Map<string, FriendUser>();
          prev.forEach((f) => {
            const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
            if (key && validKeys.has(key)) {
              byKey.set(key, f);
            }
          });
          mapped.forEach((f) => {
            const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
            const existing = byKey.get(key);
            if (existing) {
              const priority: Record<FriendRelationStatus, number> = {
                accepted: 3,
                pending_received: 2,
                pending_sent: 1,
              };
              const exStatus = existing.status || 'accepted';
              const nextStatus = f.status || 'accepted';
              const chosenStatus =
                priority[nextStatus] >= priority[exStatus] ? nextStatus : exStatus;
              byKey.set(key, {
                ...existing,
                ...f,
                name: f.name && f.name !== f.friendCode ? f.name : existing.name,
                userName: f.userName || existing.userName,
                status: chosenStatus,
              });
            } else if (key) {
              byKey.set(key, f);
            }
          });
          return Array.from(byKey.values());
        });
      }
    } catch (err: any) {
      if (!silentWarning) showWarning(`⚠️ フレンド同期エラー: ${err?.message || '通信エラー'}`);
    }
  };

  const flushPendingSpotsQueue = async () => {
    if (!supabase || typeof window === 'undefined') return;
    try {
      const rawQueue = localStorage.getItem('wap_pending_spots_queue_v1');
      if (!rawQueue) return;
      const queue = JSON.parse(rawQueue);
      if (!Array.isArray(queue) || queue.length === 0) return;

      const { error } = await supabase.from('spots').upsert(queue, { onConflict: 'id' });
      if (!error) {
        localStorage.removeItem('wap_pending_spots_queue_v1');
      }
    } catch {}
  };

  const flushPendingReportsQueue = async () => {
    if (!supabase || typeof window === 'undefined') return;
    try {
      const rawQueue = localStorage.getItem('wap_pending_reports_queue_v1');
      if (!rawQueue) return;
      const queue = JSON.parse(rawQueue);
      if (!Array.isArray(queue) || queue.length === 0) return;

      const { error } = await supabase.from('reports').insert(queue);
      if (!error) {
        localStorage.removeItem('wap_pending_reports_queue_v1');
      }
    } catch {}
  };

  const handleRestoreFromBackupCode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      showWarning('⚠️ 「WAP1-」から始まる引き継ぎコードを入力してください。');
      return;
    }
    try {
      const parsed = decodeCompactTransferCode(trimmed);
      if (!parsed || typeof parsed !== 'object') {
        showWarning('⚠️ 引き継ぎコードの形式が正しくありません。コピー内容をご確認ください。');
        return;
      }

      const prof = parsed.p || parsed.profile;
      let restoredUid = currentUserId;
      let restoredFc = myFriendCode;
      let restoredUserName = userName;
      let restoredNickname = nickname;
      let restoredBio = userBio;
      let restoredAvatar = userAvatar;

      if (prof) {
        const nextUid = prof.uid || prof.userId;
        const nextFc = prof.fc || prof.friendCode;
        const nextName = prof.un || prof.userName;
        const nextNick = prof.nn ?? prof.nickname ?? prof.un ?? prof.userName;
        const nextBio = prof.ub ?? prof.userBio;
        const nextAvatar = prof.ua ?? prof.userAvatar;
        const nextLang = prof.ul || prof.userLangCode;
        const nextCountry = prof.uc || prof.userCountry;
        const nextTheme = prof.mt || prof.mapTheme;

        if (nextUid) {
          restoredUid = String(nextUid);
          setCurrentUserId(restoredUid);
          localStorage.setItem('wap_device_user_id_v1', restoredUid);
        }
        if (nextFc) {
          restoredFc = normalizeFriendCode(String(nextFc));
          setMyFriendCode(restoredFc);
          localStorage.setItem('wap_my_friend_code_v1', restoredFc);
        }
        if (nextName) {
          restoredUserName = sanitizeUsernameInput(String(nextName));
          setUserName(restoredUserName);
          setSavedUserName(restoredUserName);
        }
        if (typeof nextNick === 'string') {
          restoredNickname = String(nextNick);
          setNickname(restoredNickname);
        }
        if (typeof nextBio === 'string') {
          restoredBio = nextBio;
          setUserBio(restoredBio);
        }
        if (typeof nextAvatar === 'string') {
          restoredAvatar = nextAvatar;
          setUserAvatar(restoredAvatar);
        }
        if (nextLang) setUserLangCode(String(nextLang));
        if (nextCountry && COUNTRIES[String(nextCountry)]) {
          setUserCountry(String(nextCountry));
        }
        if (nextTheme) setMapTheme(nextTheme as MapThemeType);
      }

      const restoredSpots = Array.isArray(parsed.s) ? parsed.s : parsed.spots;
      if (Array.isArray(restoredSpots) && restoredSpots.length > 0) {
        const cleanSpots = restoredSpots.filter((sp: Spot) => hasRealMediaOrValidSpot(sp));
        setSpots(cleanSpots);
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(cleanSpots));
        if (supabase) {
          for (const sp of cleanSpots) {
            try {
              await supabase.from('spots').upsert(spotToSupabaseRow(sp), { onConflict: 'id' });
            } catch {}
          }
        }
      }

      const restoredFriends = Array.isArray(parsed.f) ? parsed.f : parsed.friendsList;
      if (Array.isArray(restoredFriends)) {
        setFriendsList(restoredFriends);
        localStorage.setItem('wap_friends_v13', JSON.stringify(restoredFriends));
      }

      const restoredLikes = Array.isArray(parsed.l) ? parsed.l : parsed.likedSpotIds;
      if (Array.isArray(restoredLikes)) {
        setLikedSpotIds(restoredLikes);
      }

      const restoredBlocks = Array.isArray(parsed.b) ? parsed.b : parsed.blockedUsers;
      if (Array.isArray(restoredBlocks)) {
        setBlockedUsers(restoredBlocks);
      }

      const effectiveNick = (restoredNickname || '').trim() || (restoredUserName || '').trim() || 'traveler';
      if (restoredUserName.trim()) {
        await registerSelfFriendDirectory(restoredUid, restoredFc, restoredUserName.trim(), effectiveNick, restoredBio, restoredAvatar, true);
        await fetchFriendsFromSupabase(restoredUid, restoredFc, true);
      }

      setIsRestoredAccountSession(true);
      localStorage.setItem('wap_onboarded_v1', 'true');
      setIsMapReady(true);
      setIsOnboarding(false);
      setIsTransferModalOpen(false);
      setRestoreCodeInput('');
      showToast('✅ 引き継ぎコードからデータを復元しました！');
    } catch {
      showWarning('⚠️ 引き継ぎコードを読み込めませんでした。文字が途切れていないかご確認ください。');
    }
  };

  const upsertFriendRowWithFallback = async (
    fullRow: Record<string, any>,
    basicRow: Record<string, any>
  ): Promise<{ ok: boolean; errorMsg: string }> => {
    if (!supabase) {
      return { ok: false, errorMsg: 'Supabase not configured' };
    }
    const { error } = await supabase.from('friends').upsert(fullRow, { onConflict: 'id' });
    if (!error) {
      return { ok: true, errorMsg: '' };
    }
    const { error: retryErr } = await supabase.from('friends').upsert(basicRow, { onConflict: 'id' });
    if (!retryErr) {
      return { ok: true, errorMsg: '' };
    }
    return {
      ok: false,
      errorMsg: retryErr.message || error.message || 'DB error',
    };
  };

  const handleAddFriendByCode = async (rawInput: string) => {
    if (isAddingFriend) return;
    const parsedQr = parseFriendQrPayload(rawInput);
    const normalizedCode = parsedQr.code;

    if (!normalizedCode || !/^WAP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizedCode)) {
      showWarning('⚠️ フレンドコードは「WAP-XXXX-XXXX」の形式で入力してください。');
      return;
    }

    if (normalizedCode === normalizeFriendCode(myFriendCode)) {
      showWarning('⚠️ 自分自身のフレンドコードは追加できません。');
      return;
    }

    const existingRelation = friendsList.find(
      (f) => normalizeFriendCode(f.friendCode) === normalizedCode
    );
    if (existingRelation) {
      showToast(`ℹ️ 「${normalizedCode}」は既にフレンドまたは申請済みです`);
      setManualFriendCodeInput('');
      setIsScanQrOpen(false);
      return;
    }

    setIsAddingFriend(true);
    try {
      let targetUserId = parsedQr.userId;
      let targetUserName = parsedQr.name || normalizedCode;
      let targetAvatar = '';
      let targetBio = '';
      let targetPostsCount = 0;

      if (supabase) {
        const { data: selfRows, error: lookupErr } = await supabase
          .from('friends')
          .select('*')
          .eq('owner_friend_code', normalizedCode)
          .limit(10);

        if (lookupErr) {
          showWarning(`⚠️ フレンド検索に失敗しました: ${lookupErr.message}`);
          return;
        }

        if (Array.isArray(selfRows) && selfRows.length > 0) {
          const selfRow =
            selfRows.find((r: any) => String(r.id || '').startsWith('self_')) || selfRows[0];
          targetUserId = String(selfRow.owner_user_id || targetUserId || '');
          targetUserName = String(
            selfRow.owner_nickname ||
            selfRow.friend_name ||
            selfRow.owner_user_name ||
            targetUserName
          );
          targetAvatar = String(selfRow.friend_avatar || '');
          targetBio = String(selfRow.friend_bio || targetBio);
          targetPostsCount = Number(selfRow.posts_count || 0);
        } else {
          const { data: fallbackRows } = await supabase
            .from('friends')
            .select('*')
            .eq('friend_code', normalizedCode)
            .limit(10);
          if (Array.isArray(fallbackRows) && fallbackRows.length > 0) {
            const matchedRow = fallbackRows[0];
            targetUserId = String(matchedRow.friend_user_id || matchedRow.owner_user_id || targetUserId || '');
            targetUserName = String(
              matchedRow.friend_nickname ||
              matchedRow.friend_name ||
              matchedRow.owner_user_name ||
              targetUserName
            );
            targetAvatar = String(matchedRow.friend_avatar || '');
            targetBio = String(matchedRow.friend_bio || targetBio);
            targetPostsCount = Number(matchedRow.posts_count || 0);
          }
        }

        const effectiveNick = displayName;
        const sentId = `${currentUserId}_${normalizedCode}`;
        const receivedId = `${targetUserId || normalizedCode}_${myFriendCode}`;

        const sentBasic = {
          id: sentId,
          owner_user_id: currentUserId,
          owner_user_name: (savedUserName || userName).trim() || effectiveNick,
          owner_friend_code: myFriendCode,
          friend_user_id: targetUserId,
          friend_name: targetUserName,
          friend_code: normalizedCode,
          friend_avatar: targetAvatar,
          friend_bio: targetBio,
          posts_count: targetPostsCount,
          status: 'pending_sent',
        };
        const sentFull = {
          ...sentBasic,
          owner_nickname: effectiveNick,
          friend_nickname: targetUserName,
        };

        const sentRes = await upsertFriendRowWithFallback(sentFull, sentBasic);
        if (!sentRes.ok) {
          showWarning(`⚠️ フレンド申請の送信に失敗しました: ${sentRes.errorMsg}`);
          return;
        }

        const receivedBasic = {
          id: receivedId,
          owner_user_id: targetUserId || normalizedCode,
          owner_user_name: targetUserName,
          owner_friend_code: normalizedCode,
          friend_user_id: currentUserId,
          friend_name: effectiveNick,
          friend_code: myFriendCode,
          friend_avatar: userAvatar || '',
          friend_bio: userBio || '',
          posts_count: mySpots.length,
          status: 'pending_received',
        };
        const receivedFull = {
          ...receivedBasic,
          owner_nickname: targetUserName,
          friend_user_name: (savedUserName || userName).trim() || effectiveNick,
          friend_nickname: effectiveNick,
        };

        const receivedRes = await upsertFriendRowWithFallback(receivedFull, receivedBasic);
        if (!receivedRes.ok) {
          showWarning(`⚠️ 相手側への申請登録に失敗しました: ${receivedRes.errorMsg}`);
          return;
        }
      }

      const matchedSpotsCount = spots.filter(
        (s) => (targetUserId && s.userId === targetUserId) || (targetUserName && s.userName === targetUserName)
      ).length;

      setFriendsList((prev) => [
        ...prev,
        {
          id: `${currentUserId}_${normalizedCode}`,
          userId: targetUserId,
          friendCode: normalizedCode,
          name: targetUserName,
          avatar: targetAvatar,
          bio: targetBio,
          postsCount: matchedSpotsCount || targetPostsCount,
          status: 'pending_sent',
        },
      ]);

      setManualFriendCodeInput('');
      setIsScanQrOpen(false);
      showToast(`📨 「${targetUserName}（${normalizedCode}）」にフレンド申請を送りました`);
    } finally {
      setIsAddingFriend(false);
    }
  };

  const findBothSidesFriendRowIds = async (target: FriendUser): Promise<string[]> => {
    const ids = new Set<string>();
    if (target.id) ids.add(target.id);
    const normTargetCode = normalizeFriendCode(target.friendCode);
    const normMyCode = normalizeFriendCode(myFriendCode);

    if (normTargetCode && currentUserId) {
      ids.add(`${currentUserId}_${normTargetCode}`);
    }
    if (normMyCode && (target.userId || normTargetCode)) {
      ids.add(`${target.userId || normTargetCode}_${normMyCode}`);
    }

    if (!supabase) return Array.from(ids);

    try {
      const { data, error } = await supabase.from('friends').select('*').limit(500);
      if (!error && Array.isArray(data)) {
        data.forEach((row: any) => {
          const rowId = String(row.id || '');
          if (!rowId) return;
          const rOwnerId = String(row.owner_user_id || '');
          const rFriendId = String(row.friend_user_id || '');
          const rOwnerCode = normalizeFriendCode(String(row.owner_friend_code || ''));
          const rFriendCode = normalizeFriendCode(String(row.friend_code || ''));

          const involvesMe =
            rOwnerId === currentUserId ||
            rFriendId === currentUserId ||
            (normMyCode && (rOwnerCode === normMyCode || rFriendCode === normMyCode));

          const involvesTarget =
            (normTargetCode && (rOwnerCode === normTargetCode || rFriendCode === normTargetCode)) ||
            (target.userId && (rOwnerId === target.userId || rFriendId === target.userId));

          if ((involvesMe && involvesTarget) || rowId === target.id) {
            ids.add(rowId);
          }
        });
      }
    } catch {}

    return Array.from(ids);
  };

  const handleApproveFriendRequest = async (target: FriendUser) => {
    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').update({ status: 'accepted' }).eq('id', id);
        if (error) {
          showWarning(`⚠️ フレンド承認に失敗しました: ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.map((f) =>
        normalizeFriendCode(f.friendCode) === normalizedCode || f.id === target.id
          ? { ...f, status: 'accepted' }
          : f
      )
    );

    showToast(`🎉 「${target.name}」さんとフレンドになりました！`);
  };

  const handleCancelOrDeclineFriendRequest = async (target: FriendUser, isSentByMe: boolean) => {
    const confirmMsg = isSentByMe
      ? `「${target.name}（${target.friendCode}）」へのフレンド申請を取り消しますか？`
      : `「${target.name}（${target.friendCode}）」からのフレンド申請を拒否しますか？`;
    if (!window.confirm(confirmMsg)) return;

    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').delete().eq('id', id);
        if (error) {
          showWarning(`⚠️ 申請の取り消しに失敗しました: ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.filter(
        (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
      )
    );

    showToast(isSentByMe ? '✓ フレンド申請を取り消しました' : '✓ フレンド申請を拒否しました');
  };

  const handleRemoveFriendWithConfirm = async (target: FriendUser) => {
    const confirmed = window.confirm(`「${target.name}（${target.friendCode}）」をフレンドから削除しますか？`);
    if (!confirmed) return;

    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').delete().eq('id', id);
        if (error) {
          showWarning(`⚠️ フレンド削除に失敗しました: ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.filter(
        (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
      )
    );
    if (selectedFriend && (selectedFriend.id === target.id || normalizeFriendCode(selectedFriend.friendCode) === normalizedCode)) {
      setSelectedFriend(null);
    }

    showToast(`🗑️ 「${target.name}」さんをフレンドから削除しました`);
  };

  const handleSaveProfileWithValidation = async (closeModalOnSuccess: boolean): Promise<boolean> => {
    if (isSavingProfile) return false;

    const trimmedNick = nickname.trim().normalize('NFKC');
    if (!trimmedNick || trimmedNick.length < 1 || trimmedNick.length > 20) {
      showWarning('⚠️ ニックネームは1〜20文字で入力してください。');
      return false;
    }

    const checkNick = checkSpamAndInappropriateContent(trimmedNick);
    if (checkNick.isViolating) {
      showWarning(checkNick.reason);
      return false;
    }

    const checkBio = checkSpamAndInappropriateContent(userBio);
    if (checkBio.isViolating) {
      showWarning(checkBio.reason);
      return false;
    }

    const nameValidation = validateUniqueUserName(
      userName,
      spots,
      friendsList,
      myOwnerIds,
      remoteTakenUserNames,
      myFriendCode
    );
    if (!nameValidation.ok) {
      showWarning(nameValidation.reason);
      return false;
    }

    const isChangingExistingUsername =
      Boolean(savedUserName) && nameValidation.normalizedName !== savedUserName;

    if (isChangingExistingUsername) {
      const nowTs = Date.now();
      const cutoff = nowTs - USERNAME_CHANGE_WINDOW_MS;
      const recentChanges = usernameChangeTimestamps.filter((ts) => ts > cutoff);
      if (recentChanges.length >= USERNAME_CHANGE_MAX_COUNT) {
        showWarning('⚠️ ユーザー名の変更は14日間に2回までです。期間経過後に再度お試しください。');
        return false;
      }
      const nextHistory = [...recentChanges, nowTs];
      setUsernameChangeTimestamps(nextHistory);
      try {
        localStorage.setItem('wap_username_change_history_v1', JSON.stringify(nextHistory));
      } catch {}
    }

    setIsSavingProfile(true);
    try {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setUserName(nameValidation.normalizedName);
      setSavedUserName(nameValidation.normalizedName);
      setNickname(trimmedNick);

      Promise.race([
        (async () => {
          await registerSelfFriendDirectory(
            currentUserId,
            myFriendCode,
            nameValidation.normalizedName,
            trimmedNick,
            userBio,
            userAvatar,
            true
          );
          await fetchFriendsFromSupabase(currentUserId, myFriendCode, true);
        })(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]).catch(() => {});

      if (closeModalOnSuccess) {
        setIsEditProfileOpen(false);
        showToast('✨ プロフィールを保存しました');
      }
      return true;
    } finally {
      setIsSavingProfile(false);
    }
  };
  const resetPreviewToSafeCenter = () => {
    setPreviewScale(1);
    setPreviewOffset({ x: 0, y: 0 });
  };

  const applySafePreviewMove = (nextScale: number, rawOffset: { x: number; y: number }) => {
    const rect = previewBoxRef.current?.getBoundingClientRect();
    const w = rect?.width || 360;
    const h = rect?.height || 250;
    const clamped = clampPreviewTransform(nextScale, rawOffset, w, h);
    setPreviewScale(clamped.scale);
    setPreviewOffset(clamped.offset);
  };

  const handleStepCalendarMonth = (delta: number) => {
    const targetDate = new Date(calendarYear, calendarMonth - 1 + delta, 1);
    setCalendarYear(targetDate.getFullYear());
    setCalendarMonth(targetDate.getMonth() + 1);
  };

  const fetchSpots = async (forceReplaceFromCloud = false): Promise<boolean> => {
    if (!supabase) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
      return false;
    }
    try {
      await flushPendingSpotsQueue();
      await flushPendingReportsQueue();
      const fetchPromise = supabase
        .from('spots')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150);
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000));
      const res: any = await Promise.race([fetchPromise, timeoutPromise]);

      if (res && !res.error && Array.isArray(res.data)) {
        setIsOffline(false);
        setNetworkErrorNotice(null);
        const dbSpots: Spot[] = res.data
          .filter(
            (d: any) =>
              !deletedSpotIds.includes(d.id) &&
              !deletedUserIds.includes(d.user_id) &&
              (d.report_count || 0) < AUTO_HIDE_REPORT_THRESHOLD
          )
          .map((d: any) => {
            const firstM = Array.isArray(d.media_list) && d.media_list.length > 0 ? d.media_list[0] : undefined;
            const inferredExif = Boolean(firstM?.isExifLocation);
            return {
              id: d.id,
              userId: d.user_id,
              userName: d.user_name,
              userAvatar: d.user_avatar,
              isOfficial: d.is_official,
              isFeatured: d.is_featured,
              isFirstExplorer: d.is_first_explorer,
              viewsCount: d.views_count || 0,
              savedCount: d.saved_count || 0,
              title: d.title,
              description: d.description || '',
              fileName: d.file_name || 'image.jpg',
              fileUrl: d.file_url,
              thumbUrl: d.thumb_url || d.file_url,
              fileType: d.file_type || 'image',
              mediaList: d.media_list || [{ fileUrl: d.file_url, thumbUrl: d.thumb_url || d.file_url, fileType: d.file_type || 'image', fileName: d.file_name || 'image.jpg', createdAt: d.created_at ? formatZeroPaddedDate(new Date(d.created_at)) : formatZeroPaddedDate(new Date()), isExifLocation: inferredExif }],
              lat: Number(d.lat),
              lon: Number(d.lon),
              countryCode: d.country_code || 'JP',
              cityName: d.city_name || '',
              address: d.city_name || '',
              isExifLocation: inferredExif,
              category: d.category || 'view',
              scopes: d.scopes || ['world', 'friends', 'my'],
              hasParking: d.has_parking || false,
              isPetFriendly: d.is_pet_friendly || false,
              tags: d.tags || extractHashtags(d.description || ''),
              seasonalTags: d.seasonal_tags || [],
              season: d.season || undefined,
              comments: d.comments || [],
              reportCount: d.report_count || 0,
              createdAt: d.created_at ? formatZeroPaddedDate(new Date(d.created_at)) : formatZeroPaddedDate(new Date()),
            };
          })
          .filter((sp: Spot) => hasRealMediaOrValidSpot(sp));

        setSpots((prev) => {
          const validPrev = prev.filter((sp) => hasRealMediaOrValidSpot(sp));
          if (forceReplaceFromCloud) {
            const localOnlySpots = validPrev.filter(
              (s) =>
                isMyOwnedSpot(s) &&
                !dbSpots.some((dbItem) => dbItem.id === s.id) &&
                !deletedSpotIds.includes(s.id)
            );
            const merged = [...localOnlySpots, ...dbSpots];
            try {
              localStorage.setItem('wap_local_spots_v13', JSON.stringify(merged));
            } catch {}
            return merged;
          }

          if (dbSpots.length === 0) return validPrev;
          const map = new Map<string, Spot>();
          validPrev.forEach((s) => {
            if (!deletedSpotIds.includes(s.id) && !deletedUserIds.includes(s.userId)) {
              map.set(s.id, s);
            }
          });
          dbSpots.forEach((s) => {
            const existing = map.get(s.id);
            map.set(s.id, {
              ...s,
              address: existing?.address || s.address || s.cityName,
              isExifLocation: existing?.isExifLocation ?? s.isExifLocation,
            });
          });
          const merged = Array.from(map.values());
          try {
            localStorage.setItem('wap_local_spots_v13', JSON.stringify(merged));
          } catch {}
          return merged;
        });
        return true;
      }
      return false;
    } catch (err) {
      console.log('Supabase sync fallback used:', err);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
        setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
      } else {
        setNetworkErrorNotice('通信が不安定なため一部データを読み込めませんでした');
      }
      return false;
    }
  };

  const handleHeaderLatestReload = async () => {
    if (isRefreshingLatest) return;
    setIsRefreshingLatest(true);
    try {
      const synced = await fetchSpots(true);
      await fetchFriendsFromSupabase(currentUserId, myFriendCode, true);
      if (synced) {
        showToast('🔄 最新の投稿・フレンド情報に更新しました');
      } else {
        showWarning('⚠️ 最新の情報を取得できませんでした。通信環境をご確認ください。');
      }
    } finally {
      setIsRefreshingLatest(false);
    }
  };

  const searchPlacesByQuery = async (rawQuery: string): Promise<PlaceSuggestion[]> => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return [];
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
      throw new Error('offline');
    }
    const apiLang = userLangCode === 'zh_tw' ? 'zh-TW' : userLangCode;
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(trimmed)}&accept-language=${encodeURIComponent(apiLang)}&limit=8&addressdetails=1`
    );
    if (!res.ok) {
      throw new Error('network error');
    }
    const data = await res.json();
    setIsOffline(false);
    setNetworkErrorNotice(null);
    return Array.isArray(data) ? data : [];
  };

  const reverseGeocodeAddress = async (lat: number, lon: number): Promise<string> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return '';
      const apiLang = userLangCode === 'zh_tw' ? 'zh-TW' : userLangCode;
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=${encodeURIComponent(apiLang)}&zoom=16`
      );
      if (!res.ok) return '';
      const data = await res.json();
      const addr = data?.address;
      if (addr) {
        const parts = [
          addr.province || addr.state || addr.region,
          addr.city || addr.town || addr.village || addr.county,
          addr.suburb || addr.neighbourhood || addr.quarter || addr.road,
        ].filter(Boolean);
        if (parts.length > 0) {
          return parts.join('');
        }
      }
      if (typeof data?.display_name === 'string' && data.display_name.trim()) {
        return data.display_name.split(',').slice(0, 3).reverse().join('').trim();
      }
    } catch {}
    return '';
  };

  const handleRetryNetwork = async () => {
    setIsRetryingNetwork(true);
    const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
    setIsOffline(!onlineNow);
    await fetchSpots(true);
    await fetchFriendsFromSupabase(currentUserId, myFriendCode, true);
    if (mapSearchKeyword.trim() && !mapSearchKeyword.startsWith('#')) {
      try {
        const data = await searchPlacesByQuery(mapSearchKeyword);
        setMapSearchSuggestions(data);
        setNetworkErrorNotice(null);
      } catch {
        setNetworkErrorNotice('通信エラーが発生しました。時間をおいて再試行してください');
      }
    } else if (onlineNow) {
      setNetworkErrorNotice(null);
      showToast('✅ インターネットに再接続しました');
    } else {
      setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
    }
    setIsRetryingNetwork(false);
  };

  const handleMapMoveEnd = (center: [number, number], zoom: number) => {
    setCurrentMapCenter(center);
    setCurrentMapZoom(zoom);
    setTargetCenter(null);
    setTargetZoom(null);
  };

  const toggleCategoryFilter = (cat: ViewCategory) => {
    setSelectedCategories((prev) => {
      if (prev.includes(cat)) {
        if (prev.length === 1) {
          showToast('⚠️ 少なくとも1つのジャンルを選択してください');
          return prev;
        }
        return prev.filter((c) => c !== cat);
      }
      return [...prev, cat];
    });
  };

  const toggleSeasonalFilterTag = (tagLabel: string) => {
    setSelectedSeasonalTagLabels((prev) =>
      prev.includes(tagLabel) ? prev.filter((item) => item !== tagLabel) : [...prev, tagLabel]
    );
  };

  const togglePostSeasonalTag = (tagLabel: string) => {
    setSelectedPostSeasonalTags((prev) =>
      prev.includes(tagLabel) ? prev.filter((item) => item !== tagLabel) : [...prev, tagLabel]
    );
  };

  const handleClearCategoryFilter = () => {
    setSelectedCategories(ALL_MODES.map((m) => m.cat));
    setFilterPetOk(false);
    setFilterParkingOk(false);
    setFilterSavedOnly(false);
    setSelectedSeasonalTagLabels([]);
    setShowOtherSeasons(false);
    setActiveFilterSeason(currentCountrySeason);
    showToast('✓ 絞り込み条件をすべて解除しました');
  };

  const handleSelectMapSuggestion = (item: PlaceSuggestion) => {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);
    setTargetCenter([lat, lon]);
    setTargetZoom(14);
    const placeName = item.display_name.split(',')[0];
    setMapSearchKeyword(placeName);
    setActiveSearchFilter('');
    setMapSearchSuggestions([]);
    showToast(`📍 「${placeName}」へ移動しました`);
  };

  const handleJumpLocationSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = mapSearchKeyword.trim();
    if (!trimmed) {
      setActiveSearchFilter('');
      return;
    }

    if (trimmed.startsWith('#')) {
      setActiveSearchFilter(trimmed);
      showToast(`🏷️ タグ「${trimmed}」で絞り込み中`);
      setMapSearchSuggestions([]);
      return;
    }

    if (mapSearchSuggestions.length > 0) {
      handleSelectMapSuggestion(mapSearchSuggestions[0]);
    } else {
      setIsSearchingLocation(true);
      try {
        const data = await searchPlacesByQuery(trimmed);
        if (data && data[0]) {
          handleSelectMapSuggestion(data[0]);
        } else {
          showToast('⚠️ 該当する場所が見つかりませんでした。別の地名でお試しください');
        }
      } catch {
        setNetworkErrorNotice('通信エラーが発生しました。時間をおいて再試行してください');
        showToast('⚠️ 場所の検索中に通信エラーが発生しました');
      } finally {
        setIsSearchingLocation(false);
      }
    }
  };

  const handleSelectAddressSuggestion = (item: PlaceSuggestion) => {
    const placeParts = item.display_name.split(',').map((s) => s.trim()).filter(Boolean);
    const readableAddress = placeParts.slice(0, 3).join(' ');
    const placeLabel = placeParts[0] || readableAddress;
    setManualLat(item.lat);
    setManualLon(item.lon);
    setManualAddressLabel(readableAddress || placeLabel);
    setIsCurrentLocationExif(false);
    setAddressSearchQuery(`📍 ${readableAddress || placeLabel}`);
    setAddressSuggestions([]);
    showToast(`📍 「${readableAddress || placeLabel}」（おおよその位置情報）を設定しました`);
  };

  const handleMapDoubleTap = (lat: number, lon: number) => {
    setTargetCenter([lat, lon]);
    setTargetZoom(Math.min(currentMapZoom + 2.5, 17));
  };

  const handleStepZoomOut = () => {
    if (currentMapZoom >= 12) {
      setTargetCenter(currentMapCenter);
      setTargetZoom(9);
    } else if (currentMapZoom >= 8) {
      setTargetCenter(currentMapCenter);
      setTargetZoom(6);
    } else if (currentMapZoom >= 4.5) {
      const conf = COUNTRIES[userCountry] || COUNTRIES.JP;
      setTargetCenter([conf.lat, conf.lon]);
      setTargetZoom(conf.zoom);
    } else {
      setTargetCenter([20.0, 0.0]);
      setTargetZoom(3);
    }
  };

  const handleCompleteOnboarding = async () => {
    const validProfile = await handleSaveProfileWithValidation(false);
    if (!validProfile) return;

    if (!isRestoredAccountSession) {
      setSpots(INITIAL_SPOTS);
      setLikedSpotIds([]);
      setFriendsList([]);
      setNotificationsList([]);
      try {
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(INITIAL_SPOTS));
        localStorage.removeItem('wap_liked_spot_ids_v1');
        localStorage.removeItem('wap_friends_v13');
        localStorage.removeItem('wap_notifications_list_v1');
      } catch {}
    }

    try {
      localStorage.setItem('wap_onboarded_v1', 'true');
    } catch {}

    setIsMapReady(true);
    setIsRestoredAccountSession(false);
    setCurrentTab('map');
    const target = COUNTRIES[userCountry] || COUNTRIES.JP;
    setCurrentMapCenter([target.lat, target.lon]);
    setCurrentMapZoom(target.zoom);
    setTargetCenter([target.lat, target.lon]);
    setTargetZoom(target.zoom);
    setIsOnboarding(false);

    showToast(`🌍 「${getLocalizedLabelText(target.names, userLangCode)}」のマップを開始しました！`);
  };

  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const compressed = await compressImageToDataUrl(file, 640, 0.9);
      const dataUrl = compressed || (await readFileAsPersistentDataUrl(file));
      e.target.value = '';
      if (dataUrl) {
        setDraftAvatarDataUrl(dataUrl);
        setDraftAvatarZoom(1);
        setDraftAvatarOffset({ x: 0, y: 0 });
        setIsAvatarEditorOpen(true);
      }
    }
  };

  const handleConfirmAvatarCrop = () => {
    if (!draftAvatarDataUrl) {
      setIsAvatarEditorOpen(false);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const outSize = 256;
        const canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, outSize, outSize);

          const iw = img.naturalWidth || img.width || outSize;
          const ih = img.naturalHeight || img.height || outSize;
          const baseScale = Math.max(outSize / iw, outSize / ih);
          const totalScale = baseScale * draftAvatarZoom;
          const drawW = iw * totalScale;
          const drawH = ih * totalScale;
          const ratio = outSize / 200;
          const drawX = (outSize - drawW) / 2 + draftAvatarOffset.x * ratio;
          const drawY = (outSize - drawH) / 2 + draftAvatarOffset.y * ratio;

          ctx.drawImage(img, drawX, drawY, drawW, drawH);
          const croppedUrl = canvas.toDataURL('image/jpeg', 0.9);
          setUserAvatar(croppedUrl);
          setUserAvatarZoom(draftAvatarZoom);
          setUserAvatarOffset(draftAvatarOffset);
          setIsAvatarEditorOpen(false);

          if ((savedUserName || userName).trim() || nickname.trim()) {
            registerSelfFriendDirectory(
              currentUserId,
              myFriendCode,
              (savedUserName || userName).trim(),
              nickname.trim() || (savedUserName || userName).trim(),
              userBio,
              croppedUrl,
              true
            );
          }
          showToast('🖼️ プロフィールアイコンを更新しました');
          return;
        }
      } catch {}
      setUserAvatar(draftAvatarDataUrl);
      setIsAvatarEditorOpen(false);
      showToast('🖼️ プロフィールアイコンを更新しました');
    };
    img.onerror = () => {
      setUserAvatar(draftAvatarDataUrl);
      setIsAvatarEditorOpen(false);
    };
    img.src = draftAvatarDataUrl;
  };

  const handleOpenSpot = (spot: Spot) => {
    if (!isSpotVisibleForUser(spot)) return;
    const ownedByMe = isMyOwnedSpot(spot);
    const nextSpot = ownedByMe ? spot : { ...spot, viewsCount: (spot.viewsCount || 0) + 1 };
    if (!ownedByMe) {
      setSpots(prev => prev.map(s => s.id === spot.id ? nextSpot : s));
      void syncSpotToSupabase(nextSpot);
    }
    setSelectedSpot(nextSpot);
    setActiveMediaIndex(0);
  };

  const handleStartEditMySpot = (spot: Spot) => {
    setEditingSpot(spot);
    setEditTitle(spot.title || '');
    setEditDescription(spot.description || '');
    setEditCategory(spot.category);
    setEditHasParking(Boolean(spot.hasParking));
    setEditIsPetFriendly(Boolean(spot.isPetFriendly));
    setEditSeasonalTags(inferSpotSeasonalTags(spot));
  };

  const handleSaveEditedSpot = () => {
    if (!editingSpot) return;
    const trimmedTitle = editTitle.trim();
    const trimmedDesc = editDescription.trim();

    const titleCheck = checkSpamAndInappropriateContent(trimmedTitle);
    const descCheck = checkSpamAndInappropriateContent(trimmedDesc);
    if (titleCheck.isViolating || descCheck.isViolating) {
      showWarning(titleCheck.reason || descCheck.reason);
      return;
    }

    const extractedTags = extractHashtags(trimmedDesc);
    const mergedTags = Array.from(new Set([...extractedTags, ...editSeasonalTags]));

    const updatedSpot: Spot = {
      ...editingSpot,
      title: trimmedTitle,
      description: trimmedDesc,
      category: editCategory,
      hasParking: editHasParking,
      isPetFriendly: editIsPetFriendly,
      seasonalTags: editSeasonalTags,
      tags: mergedTags,
      mediaList: editingSpot.mediaList?.map((m, idx) =>
        idx === 0 ? { ...m, title: trimmedTitle, description: trimmedDesc } : m
      ),
    };

    setSpots((prev) => prev.map((s) => (s.id === updatedSpot.id ? updatedSpot : s)));
    if (selectedSpot?.id === updatedSpot.id) {
      setSelectedSpot(updatedSpot);
    }
    void syncSpotToSupabase(updatedSpot);
    setEditingSpot(null);
    showToast('✏️ 投稿内容を更新しました');
  };

  const handleRequestDeleteMySpot = (spotId: string) => {
    if (!window.confirm('この投稿を削除しますか？（次の画面で最終確認を行います）')) return;
    setDeleteSpotConfirmTargetId(spotId);
  };

  const handleFinalizeDeleteMySpot = async (spotId: string) => {
    setDeleteSpotConfirmTargetId(null);
    const target = spots.find((s) => s.id === spotId);

    setDeletedSpotIds((prev) => {
      const next = Array.from(new Set([...prev, spotId]));
      try {
        localStorage.setItem('wap_deleted_spot_ids_v1', JSON.stringify(next));
      } catch {}
      return next;
    });

    setSpots((prev) => prev.filter((s) => s.id !== spotId));
    setLikedSpotIds((prev) => prev.filter((id) => id !== spotId));
    if (selectedSpot?.id === spotId) {
      setSelectedSpot(null);
    }
    if (target) {
      await deleteStorageMediaForSpots([target]);
    }
    if (supabase) {
      try {
        await supabase.from('spots').delete().eq('id', spotId);
      } catch {}
    }
    showToast('🗑️ 投稿を完全に削除しました');
  };

  const handleDeleteAccountAndPosts = async () => {
    if (isDeletingAccount) return;

    setIsDeleteAccountConfirmStage(false);
    setIsDeletingAccount(true);

    try {
      const ownSpots = spots.filter((s) => isMyOwnedSpot(s));
      const ownSpotIds = ownSpots.map((s) => s.id);
      const idsToBlock = Array.from(new Set(['me', currentUserId, ...ownSpots.map((s) => s.userId).filter(Boolean)]));

      setDeletedSpotIds((prev) => {
        const next = Array.from(new Set([...prev, ...ownSpotIds]));
        try {
          localStorage.setItem('wap_deleted_spot_ids_v1', JSON.stringify(next));
        } catch {}
        return next;
      });

      setDeletedUserIds((prev) => {
        const next = Array.from(new Set([...prev, ...idsToBlock]));
        try {
          localStorage.setItem('wap_deleted_user_ids_v1', JSON.stringify(next));
        } catch {}
        return next;
      });

      await deleteStorageMediaForSpots(ownSpots);

      if (supabase) {
        try {
          if (ownSpotIds.length > 0) {
            await supabase.from('spots').delete().in('id', ownSpotIds);
          }
          for (const uid of idsToBlock) {
            await supabase.from('spots').delete().eq('user_id', uid);
            await supabase.from('friends').delete().or(`owner_user_id.eq.${uid},friend_user_id.eq.${uid}`);
          }
          if (myFriendCode) {
            await supabase.from('friends').delete().or(`owner_friend_code.eq.${myFriendCode},friend_code.eq.${myFriendCode}`);
          }
          if (savedUserName || userName) {
            await supabase.from('spots').delete().eq('user_name', savedUserName || userName);
          }
          if (nickname) {
            await supabase.from('spots').delete().eq('user_name', nickname);
          }
        } catch (err) {
          console.log('Supabase account delete error:', err);
        }
      }

      setSpots(INITIAL_SPOTS);
      try {
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(INITIAL_SPOTS));
      } catch {}

      localStorage.removeItem('wap_pending_spots_queue_v1');
      localStorage.removeItem('wap_pending_reports_queue_v1');
      localStorage.removeItem('wap_friends_v13');
      localStorage.removeItem('wap_blocked_users_v1');
      localStorage.removeItem('wap_reported_spots_v1');
      localStorage.removeItem('wap_reported_comments_v1');
      localStorage.removeItem('wap_liked_spot_ids_v1');
      localStorage.removeItem('wap_onboarded_v1');
      localStorage.removeItem('wap_device_user_id_v1');
      localStorage.removeItem('wap_my_friend_code_v1');
      localStorage.removeItem('wap_username_change_history_v1');

      const nextDeviceId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const nextFriendCode = generateFriendCode();
      localStorage.setItem('wap_device_user_id_v1', nextDeviceId);
      localStorage.setItem('wap_my_friend_code_v1', nextFriendCode);
      setCurrentUserId(nextDeviceId);
      setMyFriendCode(nextFriendCode);
      setUserName('');
      setSavedUserName('');
      setUsernameChangeTimestamps([]);
      setNickname('');
      setUserBio('世界中を旅して記録中 🌏✈️');
      setUserAvatar('');
      setFriendsList([]);
      setLikedSpotIds([]);
      setBlockedUsers([]);
      setReportedSpotIds([]);
      setReportedCommentIds([]);
      setSelectedSpot(null);
      setIsSettingsOpen(false);
      setIsRestoredAccountSession(false);
      setOnboardingStep(1);
      setEulaChecked(false);
      setHasScrolledToBottom(false);
      setIsOnboarding(true);

      showToast('🗑️ アカウントとすべてのデータを削除しました');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleToggleLike = (spotId: string) => {
    if (!spotId || likingSpotIdsRef.current.has(spotId)) return;
    likingSpotIdsRef.current.add(spotId);

    try {
      const currentLikedList = Array.isArray(likedSpotIds) ? likedSpotIds : [];
      const isCurrentlyLiked = currentLikedList.includes(spotId);
      const targetSpotObj =
        spots.find((s) => s.id === spotId) ||
        (selectedSpot && selectedSpot.id === spotId ? selectedSpot : undefined) ||
        multiPostsList.find((s) => s.id === spotId);

      const currentCount = Number(targetSpotObj?.savedCount ?? 0);
      const nextSavedCount = isCurrentlyLiked
        ? Math.max(0, currentCount - 1)
        : currentCount + 1;

      const nextLikedIds = isCurrentlyLiked
        ? currentLikedList.filter((id) => id !== spotId)
        : currentLikedList.includes(spotId)
        ? currentLikedList
        : [...currentLikedList, spotId];

      setLikedSpotIds(nextLikedIds);
      try {
        localStorage.setItem('wap_liked_spot_ids_v1', JSON.stringify(nextLikedIds));
      } catch {}

      setSpots((prev) =>
        Array.isArray(prev)
          ? prev.map((s) => (s && s.id === spotId ? { ...s, savedCount: nextSavedCount } : s))
          : prev
      );

      setMultiPostsList((prev) =>
        Array.isArray(prev)
          ? prev.map((s) => (s && s.id === spotId ? { ...s, savedCount: nextSavedCount } : s))
          : prev
      );

      setSelectedSpot((prev) =>
        prev && prev.id === spotId ? { ...prev, savedCount: nextSavedCount } : prev
      );

      if (targetSpotObj) {
        const updatedTarget: Spot = { ...targetSpotObj, savedCount: nextSavedCount };
        void syncSpotToSupabase(updatedTarget).catch(() => {});

        if (!isCurrentlyLiked && isMyOwnedSpot(targetSpotObj)) {
          pushAppNotification(
            'like',
            'いいねされました',
            `あなたの投稿「${targetSpotObj.title || 'スポット'}」にいいねされました！`,
            displayName,
            spotId
          );
        }
      }

      showToast(isCurrentlyLiked ? '🤍 保存・いいねを解除しました' : '❤️ 保存・いいねしました');
    } catch (err) {
      console.error('Toggle like error:', err);
      showWarning('⚠️ いいねの更新中に問題が発生しました。もう一度お試しください。');
    } finally {
      setTimeout(() => {
        likingSpotIdsRef.current.delete(spotId);
      }, 150);
    }
  };

  const openReportModalForSpot = (spot: Spot) => {
    setReportTargetInfo({
      spotId: spot.id,
      targetTitle: spot.title,
      targetUserName: spot.userName,
    });
    setSelectedReportReason('spam_scam');
    setReportDetailNote('');
  };

  const openReportModalForComment = (spotId: string, comment: CommentItem) => {
    setReportTargetInfo({
      spotId,
      commentId: comment.id,
      targetTitle: comment.text.slice(0, 24),
      targetUserName: comment.nickname || comment.userName,
    });
    setSelectedReportReason('harassment');
    setReportDetailNote('');
  };

  const handleSubmitReportWithReason = async () => {
    if (!reportTargetInfo) return;
    const { spotId, commentId, targetTitle, targetUserName } = reportTargetInfo;
    const reasonLabel = REPORT_REASONS.find((r) => r.id === selectedReportReason)?.label || selectedReportReason;
    const finalNote = selectedReportReason === 'other' ? reportDetailNote.trim() : '';

    if (finalNote) {
      const noteCheck = checkSpamAndInappropriateContent(finalNote);
      if (noteCheck.isViolating) {
        showWarning(noteCheck.reason);
        return;
      }
    }

    if (commentId) {
      setReportedCommentIds((prev) => (prev.includes(commentId) ? prev : [...prev, commentId]));
      if (selectedSpot?.id === spotId) {
        setSelectedSpot((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments?.filter((c) => c.id !== commentId),
              }
            : null
        );
      }
    } else {
      setReportedSpotIds((prev) => (prev.includes(spotId) ? prev : [...prev, spotId]));
      setSpots((prev) =>
        prev.map((s) => (s.id === spotId ? { ...s, reportCount: (s.reportCount || 0) + 1 } : s))
      );
      if (selectedSpot?.id === spotId) {
        setSelectedSpot(null);
      }
    }

    const payload = {
      reporter_id: (savedUserName || userName) || nickname || 'anonymous',
      spot_id: spotId,
      comment_id: commentId || null,
      reason: selectedReportReason,
      reason_label: reasonLabel,
      detail_note: finalNote,
      created_at: new Date().toISOString(),
    };

    setReportTargetInfo(null);
    setReportDetailNote('');

    let synced = false;
    if (supabase) {
      try {
        const { error } = await supabase.from('reports').insert(payload);
        if (!error) {
          synced = true;
        } else {
          console.log('Reports insert fallback:', error.message);
        }
      } catch (err) {
        console.log('Report sync fallback used:', err);
      }
    }

    if (!synced && typeof window !== 'undefined') {
      try {
        const existing = JSON.parse(localStorage.getItem('wap_pending_reports_queue_v1') || '[]');
        const nextQueue = Array.isArray(existing) ? [...existing, payload] : [payload];
        localStorage.setItem('wap_pending_reports_queue_v1', JSON.stringify(nextQueue));
      } catch {}
    }

    const reportSummaryBody = commentId
      ? `「${targetUserName}」さんのコメントを通報しました（理由: ${reasonLabel}）。運営にて内容を確認します。`
      : `投稿「${targetTitle}」を通報しました（理由: ${reasonLabel}）。対象の投稿は非表示になりました。`;

    pushAppNotification(
      'report',
      '通報が完了しました',
      reportSummaryBody,
      displayName,
      undefined,
      undefined,
      true
    );
    showToast('🚨 通報を受け付けました。対象のコンテンツを非表示にしました');
  };

  const startTwoStageBlockUser = (targetIdentifier: string, targetDisplayName?: string) => {
    if (
      !targetIdentifier ||
      targetIdentifier === 'user-official' ||
      targetIdentifier === 'wap 公式' ||
      myOwnerIds.has(targetIdentifier) ||
      targetIdentifier === userName ||
      targetIdentifier === savedUserName ||
      targetIdentifier === nickname
    ) {
      showWarning('⚠️ 自分自身や公式アカウントはブロックできません。');
      return;
    }
    setBlockStageInfo({
      targetIdentifier,
      targetDisplayName: targetDisplayName || targetIdentifier,
      stage: 1,
      reason: 'spam',
      note: '',
    });
  };

  const finalizeTwoStageBlockUser = () => {
    if (!blockStageInfo) return;
    const { targetIdentifier, targetDisplayName, note } = blockStageInfo;
    if (note.trim()) {
      const checkNote = checkSpamAndInappropriateContent(note);
      if (checkNote.isViolating) {
        showWarning(checkNote.reason);
        return;
      }
    }
    setBlockedUsers((prev) => (prev.includes(targetIdentifier) ? prev : [...prev, targetIdentifier]));
    if (
      selectedSpot &&
      (selectedSpot.userId === targetIdentifier ||
        selectedSpot.userName === targetIdentifier ||
        selectedSpot.userHandle === targetIdentifier)
    ) {
      setSelectedSpot(null);
    }
    setBlockStageInfo(null);
    showToast(`🚫 「${targetDisplayName}」さんをブロックしました`);
  };

  const handleTranslateDescription = async (spotId: string, originalText: string) => {
    if (translatedDescriptions[spotId]) {
      setTranslatedDescriptions((prev) => {
        const next = { ...prev };
        delete next[spotId];
        return next;
      });
      showToast('🌐 元の文章に戻しました');
      return;
    }

    if (translatingSpotIds[spotId]) return;
    setTranslatingSpotIds((prev) => ({ ...prev, [spotId]: true }));

    try {
      const baseText = (originalText || '').trim();
      const translated = await translateSpotTextWithFreeApi(baseText || 'WAP', userLangCode);
      setTranslatedDescriptions((prev) => ({ ...prev, [spotId]: translated }));
      showToast(`🌐 ${LANGUAGES[userLangCode]?.nativeName || userLangCode}に翻訳しました`);
    } finally {
      setTranslatingSpotIds((prev) => {
        const next = { ...prev };
        delete next[spotId];
        return next;
      });
    }
  };

  const handleAddComment = (spotId: string, customText?: string, isInlineTimeline = false) => {
    const textToUse = customText !== undefined ? customText : newCommentText;
    const trimmedText = textToUse.trim();
    if (!trimmedText) return;

    const nowMs = Date.now();
    const elapsedSinceLastComment = nowMs - lastCommentTimestampRef.current;
    if (elapsedSinceLastComment < COMMENT_COOLDOWN_MS) {
      const waitSec = Math.ceil((COMMENT_COOLDOWN_MS - elapsedSinceLastComment) / 1000);
      showWarning(`⏳ 連続コメント防止のため、あと${waitSec}秒お待ちください。`);
      return;
    }

    if (lastCommentTextRef.current === trimmedText && elapsedSinceLastComment < 60000) {
      showWarning('⚠️ 同じコメントの連続送信はできません。');
      return;
    }

    const spamCheck = checkSpamAndInappropriateContent(trimmedText);
    if (spamCheck.isViolating) {
      showWarning(spamCheck.reason);
      return;
    }

    const commentTextFinal = replyTargetUser ? `@${replyTargetUser} ${trimmedText}` : trimmedText;
    const targetSpotObj = spots.find((s) => s.id === spotId);

    const newComment: CommentItem = {
      id: 'com-' + nowMs,
      userId: currentUserId,
      userName: displayName,
      nickname: displayName,
      userAvatar: userAvatar || '',
      text: commentTextFinal,
      replyTo: replyTargetUser || undefined,
      createdAt: formatZeroPaddedDate(new Date()),
    };

    lastCommentTimestampRef.current = nowMs;
    lastCommentTextRef.current = trimmedText;

    let updatedTarget: Spot | null = null;
    setSpots((prev) =>
      prev.map((s) => {
        if (s.id === spotId) {
          const spotComments = s.comments ? [...s.comments, newComment] : [newComment];
          const target = { ...s, comments: spotComments };
          updatedTarget = target;
          if (selectedSpot && selectedSpot.id === spotId) {
            setSelectedSpot(target);
          }
          return target;
        }
        return s;
      })
    );
    if (updatedTarget) {
      void syncSpotToSupabase(updatedTarget);
    }

    const hasMention = /@[^\s@]+/.test(commentTextFinal);
    if (hasMention) {
      pushAppNotification(
        'mention',
        'メンション通知',
        `${displayName}さんがメンションしました: ${commentTextFinal}`,
        displayName,
        spotId
      );
    } else if (targetSpotObj && isMyOwnedSpot(targetSpotObj)) {
      pushAppNotification(
        'comment',
        'コメント通知',
        `${displayName}さんが「${targetSpotObj.title}」にコメントしました: ${commentTextFinal}`,
        displayName,
        spotId
      );
    }

    if (!isInlineTimeline) {
      setNewCommentText('');
    }
    setReplyTargetUser(null);
    showToast('💬 コメントを送信しました');
  };

  const parseFilesToPendingList = async (files: File[]): Promise<PendingUploadItem[]> => {
    const EXIFModule = await import('exif-js');
    const EXIF = EXIFModule.default || EXIFModule;
    const pendingList: PendingUploadItem[] = [];
    const todayFormatted = formatZeroPaddedDate(new Date());

    for (const file of files) {
      const previewBlobUrl = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      const fileId = 'spot-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
      const fileModifiedDate = file.lastModified ? formatZeroPaddedDate(new Date(file.lastModified)) : todayFormatted;
      const fileModifiedMonth = file.lastModified ? (new Date(file.lastModified).getMonth() + 1) : currentActualMonth;
      const fallbackLabel = isVideo ? '旅の動画' : '旅の写真';

      if (isVideo) {
        const thumbUrl = await generateVideoThumbnail(file, fallbackLabel);
        pendingList.push({
          id: fileId,
          file,
          fileUrl: previewBlobUrl,
          thumbUrl,
          fileType: 'video',
          hasGps: false,
          isExifLocation: false,
          dateTime: fileModifiedDate,
          photoMonth: fileModifiedMonth,
          title: '',
          description: '',
          hasParking: false,
          isPetFriendly: false,
          seasonalTags: [],
        });
        continue;
      }

      const persistentDataUrl =
        (await compressImageToDataUrl(file, 1280, 0.82)) ||
        (await readFileAsPersistentDataUrl(file)) ||
        createCustomSpotPlaceholder(fallbackLabel, false);

      await new Promise<void>((resolve) => {
        EXIF.getData(file as any, function (this: any) {
          const lat = EXIF.getTag(this, 'GPSLatitude');
          const lon = EXIF.getTag(this, 'GPSLongitude');
          const latRef = EXIF.getTag(this, 'GPSLatitudeRef');
          const lonRef = EXIF.getTag(this, 'GPSLongitudeRef');
          const exifDateRaw = EXIF.getTag(this, 'DateTimeOriginal') || EXIF.getTag(this, 'CreateDate') || EXIF.getTag(this, 'DateTime');
          const parsedMonth = extractMonthFromDateString(exifDateRaw) || fileModifiedMonth;
          const formattedExifDate = exifDateRaw ? (normalizeDateKey(String(exifDateRaw)) || fileModifiedDate) : fileModifiedDate;

          if (lat && lon) {
            const latDecimal = convertDMSToDD(lat, latRef);
            const lonDecimal = convertDMSToDD(lon, lonRef);
            pendingList.push({
              id: fileId,
              file,
              fileUrl: persistentDataUrl,
              thumbUrl: persistentDataUrl,
              fileType: 'image',
              lat: latDecimal,
              lon: lonDecimal,
              hasGps: true,
              isExifLocation: true,
              dateTime: formattedExifDate,
              photoMonth: parsedMonth,
              title: '',
              description: '',
              hasParking: false,
              isPetFriendly: false,
              seasonalTags: [],
            });
          } else {
            pendingList.push({
              id: fileId,
              file,
              fileUrl: persistentDataUrl,
              thumbUrl: persistentDataUrl,
              fileType: 'image',
              hasGps: false,
              isExifLocation: false,
              dateTime: formattedExifDate,
              photoMonth: parsedMonth,
              title: '',
              description: '',
              hasParking: false,
              isPetFriendly: false,
              seasonalTags: [],
            });
          }
          resolve();
        });
      });
    }

    return pendingList;
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;

    const files = Array.from(e.target.files);
    const pendingList = await parseFilesToPendingList(files);
    e.target.value = '';
    setIsMediaTypePickerOpen(false);

    if (pendingList.length > 0) {
      setPendingUploads(pendingList);
      setCurrentUploadIndex(0);
      setSeparateCaptionsMode(false);
      const first = pendingList[0];
      const detectedSeason = getSeasonFromMonth(first.photoMonth || currentActualMonth, userCountry);
      setPostSeasonKey(detectedSeason);
      setPostShowAllSeasons(false);
      setSelectedPostSeasonalTags([]);
      resetPreviewToSafeCenter();
      setPostCategory('view');
      setSelectedScopes(['world', 'friends', 'my']);
      if (first.hasGps && first.lat !== undefined && first.lon !== undefined) {
        setManualLat(first.lat.toString());
        setManualLon(first.lon.toString());
        setIsCurrentLocationExif(true);
        setAddressSearchQuery('📍 正確な位置情報（住所を取得中...）');
        reverseGeocodeAddress(first.lat, first.lon).then((resolvedAddr) => {
          if (resolvedAddr) {
            setManualAddressLabel(resolvedAddr);
            setAddressSearchQuery(`📍 ${resolvedAddr}`);
          } else {
            setManualAddressLabel('');
            setAddressSearchQuery('📍 正確な位置情報');
          }
        });
      } else {
        setManualLat('');
        setManualLon('');
        setManualAddressLabel('');
        setIsCurrentLocationExif(false);
        setAddressSearchQuery('');
      }
    }
  };

  const handleAppendMoreMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const files = Array.from(e.target.files);
    const addedList = await parseFilesToPendingList(files);
    e.target.value = '';
    setIsMediaTypePickerOpen(false);

    if (addedList.length > 0) {
      setPendingUploads(prev => [...prev, ...addedList]);
      showToast(`📸 メディアを${addedList.length}件追加しました`);
    }
  };

  const toggleScopeSelection = (scope: DisplayScope) => {
    if (selectedScopes.includes(scope)) {
      if (selectedScopes.length === 1) {
        showToast('⚠️ 少なくとも1つの公開範囲を選択してください');
        return;
      }
      setSelectedScopes((prev) => prev.filter((s) => s !== scope));
    } else {
      setSelectedScopes((prev) => [...prev, scope]);
    }
  };

  const handleConfirmPost = async () => {
    const current = pendingUploads[currentUploadIndex];
    if (!current || isSubmitting) return;

    if (currentUploadIndex === 0) {
      const elapsedSinceLastPost = Date.now() - lastPostTimestampRef.current;
      if (elapsedSinceLastPost < POST_COOLDOWN_MS) {
        const waitSec = Math.ceil((POST_COOLDOWN_MS - elapsedSinceLastPost) / 1000);
        showWarning(`⏳ 連続投稿防止のため、あと${waitSec}秒お待ちください。`);
        return;
      }
    }

    const hasValidManualLocation = manualLat !== '' && manualLon !== '' && !isNaN(parseFloat(manualLat)) && !isNaN(parseFloat(manualLon));

    if (!hasValidManualLocation) {
      showWarning('⚠️ 場所が未設定です。地名・住所を検索するか位置情報を入力してください。');
      return;
    }

    const firstItem = pendingUploads[0];
    const finalLat = parseFloat(manualLat);
    const finalLon = parseFloat(manualLon);

    let resolvedAddress =
      manualAddressLabel.trim() ||
      addressSearchQuery
        .replace(/^📍\s*/, '')
        .replace(/^正確な位置情報（住所を取得中\.\.\.）$/, '')
        .replace(/^正確な位置情報$/, '')
        .replace(/^おおよその位置情報$/, '')
        .trim();

    if (!resolvedAddress) {
      resolvedAddress = await reverseGeocodeAddress(finalLat, finalLon);
    }
    const placeLabel = resolvedAddress || getLocalizedLabelText(currentConfig.names, userLangCode);

    const rawTitle = separateCaptionsMode
      ? (current.title || '').trim()
      : ((firstItem?.title || '').trim() || (current.title || '').trim());
    const effectiveTitle = rawTitle || placeLabel || '旅のスポット';
    const rawDesc = separateCaptionsMode
      ? (current.description || '').trim()
      : ((firstItem?.description || '').trim() || (current.description || '').trim());
    const effectiveDescription = rawDesc;

    const titleCheck = checkSpamAndInappropriateContent(rawTitle);
    const descCheck = checkSpamAndInappropriateContent(effectiveDescription);
    if (titleCheck.isViolating || descCheck.isViolating) {
      showWarning(titleCheck.reason || descCheck.reason);
      return;
    }

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    setIsSubmitting(true);

    let uploadedUrl = '';
    let finalThumbUrl = '';

    if (supabase) {
      try {
        const fileExt = current.file.name.split('.').pop() || (current.fileType === 'video' ? 'mp4' : 'jpg');
        const baseKey = `${currentUserId}/${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const filePath = `${baseKey}.${fileExt}`;
        const uploadPromise = supabase.storage.from(MEDIA_BUCKET).upload(filePath, current.file, {
          cacheControl: '31536000',
          upsert: false,
        });
        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 35000));
        const res: any = await Promise.race([uploadPromise, timeoutPromise]);

        if (res && !res.error) {
          const { data: publicData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
          if (publicData?.publicUrl) {
            uploadedUrl = publicData.publicUrl;
            if (current.fileType === 'image') {
              finalThumbUrl = publicData.publicUrl;
            } else if (current.thumbUrl && current.thumbUrl.startsWith('data:image/jpeg')) {
              try {
                const thumbBlob = await (await fetch(current.thumbUrl)).blob();
                const thumbPath = `${baseKey}_thumb.jpg`;
                const { error: thumbErr } = await supabase.storage.from(MEDIA_BUCKET).upload(thumbPath, thumbBlob, {
                  cacheControl: '31536000',
                  upsert: false,
                  contentType: 'image/jpeg',
                });
                if (!thumbErr) {
                  const { data: thumbPub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(thumbPath);
                  if (thumbPub?.publicUrl) finalThumbUrl = thumbPub.publicUrl;
                }
              } catch {}
            }
          }
        }
      } catch (err) {
        console.log('Storage upload fallback:', err);
      }
    }

    const customPlaceholder = createCustomSpotPlaceholder(effectiveTitle, current.fileType === 'video');

    if (!uploadedUrl) {
      if (current.fileType === 'image') {
        const persistentImg =
          (isUsableImageUrl(current.fileUrl) && current.fileUrl) ||
          (await compressImageToDataUrl(current.file, 1024, 0.78)) ||
          (await readFileAsPersistentDataUrl(current.file));
        uploadedUrl = persistentImg || customPlaceholder;
        finalThumbUrl = uploadedUrl;
      } else {
        const usableThumb = isUsableImageUrl(current.thumbUrl) ? current.thumbUrl! : customPlaceholder;
        finalThumbUrl = usableThumb;
        uploadedUrl = isUsableVideoUrl(current.fileUrl) ? current.fileUrl : usableThumb;
      }
    }
    if (!finalThumbUrl) {
      finalThumbUrl = isUsableImageUrl(current.thumbUrl) ? current.thumbUrl! : (isUsableImageUrl(uploadedUrl) ? uploadedUrl : customPlaceholder);
    }

    const postDateObj = new Date();
    const todayStr = formatZeroPaddedDate(postDateObj);
    const photoDateStr = current.dateTime ? (normalizeDateKey(current.dateTime) || todayStr) : todayStr;
    const itemIsExif = Boolean(current.isExifLocation && isCurrentLocationExif);
    const newMediaItem: MediaItem = {
      fileUrl: uploadedUrl,
      thumbUrl: finalThumbUrl,
      fileType: current.fileType,
      fileName: current.file.name,
      title: effectiveTitle,
      description: effectiveDescription,
      createdAt: photoDateStr,
      isExifLocation: itemIsExif,
    };

    const isNearbyExists = spots.some((s) => Math.abs(s.lat - finalLat) < 0.05 && Math.abs(s.lon - finalLon) < 0.05);
    const isFirstExplorer = !isNearbyExists;
    const extractedTags = extractHashtags(effectiveDescription);
    const mergedTags = Array.from(new Set([...extractedTags, ...selectedPostSeasonalTags]));

    let updatedSpotsList = [...spots];
    let spotToSync: Spot | null = null;

    if (currentUploadIndex === 0) {
      const newSpot: Spot = {
        id: `${current.id}-${Date.now()}`,
        userId: currentUserId,
        userName: displayName,
        userHandle: (savedUserName || userName).trim() || undefined,
        userBadge: userRank.title,
        userAvatar,
        isFirstExplorer,
        viewsCount: 0,
        savedCount: 0,
        title: effectiveTitle,
        description: effectiveDescription,
        fileName: current.file.name,
        fileUrl: uploadedUrl,
        thumbUrl: finalThumbUrl,
        fileType: current.fileType,
        mediaList: [newMediaItem],
        lat: finalLat,
        lon: finalLon,
        countryCode: userCountry,
        cityName: placeLabel,
        address: placeLabel,
        isExifLocation: itemIsExif,
        category: postCategory,
        scopes: selectedScopes,
        hasParking: current.hasParking,
        isPetFriendly: current.isPetFriendly,
        tags: mergedTags,
        seasonalTags: selectedPostSeasonalTags,
        season: postSeasonKey,
        comments: [],
        reportCount: 0,
        createdAt: photoDateStr,
      };
      updatedSpotsList = [newSpot, ...updatedSpotsList];
      spotToSync = newSpot;
    } else {
      const targetSpot = updatedSpotsList[0];
      if (targetSpot && isMyOwnedSpot(targetSpot)) {
        const updatedMediaList = [...(targetSpot.mediaList || []), newMediaItem];
        const combinedSeasonalTags = Array.from(new Set([...(targetSpot.seasonalTags || []), ...selectedPostSeasonalTags]));
        const combinedTags = Array.from(new Set([...(targetSpot.tags || []), ...extractedTags, ...combinedSeasonalTags]));
        const updatedSpot = {
          ...targetSpot,
          mediaList: updatedMediaList,
          hasParking: targetSpot.hasParking || current.hasParking,
          isPetFriendly: targetSpot.isPetFriendly || current.isPetFriendly,
          seasonalTags: combinedSeasonalTags,
          tags: combinedTags,
        };
        updatedSpotsList[0] = updatedSpot;
        spotToSync = updatedSpot;
      }
    }

    setSpots(updatedSpotsList);
    const dateParts = photoDateStr.split('/');
    if (dateParts.length >= 2 && !isNaN(Number(dateParts[0])) && !isNaN(Number(dateParts[1]))) {
      setCalendarYear(Number(dateParts[0]));
      setCalendarMonth(Number(dateParts[1]));
    } else {
      setCalendarYear(postDateObj.getFullYear());
      setCalendarMonth(postDateObj.getMonth() + 1);
    }
    try {
      localStorage.setItem('wap_local_spots_v13', JSON.stringify(updatedSpotsList));
    } catch {}

    let isSyncedToCloud = false;
    if (spotToSync) {
      isSyncedToCloud = await syncSpotToSupabase(spotToSync);
      if (!isSyncedToCloud && typeof window !== 'undefined') {
        try {
          const rawQ = localStorage.getItem('wap_pending_spots_queue_v1');
          const arr = rawQ ? JSON.parse(rawQ) : [];
          const filtered = Array.isArray(arr) ? arr.filter((r: any) => r.id !== spotToSync!.id) : [];
          localStorage.setItem('wap_pending_spots_queue_v1', JSON.stringify([...filtered, spotToSupabaseRow(spotToSync)]));
        } catch {}
      }
    }

    setIsSubmitting(false);

    if (currentUploadIndex + 1 < pendingUploads.length) {
      const nextIndex = currentUploadIndex + 1;
      setCurrentUploadIndex(nextIndex);
      resetPreviewToSafeCenter();
      setManualLat(finalLat.toString());
      setManualLon(finalLon.toString());
    } else {
      lastPostTimestampRef.current = Date.now();
      setPendingUploads([]);
      setCurrentUploadIndex(0);
      setSelectedPostSeasonalTags([]);
      showToast(`📍 「${placeLabel}」にスポットを投稿しました！`);
    }
  };
  const handleSaveMyMap = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!exportRef.current || isExportingMap) return;

    const currentToken = Date.now();
    exportCancelTokenRef.current = currentToken;
    setIsExportingMap(true);
    showToast('📸 マップ画像を作成しています...');

    const safetyTimeoutId = window.setTimeout(() => {
      if (exportCancelTokenRef.current === currentToken) {
        exportCancelTokenRef.current = 0;
        setIsExportingMap(false);
      }
    }, 8000);

    try {
      const html2canvasModule = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      if (exportCancelTokenRef.current !== currentToken) return;

      const capturePromise = html2canvas(exportRef.current, {
        useCORS: true,
        allowTaint: false,
        scale: 2,
        logging: false,
        imageTimeout: 4000,
        ignoreElements: (element) => {
          return (
            element.classList?.contains('ws-no-export') ||
            element.tagName === 'BUTTON' ||
            element.tagName === 'INPUT' ||
            element.tagName === 'SELECT'
          );
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('html2canvas timeout')), 6500)
      );

      const canvas = await Promise.race([capturePromise, timeoutPromise]);
      if (exportCancelTokenRef.current !== currentToken) return;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const brandText = '🗺️ WAP';
        ctx.font = '900 24px Georgia, "Times New Roman", serif';
        const paddingX = 18;
        const metrics = ctx.measureText(brandText);
        const badgeWidth = metrics.width + paddingX * 2;
        const badgeHeight = 40;
        const x = 24;
        const y = canvas.height - badgeHeight - 24;

        ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 2;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, badgeWidth, badgeHeight, 20);
        } else {
          ctx.rect(x, y, badgeWidth, badgeHeight);
        }
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.fillStyle = PIN_BLUE_COLOR;
        ctx.textBaseline = 'middle';
        ctx.fillText(brandText, x + paddingX, y + badgeHeight / 2 + 1);
      }

      const blob = await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((b) => resolve(b), 'image/png');
        } catch {
          resolve(null);
        }
      });

      if (exportCancelTokenRef.current !== currentToken) return;

      if (!blob) {
        showToast('❌ マップ画像の書き出しに失敗しました');
        return;
      }

      const fileName = `wap-${userCountry}-${Date.now()}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: 'WAP',
            text: 'My WAP Map',
            files: [file],
          });
          showToast('✅ マップ画像を共有・保存しました');
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('💾 マップ画像をダウンロード保存しました');
    } catch (err) {
      console.error('Export error:', err);
      if (exportCancelTokenRef.current === currentToken) {
        showToast('❌ マップ画像の保存中にエラーが発生しました');
      }
    } finally {
      window.clearTimeout(safetyTimeoutId);
      if (exportCancelTokenRef.current === currentToken) {
        exportCancelTokenRef.current = 0;
        setIsExportingMap(false);
      }
    }
  };

  // --- useEffect ---
  useEffect(() => {
    try {
      localStorage.setItem('wap_liked_spot_ids_v1', JSON.stringify(likedSpotIds));
    } catch {}
  }, [likedSpotIds]);

  useEffect(() => {
    try {
      localStorage.setItem('wap_notifications_enabled_v1', String(notificationsEnabled));
    } catch {}
  }, [notificationsEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('wap_notifications_list_v1', JSON.stringify(notificationsList));
    } catch {}
  }, [notificationsList]);

  useEffect(() => {
    if (!isClient || !notificationsEnabled) return;
    rankingSpots.forEach((spot, idx) => {
      if (!isMyOwnedSpot(spot)) return;
      const rankNum = idx + 1;
      const notifId = `rank_in_${spot.id}_${rankNum}`;
      setNotificationsList((prev) => {
        if (prev.some((n) => n.id === notifId)) return prev;
        const rankBadge = rankNum === 1 ? '🥇 1位' : rankNum === 2 ? '🥈 2位' : rankNum === 3 ? '🥉 3位' : rankNum <= 10 ? `🔥 TOP10 (${rankNum}位)` : `🏆 ${rankNum}位`;
        const body = `あなたの投稿「${spot.title}」が${rankBadge}にランクインしました！`;
        const item: AppNotificationItem = {
          id: notifId,
          kind: 'ranking',
          title: 'ランクイン通知',
          body,
          actorName: displayName,
          targetSpotId: spot.id,
          createdAt: formatZeroPaddedDate(new Date()),
          read: false,
        };
        triggerDeviceBannerNotification('wap: ランクイン通知', body, notifId);
        return [item, ...prev].slice(0, 50);
      });
    });
  }, [rankingSpots, isClient, notificationsEnabled, displayName, isMyOwnedSpot]);

  useEffect(() => {
    if (!isClient || !notificationsEnabled) return;
    mySpots.forEach((spot) => {
      const cList = spot.comments || [];
      cList.forEach((c) => {
        const isSelf =
          (c.userId && myOwnerIds.has(c.userId)) ||
          (Boolean(userName) && c.userName === userName) ||
          (Boolean(nickname) && c.userName === nickname);
        if (isSelf) return;
        const notifId = `remote_c_${c.id}`;
        setNotificationsList((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          const isMention =
            (Boolean(userName) && c.text.includes(`@${userName}`)) ||
            (Boolean(nickname) && c.text.includes(`@${nickname}`));
          const title = isMention ? 'メンション通知' : 'コメント通知';
          const body = `${c.nickname || c.userName}さんが「${spot.title}」にコメント: ${c.text}`;
          const item: AppNotificationItem = {
            id: notifId,
            kind: isMention ? 'mention' : 'comment',
            title,
            body,
            actorName: c.nickname || c.userName,
            targetSpotId: spot.id,
            createdAt: c.createdAt || formatZeroPaddedDate(new Date()),
            read: false,
          };
          triggerDeviceBannerNotification(`wap: ${title}`, body, notifId);
          return [item, ...prev].slice(0, 50);
        });
      });
    });

    receivedFriendRequests.forEach((req) => {
      const notifId = `remote_fr_${req.id}`;
      setNotificationsList((prev) => {
        if (prev.some((n) => n.id === notifId)) return prev;
        const body = `${req.name}さん（${req.friendCode}）からフレンド申請が届いています`;
        const item: AppNotificationItem = {
          id: notifId,
          kind: 'friend_request',
          title: 'フレンド申請',
          body,
          actorName: req.name,
          createdAt: formatZeroPaddedDate(new Date()),
          read: false,
        };
        triggerDeviceBannerNotification('wap: フレンド申請', body, notifId);
        return [item, ...prev].slice(0, 50);
      });
    });
  }, [spots, receivedFriendRequests, isClient, notificationsEnabled, myOwnerIds, userName, nickname, mySpots]);

  useEffect(() => {
    setActiveFilterSeason(currentCountrySeason);
  }, [currentCountrySeason]);

  useEffect(() => {
    setPostSeasonKey(currentCountrySeason);
  }, [currentCountrySeason]);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const clearTransientLoadingStates = () => {
      exportCancelTokenRef.current = 0;
      setIsExportingMap(false);
      setIsSubmitting(false);
      setIsSearchingLocation(false);
      setIsRetryingNetwork(false);
      setIsRefreshingLatest(false);
      setIsAddingFriend(false);
      setIsSavingProfile(false);
      setIsMapReady(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' || document.visibilityState === 'visible') {
        clearTransientLoadingStates();
      }
    };

    const handlePageHide = () => {
      clearTransientLoadingStates();
    };

    const handleWindowFocus = () => {
      clearTransientLoadingStates();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('pageshow', handleWindowFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('pageshow', handleWindowFocus);
    };
  }, []);

  useEffect(() => {
    if (spots.length > 0) {
      try {
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(spots));
      } catch {}
    } else if (isClient) {
      try {
        localStorage.removeItem('wap_local_spots_v13');
      } catch {}
    }
  }, [spots, isClient]);

  useEffect(() => {
    try {
      localStorage.setItem('wap_friends_v13', JSON.stringify(friendsList));
    } catch {}
  }, [friendsList]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const preventDefaultTouch = (e: TouchEvent) => {
      if (currentTab !== 'map') {
        const target = e.target as HTMLElement;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.closest('button') || target.closest('nav') || target.closest('form') || target.closest('label') || target.closest('.scrollable-content'))) {
          return;
        }
        e.preventDefault();
      }
    };

    const preventGesture = (e: Event) => {
      if (currentTab !== 'map') {
        e.preventDefault();
      }
    };

    document.addEventListener('touchstart', preventDefaultTouch, { passive: false });
    document.addEventListener('touchmove', preventDefaultTouch, { passive: false });
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('gesturechange', preventGesture);

    return () => {
      document.removeEventListener('touchstart', preventDefaultTouch);
      document.removeEventListener('touchmove', preventDefaultTouch);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
    };
  }, [currentTab]);

  useEffect(() => {
    setIsClient(true);
    setIsMapReady(true);
    let storedDeviceUserId = localStorage.getItem('wap_device_user_id_v1');
    if (!storedDeviceUserId) {
      storedDeviceUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      localStorage.setItem('wap_device_user_id_v1', storedDeviceUserId);
    }
    setCurrentUserId(storedDeviceUserId);

    let storedFriendCode = localStorage.getItem('wap_my_friend_code_v1');
    if (!storedFriendCode) {
      storedFriendCode = generateFriendCode();
      localStorage.setItem('wap_my_friend_code_v1', storedFriendCode);
    }
    setMyFriendCode(storedFriendCode);

    const hasCompleted = localStorage.getItem('wap_onboarded_v1');
    if (hasCompleted) {
      setIsOnboarding(false);
    }

    try {
      const savedBlocked = localStorage.getItem('wap_blocked_users_v1');
      if (savedBlocked) {
        const parsed = JSON.parse(savedBlocked);
        if (Array.isArray(parsed)) setBlockedUsers(parsed);
      }
      const savedReported = localStorage.getItem('wap_reported_spots_v1');
      if (savedReported) {
        const parsed = JSON.parse(savedReported);
        if (Array.isArray(parsed)) setReportedSpotIds(parsed);
      }
      const savedReportedComments = localStorage.getItem('wap_reported_comments_v1');
      if (savedReportedComments) {
        const parsed = JSON.parse(savedReportedComments);
        if (Array.isArray(parsed)) setReportedCommentIds(parsed);
      }
    } catch {}

    fetchFriendsFromSupabase(storedDeviceUserId, storedFriendCode, true);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
    }

    const handleOnline = () => {
      setIsOffline(false);
      setNetworkErrorNotice(null);
      flushPendingSpotsQueue();
      flushPendingReportsQueue();
      if (storedDeviceUserId && storedFriendCode) {
        if ((savedUserName || userName).trim() || nickname.trim()) {
          registerSelfFriendDirectory(
            storedDeviceUserId,
            storedFriendCode,
            (savedUserName || userName).trim(),
            nickname.trim() || (savedUserName || userName).trim(),
            userBio,
            userAvatar,
            true
          );
        }
        fetchFriendsFromSupabase(storedDeviceUserId, storedFriendCode, true);
      }
    };

    const handleOffline = () => {
      setIsOffline(true);
      setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isClient) return;
    if (currentTab === 'profile' || profileSubTab === 'friends') {
      if ((savedUserName || userName).trim() || nickname.trim()) {
        registerSelfFriendDirectory(
          currentUserId,
          myFriendCode,
          (savedUserName || userName).trim(),
          nickname.trim() || (savedUserName || userName).trim(),
          userBio,
          userAvatar,
          true
        );
      }
      fetchFriendsFromSupabase(currentUserId, myFriendCode, true);
    }
  }, [currentTab, profileSubTab, isClient]);

  useEffect(() => {
    if (!isClient) return;
    try {
      localStorage.setItem('wap_blocked_users_v1', JSON.stringify(blockedUsers));
    } catch {}
  }, [blockedUsers, isClient]);

  useEffect(() => {
    if (!isClient) return;
    try {
      localStorage.setItem('wap_reported_spots_v1', JSON.stringify(reportedSpotIds));
    } catch {}
  }, [reportedSpotIds, isClient]);

  useEffect(() => {
    if (!isClient) return;
    try {
      localStorage.setItem('wap_reported_comments_v1', JSON.stringify(reportedCommentIds));
    } catch {}
  }, [reportedCommentIds, isClient]);

  useEffect(() => {
    const conf = COUNTRIES[userCountry];
    if (conf) {
      setCurrentMapCenter([conf.lat, conf.lon]);
      setCurrentMapZoom(conf.zoom);
      setTargetCenter([conf.lat, conf.lon]);
      setTargetZoom(conf.zoom);
    }
  }, [userCountry]);

  useEffect(() => {
    if (isOnboarding) return;
    fetchSpots();
  }, [deletedSpotIds, deletedUserIds, isOnboarding]);

  useEffect(() => {
    if (!isScanQrOpen) {
      if (html5QrCodeRef.current) {
        const currentScanner = html5QrCodeRef.current;
        html5QrCodeRef.current = null;
        Promise.resolve(currentScanner.stop?.()).catch(() => {}).finally(() => {
          try { currentScanner.clear?.(); } catch {}
        });
      }
      return;
    }

    setScannerError('');
    let isMounted = true;
    const timer = setTimeout(async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!isMounted || !scannerRef.current) return;

        const scannerId = `real-qr-reader-${Date.now()}`;
        scannerRef.current.innerHTML = `<div id="${scannerId}" style="width:100%; height:100%;"></div>`;

        const html5QrCode = new Html5Qrcode(scannerId);
        html5QrCodeRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 180, height: 180 } },
          async (decodedText) => {
            if (!isMounted) return;
            try { await html5QrCode.stop(); } catch {}
            try { html5QrCode.clear(); } catch {}
            html5QrCodeRef.current = null;
            await handleAddFriendByCode(decodedText);
          },
          () => {}
        );
      } catch (err) {
        console.error('Camera scan init error:', err);
        if (isMounted) {
          setScannerError('⚠️ カメラのアクセス権が拒否されているか、ブラウザがサポートしていません。下のQR画像ファイル読み込み・フレンドコード手入力をご利用ください。');
        }
      }
    }, 250);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      if (html5QrCodeRef.current) {
        const currentScanner = html5QrCodeRef.current;
        html5QrCodeRef.current = null;
        Promise.resolve(currentScanner.stop?.()).catch(() => {}).finally(() => {
          try { currentScanner.clear?.(); } catch {}
        });
      }
    };
  }, [isScanQrOpen]);

  useEffect(() => {
    if (!mapSearchKeyword.trim() || mapSearchKeyword.startsWith('#')) {
      setMapSearchSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const data = await searchPlacesByQuery(mapSearchKeyword);
        setMapSearchSuggestions(data);
      } catch {
        setMapSearchSuggestions([]);
        setNetworkErrorNotice('通信エラーが発生しました。時間をおいて再試行してください');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [mapSearchKeyword, userLangCode]);

  useEffect(() => {
    if (!addressSearchQuery.trim() || addressSearchQuery.startsWith('📍')) {
      setAddressSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const data = await searchPlacesByQuery(addressSearchQuery);
        setAddressSuggestions(data);
      } catch {
        setAddressSuggestions([]);
        setNetworkErrorNotice('通信エラーが発生しました。時間をおいて再試行してください');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [addressSearchQuery, userLangCode]);

  const themeAccent = mapTheme === 'dark' ? '#38bdf8' : mapTheme === 'pastel' ? '#d97706' : PIN_BLUE_COLOR;
  const currentBackgroundColor = '#ffffff';
  const headerBgColor = '#ffffff';
  const headerTextColor = '#0f172a';

  const bigCloseBtnStyle: React.CSSProperties = {
    width: '38px',
    height: '38px',
    minWidth: '38px',
    minHeight: '38px',
    borderRadius: '50%',
    background: '#f1f5f9',
    color: '#334155',
    border: '1px solid #cbd5e1',
    fontSize: '18px',
    fontWeight: '900',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    touchAction: 'manipulation',
  };

  const isAnyTimelineCommentOpen = Object.values(openCommentsForSpot).some(Boolean);
  const isAllModesSelected =
    ALL_MODES.every((m) => selectedCategories.includes(m.cat)) &&
    !filterPetOk &&
    !filterParkingOk &&
    !filterSavedOnly &&
    selectedSeasonalTagLabels.length === 0;
  const selectedModeLabels = [
    ...ALL_MODES.filter((m) => selectedCategories.includes(m.cat)).map((m) => `${m.emoji}${t(m.labelKey)}`),
    ...(filterPetOk ? [`🐕${t('petOk')}`] : []),
    ...(filterParkingOk ? [`🅿️${t('parkingOk')}`] : []),
    ...(filterSavedOnly ? [`❤️${t('savedOnlyFilter')}`] : []),
    ...selectedSeasonalTagLabels.map((st) => `🌿${st}`),
  ];

  const filterButtonDisplayText = isAllModesSelected
    ? `🎛️ ${t('filterBtn')}`
    : `${t('selectedModesLabel')}: ${selectedModeLabels.join(', ')}`;

  if (showStartupSplash) {
    return (
      <div
        onCopy={(e) => e.preventDefault()}
        onCut={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        onSelectStart={(e) => e.preventDefault()}
        style={{
          background: '#ffffff',
          width: '100vw',
          height: '100dvh',
          position: 'fixed',
          inset: 0,
          zIndex: 100040,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '20px',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          MozUserSelect: 'none',
          msUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            fontFamily: 'Georgia, "Times New Roman", "Hiragino Mincho ProN", "Yu Mincho", serif',
            fontSize: '58px',
            fontWeight: 900,
            letterSpacing: '0.18em',
            color: PIN_BLUE_COLOR,
            lineHeight: 1,
            textShadow: '0 2px 10px rgba(2, 132, 199, 0.14)',
            pointerEvents: 'none',
          }}
        >
          WAP
        </div>
        <div
          aria-label="Loading"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            border: '4px solid #dbeafe',
            borderTopColor: PIN_BLUE_COLOR,
            animation: 'wapStartupSpin 0.85s linear infinite',
            pointerEvents: 'none',
          }}
        />
        <style>{`@keyframes wapStartupSpin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <>
      <head>
        <title>wap</title>
        <link rel="icon" href="/icon-192.png" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="wap" />
        <meta name="theme-color" content={currentBackgroundColor} />
        <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js" async></script>
      </head>

      <div
        onContextMenu={(e) => e.preventDefault()}
        style={{
          background: currentBackgroundColor,
          color: '#0f172a',
          height: '100dvh',
          maxHeight: '100dvh',
          width: '100vw',
          maxWidth: '100vw',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'fixed',
          inset: 0,
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          touchAction: currentTab === 'map' ? 'auto' : 'pan-y',
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        <style>{`
          .wap-timeline-no-scrollbar {
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
          }
          .wap-timeline-no-scrollbar::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }
        `}</style>

        <input type="file" ref={profileAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={onboardingAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={photoOnlyInputRef} accept="image/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} />
        <input type="file" ref={videoOnlyInputRef} accept="video/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} />

        {isBusyLoading && (
          <div
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            onSelectStart={(e) => e.preventDefault()}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(255,255,255,0.86)',
              backdropFilter: 'blur(4px)',
              zIndex: 100030,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '14px',
              pointerEvents: 'auto',
            }}
          >
            <div
              aria-hidden="true"
              style={{
                fontFamily: 'Georgia, "Times New Roman", "Hiragino Mincho ProN", "Yu Mincho", serif',
                fontSize: '42px',
                fontWeight: 900,
                letterSpacing: '0.18em',
                color: PIN_BLUE_COLOR,
                lineHeight: 1,
                pointerEvents: 'none',
              }}
            >
              WAP
            </div>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                border: '4px solid #dbeafe',
                borderTopColor: PIN_BLUE_COLOR,
                animation: 'wapSpin 0.8s linear infinite',
                pointerEvents: 'none',
              }}
            />
            <style>{`@keyframes wapSpin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}

        {warningMessage && (
          <div
            onClick={() => {
              if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
              setWarningMessage(null);
            }}
            style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 54px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 24px)', background: '#ef4444', color: '#fff', padding: '9px 16px', borderRadius: '20px', zIndex: 999999, fontSize: '12px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 6px 20px rgba(239,68,68,0.35)', cursor: 'pointer', lineHeight: '1.4' }}
          >
            {warningMessage}
          </div>
        )}

        {(isOffline || networkErrorNotice) && (
          <div style={{ position: 'fixed', top: warningMessage ? 'calc(env(safe-area-inset-top, 0px) + 98px)' : 'calc(env(safe-area-inset-top, 0px) + 54px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 24px)', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '7px 12px', borderRadius: '16px', zIndex: 99998, fontSize: '11px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)' }}>
            <span>📡 {networkErrorNotice}</span>
            <button
              type="button"
              disabled={isRetryingNetwork}
              onClick={handleRetryNetwork}
              style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '4px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
            >
              {isRetryingNetwork ? '接続中...' : t('retryBtn')}
            </button>
          </div>
        )}

        {toastMessage && (
          <div
            onClick={() => {
              if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
              setToastMessage(null);
            }}
            style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 54px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 24px)', background: 'rgba(15,23,42,0.92)', color: '#fff', padding: '8px 16px', borderRadius: '20px', zIndex: 99999, fontSize: '12px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 6px 20px rgba(0,0,0,0.22)', backdropFilter: 'blur(6px)', cursor: 'pointer', lineHeight: '1.4' }}
          >
            {toastMessage}
          </div>
        )}

        {/* 投稿ボタン押下後の「写真」と「動画」を分けて選ぶピッカーモーダル */}
        {isMediaTypePickerOpen && (
          <div
            onClick={() => setIsMediaTypePickerOpen(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.62)', zIndex: 100020, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '16px', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'manipulation' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '420px', width: '100%', padding: '20px', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>
                  投稿するメディアを選択
                </h3>
                <button
                  type="button"
                  onClick={() => setIsMediaTypePickerOpen(false)}
                  style={bigCloseBtnStyle}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 14px 0', fontSize: '12px', color: '#64748b' }}>
                写真と動画を分けて選択できます。
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => photoOnlyInputRef.current?.click()}
                  style={{
                    padding: '16px 12px',
                    borderRadius: '16px',
                    border: `2px solid ${PIN_BLUE_COLOR}`,
                    background: '#f0f9ff',
                    color: PIN_BLUE_COLOR,
                    fontWeight: '900',
                    fontSize: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '6px',
                    touchAction: 'manipulation',
                  }}
                >
                  <span style={{ fontSize: '28px' }}>📷</span>
                  <span>写真を選ぶ</span>
                </button>

                <button
                  type="button"
                  onClick={() => videoOnlyInputRef.current?.click()}
                  style={{
                    padding: '16px 12px',
                    borderRadius: '16px',
                    border: '2px solid #0f172a',
                    background: '#f8fafc',
                    color: '#0f172a',
                    fontWeight: '900',
                    fontSize: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '6px',
                    touchAction: 'manipulation',
                  }}
                >
                  <span style={{ fontSize: '28px' }}>🎬</span>
                  <span>動画を選ぶ</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* アイコン画像の位置・拡大率調節モーダル */}
        {isAvatarEditorOpen && draftAvatarDataUrl && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', zIndex: 100035, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'none' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '370px', width: '100%', padding: '20px', boxShadow: '0 24px 60px rgba(0,0,0,0.4)', textAlign: 'center', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR }}>
                  🖼️ アイコンの位置・拡大率を調節
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAvatarEditorOpen(false)}
                  style={bigCloseBtnStyle}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 12px 0', fontSize: '11px', color: '#64748b' }}>
                画像をドラッグして位置を動かし、スライダーや＋－ボタンで拡大率を調整できます。
              </p>

              <div
                onPointerDown={(e) => {
                  avatarDragRef.current = {
                    active: true,
                    startX: e.clientX - draftAvatarOffset.x,
                    startY: e.clientY - draftAvatarOffset.y,
                  };
                }}
                onPointerMove={(e) => {
                  if (!avatarDragRef.current.active) return;
                  const maxShift = 95 * draftAvatarZoom;
                  const nx = Math.max(-maxShift, Math.min(maxShift, e.clientX - avatarDragRef.current.startX));
                  const ny = Math.max(-maxShift, Math.min(maxShift, e.clientY - avatarDragRef.current.startY));
                  setDraftAvatarOffset({ x: nx, y: ny });
                }}
                onPointerUp={() => {
                  avatarDragRef.current.active = false;
                }}
                onPointerCancel={() => {
                  avatarDragRef.current.active = false;
                }}
                style={{
                  width: '200px',
                  height: '200px',
                  borderRadius: '50%',
                  margin: '0 auto 14px auto',
                  overflow: 'hidden',
                  background: '#0f172a',
                  border: `3px solid ${PIN_BLUE_COLOR}`,
                  boxShadow: '0 8px 24px rgba(2,132,199,0.25)',
                  position: 'relative',
                  cursor: 'grab',
                  touchAction: 'none',
                }}
              >
                <img
                  src={draftAvatarDataUrl}
                  alt="avatar preview"
                  draggable={false}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `translate(${draftAvatarOffset.x}px, ${draftAvatarOffset.y}px) scale(${draftAvatarZoom})`,
                    transformOrigin: 'center center',
                    pointerEvents: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', background: '#f8fafc', padding: '8px 10px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setDraftAvatarZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
                  style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: '900', cursor: 'pointer' }}
                >
                  －
                </button>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={draftAvatarZoom}
                  onChange={(e) => setDraftAvatarZoom(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => setDraftAvatarZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
                  style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: '900', cursor: 'pointer' }}
                >
                  ＋
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setDraftAvatarZoom(1);
                    setDraftAvatarOffset({ x: 0, y: 0 });
                  }}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  リセット
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAvatarCrop}
                  style={{ flex: 2, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  この位置で決定する ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 投稿削除ボタン押下時の2段階目「最終確認」モーダル */}
        {deleteSpotConfirmTargetId && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.76)', zIndex: 100029, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.4)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
                  ⚠️ 投稿削除の最終確認 (2/2)
                </h3>
                <button
                  type="button"
                  onClick={() => setDeleteSpotConfirmTargetId(null)}
                  style={bigCloseBtnStyle}
                >
                  ✕
                </button>
              </div>
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '12px', marginBottom: '16px', fontSize: '12px', color: '#991b1b', lineHeight: '1.65', fontWeight: 'bold' }}>
                【最終確認】この投稿を削除すると、マップ上のピン・写真や動画・コメント・いいねデータは完全に消去され、二度と元に戻せません。本当に削除してよろしいですか？
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setDeleteSpotConfirmTargetId(null)}
                  style={{ flex: 1, padding: '11px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={() => handleFinalizeDeleteMySpot(deleteSpotConfirmTargetId)}
                  style={{ flex: 2, padding: '11px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  完全に削除する 🗑️
                </button>
              </div>
            </div>
          </div>
        )}

        {/* メール（通知一覧）モーダル */}
        {isNotificationsOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 100015, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '82vh', overflowY: 'auto', padding: '20px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✉️ 通知一覧</h3>
                <button
                  type="button"
                  onClick={() => setIsNotificationsOpen(false)}
                  style={bigCloseBtnStyle}
                >
                  ✕
                </button>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '10px 12px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '900' }}>{t('notifSettingLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>{t('notifSettingDesc')}</div>
                </div>
                <FlickToggleSwitch
                  checked={notificationsEnabled}
                  onChange={(next) => {
                    setNotificationsEnabled(next);
                    showToast(next ? '✉️ アプリ内通知をオンにしました' : '🔕 アプリ内通知をオフにしました');
                  }}
                  activeColor={PIN_BLUE_COLOR}
                />
              </div>

              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '12px', padding: '10px 12px', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('deviceBannerLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#475569' }}>{t('deviceBannerDesc')}</div>
                </div>
                <FlickToggleSwitch
                  checked={browserNotifPermission === 'granted'}
                  onChange={(next) => {
                    if (next) {
                      void handleRequestDeviceNotificationPermission();
                    } else {
                      showToast('ℹ️ 端末の設定アプリから通知をオフに切り替えられます');
                    }
                  }}
                  activeColor="#10b981"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {notificationsList.map((n) => {
                  const iconMap: Record<NotificationKind, string> = {
                    like: '❤️',
                    comment: '💬',
                    friend_request: '🤝',
                    mention: '📢',
                    action: '✨',
                    ranking: '🏆',
                    report: '🚨',
                  };
                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        setNotificationsList((prev) =>
                          prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
                        );
                        if (n.targetSpotId) {
                          const found = spots.find((s) => s.id === n.targetSpotId);
                          if (found) {
                            setIsNotificationsOpen(false);
                            handleOpenSpot(found);
                          }
                        }
                      }}
                      style={{
                        background: n.read ? '#ffffff' : '#f0f9ff',
                        border: `1px solid ${n.read ? '#e2e8f0' : '#bae6fd'}`,
                        borderRadius: '12px',
                        padding: '10px 12px',
                        cursor: n.targetSpotId ? 'pointer' : 'default',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                        <span style={{ fontSize: '12px', fontWeight: '900', color: n.kind === 'report' ? '#dc2626' : PIN_BLUE_COLOR }}>
                          {iconMap[n.kind]} {n.title}
                        </span>
                        <span style={{ fontSize: '10px', color: '#94a3b8' }}>{n.createdAt}</span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#0f172a', lineHeight: '1.45' }}>{n.body}</div>
                    </div>
                  );
                })}
                {notificationsList.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '28px', color: '#64748b', fontSize: '12px' }}>
                    📭 新しい通知はまだありません
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 通報モーダル：「その他」を押した時のみ詳細入力バナーを表示＆誤表記を修正 */}
        {reportTargetInfo && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.68)', zIndex: 100005, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
                  {t('reportSpot')}
                </h3>
                <button
                  type="button"
                  onClick={() => setReportTargetInfo(null)}
                  style={bigCloseBtnStyle}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 10px 0', fontSize: '11px', color: '#64748b' }}>
                該当する通報理由を選択してください。送信後すぐに非表示となり、運営が確認します。
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
                {REPORT_REASONS.map((r) => {
                  const active = selectedReportReason === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedReportReason(r.id)}
                      style={{
                        padding: '9px 12px',
                        borderRadius: '10px',
                        border: `1.5px solid ${active ? '#dc2626' : '#e2e8f0'}`,
                        background: active ? '#fef2f2' : '#ffffff',
                        color: active ? '#b91c1c' : '#0f172a',
                        fontSize: '12px',
                        fontWeight: 'bold',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>{r.label}</span>
                      <span>{active ? '✓' : ''}</span>
                    </button>
                  );
                })}
              </div>

              {selectedReportReason === 'other' && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '10px', marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: '900', color: '#b91c1c', marginBottom: '6px' }}>
                    その他の通報理由の詳細（任意・120文字以内）
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="具体的な問題点や状況をご記入ください"
                    value={reportDetailNote}
                    onChange={(e) => setReportDetailNote(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #fca5a5', fontSize: '13px', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setReportTargetInfo(null)}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  {t('close')}
                </button>
                <button
                  type="button"
                  onClick={handleSubmitReportWithReason}
                  style={{ flex: 2, padding: '10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  通報を送信する 🚨
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 複数固まっているピンの投稿一覧モーダル */}
        {isMultiPostsModalOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100001, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '54px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setIsMultiPostsModalOpen(false);
                  setMultiPostSearchKeyword('');
                }}
                style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '7px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                ← {t('back')}
              </button>

              <div style={{ fontSize: '14px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                📍 このエリアの投稿一覧 ({sortedAndFilteredMultiPosts.length}件)
              </div>

              <select
                value={multiPostSortType}
                onChange={(e) => setMultiPostSortType(e.target.value as MultiPostSortType)}
                style={{ padding: '6px 8px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                <option value="newest">🕒 新着・おすすめ順</option>
                <option value="likes">❤️ {t('savesLabel')}順</option>
                <option value="views">👀 閲覧数順</option>
              </select>
            </div>

            <div style={{ padding: '8px 12px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
              <input
                type="text"
                placeholder={t('searchPlaceholder')}
                value={multiPostSearchKeyword}
                onChange={(e) => setMultiPostSearchKeyword(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '14px', outline: 'none', boxSizing: 'border-box', touchAction: 'manipulation' }}
              />
            </div>

            <div className="scrollable-content" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 12px', paddingBottom: 'calc(44px + env(safe-area-inset-bottom, 0px))', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gridAutoRows: 'minmax(210px, calc((100dvh - 156px) / 2))', gap: '10px', alignContent: 'start', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>
              {sortedAndFilteredMultiPosts.map(spot => {
                const thumbSrc = resolveSpotThumbnailSrc(spot);
                const spotAvSrc = getSpotAvatarSrc(spot);
                const formattedAddr = formatSpotAddressDisplay(spot, userLangCode);
                return (
                  <div
                    key={spot.id}
                    onClick={() => {
                      setIsMultiPostsModalOpen(false);
                      setMultiPostSearchKeyword('');
                      handleOpenSpot(spot);
                    }}
                    style={{ background: '#f8fafc', borderRadius: '16px', overflow: 'hidden', border: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', flexDirection: 'column', height: '100%', boxShadow: '0 4px 12px rgba(0,0,0,0.06)', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  >
                    <div style={{ flex: 1, minHeight: 0, width: '100%', background: '#0f172a', position: 'relative', overflow: 'hidden' }}>
                      <img
                        src={thumbSrc}
                        alt={spot.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || formattedAddr || 'WAP', spot.fileType === 'video');
                        }}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </div>
                    <div style={{ padding: '6px 10px', flexShrink: 0, background: '#ffffff' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '2px' }}>
                        <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: spotAvSrc ? `url(${spotAvSrc}) center/cover` : PIN_BLUE_COLOR, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', fontWeight: 'bold', flexShrink: 0, overflow: 'hidden' }}>
                          {!spotAvSrc && spot.userName.charAt(0)}
                        </div>
                        <span style={{ fontSize: '10px', fontWeight: 'bold', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.userName}</span>
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.title}</div>
                      <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        📍 {formattedAddr} ・ ❤️ {spot.savedCount}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* QRコード表示・スキャン・フレンド詳細・カレンダー日付詳細・位置情報ガイド */}
        {isLocationGuideOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 99990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '20px', maxWidth: '380px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', textAlign: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setIsLocationGuideOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>
              <div style={{ fontSize: '32px', marginBottom: '8px' }}>📍</div>
              <p style={{ fontSize: '12px', color: '#475569', lineHeight: '1.6', margin: '0 0 16px 0', textAlign: 'left', whiteSpace: 'pre-line' }}>
                {IOS_INFO_PLIST_DESCRIPTIONS.NSLocationWhenInUseUsageDescription}
              </p>
              <button
                onClick={() => setIsLocationGuideOpen(false)}
                style={{ width: '100%', padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {isMyQrOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '340px', width: '100%', padding: '26px 20px', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('myQrCode')}</h3>
                <button type="button" onClick={() => setIsMyQrOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>
              <div style={{ width: '210px', height: '210px', margin: '0 auto 14px auto', background: '#ffffff', borderRadius: '18px', border: `2px solid ${PIN_BLUE_COLOR}`, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', boxSizing: 'border-box' }}>
                <div
                  ref={(node) => {
                    if (!node) return;
                    const renderQr = () => {
                      if (!(window as any).QRCode) return false;
                      node.innerHTML = '';
                      new (window as any).QRCode(node, {
                        text: myFriendCode,
                        width: 176,
                        height: 176,
                        colorDark: '#0f172a',
                        colorLight: '#ffffff',
                        correctLevel: (window as any).QRCode.CorrectLevel.M
                      });
                      return true;
                    };
                    if (!renderQr()) {
                      const retryTimer = setInterval(() => {
                        if (renderQr()) clearInterval(retryTimer);
                      }, 150);
                      setTimeout(() => clearInterval(retryTimer), 4000);
                    }
                  }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <div style={{ fontSize: '11px', color: '#64748b' }}>QR</div>
                </div>
              </div>

              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '12px', padding: '8px 12px', marginBottom: '14px' }}>
                <div style={{ fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR, letterSpacing: '0.06em' }}>{myFriendCode}</div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(myFriendCode);
                    showToast(`📋 フレンドコード「${myFriendCode}」をコピーしました`);
                  }}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  📋 コピー
                </button>
                <button
                  type="button"
                  onClick={() => setIsMyQrOpen(false)}
                  style={{ flex: 1, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  {t('close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {isScanQrOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px', color: '#fff' }}>
            <div style={{ width: '100%', maxWidth: '340px', background: '#0f172a', borderRadius: '24px', padding: '24px', textAlign: 'center', boxShadow: '0 25px 60px rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '900', color: '#38bdf8' }}>{t('scanQrCode')}</h3>
                <button type="button" onClick={() => setIsScanQrOpen(false)} style={{ ...bigCloseBtnStyle, background: '#1e293b', color: '#fff', border: '1px solid #475569' }}>✕</button>
              </div>

              {scannerError && (
                <div style={{ fontSize: '11px', color: '#f43f5e', background: 'rgba(244,63,94,0.15)', padding: '8px', borderRadius: '8px', marginBottom: '10px', lineHeight: '1.4' }}>
                  {scannerError}
                </div>
              )}

              <div style={{ width: '210px', height: '210px', margin: '0 auto 12px auto', border: '2px solid #38bdf8', borderRadius: '20px', overflow: 'hidden', background: '#000', position: 'relative' }}>
                <div ref={scannerRef} style={{ width: '100%', height: '100%' }}></div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'inline-block', padding: '8px 14px', background: PIN_BLUE_COLOR, color: '#fff', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                  📁 QR画像から読み込む
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0];
                        try {
                          const decodedText = await decodeQrFromImageFile(file);
                          await handleAddFriendByCode(decodedText);
                        } catch {
                          showWarning('⚠️ 画像からQRコードを読み取れませんでした。');
                        } finally {
                          e.target.value = '';
                        }
                      }
                    }}
                  />
                </label>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.08)', padding: '10px', borderRadius: '12px', marginBottom: '12px', textAlign: 'left' }}>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    placeholder="WAP-XXXX-XXXX"
                    value={manualFriendCodeInput}
                    onChange={(e) => setManualFriendCodeInput(e.target.value)}
                    style={{ flex: 1, padding: '8px 10px', borderRadius: '8px', border: '1px solid #475569', background: '#1e293b', color: '#fff', fontSize: '13px', outline: 'none', textTransform: 'uppercase' }}
                  />
                  <button
                    type="button"
                    disabled={isAddingFriend}
                    onClick={() => handleAddFriendByCode(manualFriendCodeInput)}
                    style={{ padding: '8px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', flexShrink: 0 }}
                  >
                    {isAddingFriend ? '送信中...' : '申請する'}
                  </button>
                </div>
              </div>

              <button
                onClick={() => setIsScanQrOpen(false)}
                style={{ width: '100%', padding: '11px', background: '#334155', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {selectedFriend && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '340px', width: '100%', padding: '24px', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setSelectedFriend(null)} style={bigCloseBtnStyle}>✕</button>
              </div>
              <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', fontSize: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px auto', fontWeight: 'bold' }}>
                {selectedFriend.name.charAt(0)}
              </div>
              <h3 style={{ margin: '0 0 4px 0', fontSize: '18px', fontWeight: '900' }}>{selectedFriend.name}</h3>
              {selectedFriend.friendCode && (
                <div style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginBottom: '6px' }}>
                  🔑 {selectedFriend.friendCode}
                </div>
              )}
              <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: '#64748b' }}>{selectedFriend.bio}</p>
              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '12px', marginBottom: '16px', border: '1px solid #e2e8f0', fontSize: '12px', color: '#334155' }}>
                📍 {t('posts')}: <b>{selectedFriend.postsCount}</b>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleRemoveFriendWithConfirm(selectedFriend)}
                  style={{ width: '100%', padding: '10px', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '12px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  🗑️ フレンドを解除する
                </button>
                <button
                  onClick={() => setSelectedFriend(null)}
                  style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
                >
                  {t('close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {selectedCalendarDate && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '380px', width: '100%', maxHeight: '80vh', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>📅 {selectedCalendarDate}</h3>
                <button type="button" onClick={() => setSelectedCalendarDate(null)} style={bigCloseBtnStyle}>✕</button>
              </div>

              <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', paddingRight: '4px' }}>
                {(() => {
                  const targetNorm = normalizeDateKey(selectedCalendarDate);
                  const daySpots = mySpots.filter(s => {
                    if (getSpotPhotoDateKey(s) === targetNorm) return true;
                    if (s.mediaList?.some(m => normalizeDateKey(m.createdAt) === targetNorm)) return true;
                    return false;
                  });

                  if (daySpots.length === 0) {
                    return <div style={{ textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>📭 この日の投稿はありません</div>;
                  }

                  return daySpots.map(s => (
                    <div key={s.id} onClick={() => { setSelectedCalendarDate(null); handleOpenSpot(s); }} style={{ display: 'flex', gap: '10px', background: '#f8fafc', padding: '10px', borderRadius: '12px', border: '1px solid #e2e8f0', cursor: 'pointer', alignItems: 'center' }}>
                      <div style={{ width: '50px', height: '50px', borderRadius: '8px', overflow: 'hidden', background: '#0f172a', flexShrink: 0 }}>
                        <img
                          src={resolveSpotThumbnailSrc(s)}
                          alt={s.title}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || s.cityName || 'WAP', s.fileType === 'video');
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {formatSpotAddressDisplay(s, userLangCode)} ・ {getSpotPhotoDateKey(s)}</div>
                      </div>
                    </div>
                  ));
                })()}
              </div>

              <button
                onClick={() => setSelectedCalendarDate(null)}
                style={{ width: '100%', marginTop: '12px', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {isTransferModalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100025, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR }}>🔄 引き継ぎコード入力・復元</h3>
                <button type="button" onClick={() => setIsTransferModalOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>
              <p style={{ margin: '0 0 12px 0', fontSize: '11px', color: '#475569', lineHeight: '1.5' }}>
                以前の端末やアプリで発行した「WAP1-」から始まる引き継ぎコードを貼り付けて復元できます。
              </p>

              {!isOnboarding && (
                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const code = buildCompactBackupCode();
                        setBackupCodeText(code);
                        navigator.clipboard?.writeText(code);
                        showToast('📋 引き継ぎコードをコピーしました');
                      }}
                      style={{ flex: 1, padding: '9px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      📋 コードをコピー
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadBackupJson}
                      style={{ flex: 1, padding: '9px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      💾 ファイル保存
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={3}
                    value={backupCodeText}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '11px', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
              )}

              <div style={{ background: '#f0f9ff', padding: '12px', borderRadius: '12px', border: '1px solid #bae6fd' }}>
                <label style={{ fontSize: '11px', fontWeight: '900', color: PIN_BLUE_COLOR, display: 'block', marginBottom: '6px' }}>
                  引き継ぎコード（WAP1-...）を入力
                </label>
                <input
                  ref={restoreCodeInputRef}
                  type="text"
                  placeholder="ここに WAP1-... の引き継ぎコードを貼り付け"
                  value={restoreCodeInput}
                  onChange={(e) => setRestoreCodeInput(e.target.value)}
                  style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #93c5fd', fontSize: '13px', background: '#ffffff', marginBottom: '8px', boxSizing: 'border-box' }}
                />
                <button
                  type="button"
                  onClick={() => handleRestoreFromBackupCode(restoreCodeInput)}
                  style={{ width: '100%', padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  引き継ぎコードで復元する ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {blockStageInfo && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100008, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
                  {t('blockUser')} ({blockStageInfo.stage}/2)
                </h3>
                <button type="button" onClick={() => setBlockStageInfo(null)} style={bigCloseBtnStyle}>✕</button>
              </div>

              {blockStageInfo.stage === 1 ? (
                <>
                  <p style={{ margin: '0 0 10px 0', fontSize: '11px', color: '#64748b' }}>
                    ブロックする理由を選択してください。ブロックすると相手の投稿やコメントは表示されなくなります。
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
                    {BLOCK_REASONS.map((r) => {
                      const active = blockStageInfo.reason === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setBlockStageInfo((prev) => (prev ? { ...prev, reason: r.id } : null))}
                          style={{
                            padding: '9px 12px',
                            borderRadius: '10px',
                            border: `1.5px solid ${active ? '#dc2626' : '#e2e8f0'}`,
                            background: active ? '#fef2f2' : '#ffffff',
                            color: active ? '#b91c1c' : '#0f172a',
                            fontSize: '12px',
                            fontWeight: 'bold',
                            textAlign: 'left',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span>{r.label}</span>
                          <span>{active ? '✓' : ''}</span>
                        </button>
                      );
                    })}
                  </div>

                  {blockStageInfo.reason === 'other' && (
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="ブロック理由の詳細（任意・100文字以内）"
                      value={blockStageInfo.note}
                      onChange={(e) => setBlockStageInfo((prev) => (prev ? { ...prev, note: e.target.value } : null))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', marginBottom: '14px', boxSizing: 'border-box' }}
                    />
                  )}

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setBlockStageInfo(null)}
                      style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                    >
                      {t('close')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlockStageInfo((prev) => (prev ? { ...prev, stage: 2 } : null))}
                      style={{ flex: 2, padding: '10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                    >
                      {t('next')} ➡️
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '12px', marginBottom: '14px', fontSize: '12px', color: '#991b1b', lineHeight: '1.6' }}>
                    <b>{blockStageInfo.targetDisplayName}</b> さんをブロックしますか？設定メニューの「ブロック中ユーザー管理」からいつでも解除できます。
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setBlockStageInfo((prev) => (prev ? { ...prev, stage: 1 } : null))}
                      style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                    >
                      ← {t('back')}
                    </button>
                    <button
                      type="button"
                      onClick={finalizeTwoStageBlockUser}
                      style={{ flex: 2, padding: '10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                    >
                      {t('blockUser')} 🚫
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {isDeleteAccountConfirmStage && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 100028, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.4)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
                  ⚠️ アカウント削除の最終確認 (2/2)
                </h3>
                <button type="button" onClick={() => setIsDeleteAccountConfirmStage(false)} style={bigCloseBtnStyle}>✕</button>
              </div>
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '12px', marginBottom: '16px', fontSize: '12px', color: '#991b1b', lineHeight: '1.6', fontWeight: 'bold' }}>
                【最終確認】アカウントを削除すると、あなたの投稿・プロフィール・フレンド・保存データはすべて消去され、元に戻せません。本当に削除しますか？
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsDeleteAccountConfirmStage(false)}
                  style={{ flex: 1, padding: '11px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  {t('back')}
                </button>
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={handleDeleteAccountAndPosts}
                  style={{ flex: 2, padding: '11px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: isDeletingAccount ? 'not-allowed' : 'pointer' }}
                >
                  {isDeletingAccount ? '削除中...' : '完全に削除する 🗑️'}
                </button>
              </div>
            </div>
          </div>
        )}

        {editingSpot && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100006, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '20px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✏️ 投稿を編集</h3>
                <button type="button" onClick={() => setEditingSpot(null)} style={bigCloseBtnStyle}>✕</button>
              </div>

              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '10px', boxSizing: 'border-box' }}
              />

              <textarea
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '12px', boxSizing: 'border-box' }}
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
                {ALL_MODES.map(({ cat, emoji, labelKey }) => {
                  const active = editCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEditCategory(cat)}
                      style={{
                        height: '42px',
                        padding: '0 6px',
                        borderRadius: '10px',
                        border: `2px solid ${active ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                        background: active ? '#f0f9ff' : '#ffffff',
                        color: active ? PIN_BLUE_COLOR : '#64748b',
                        fontWeight: 'bold',
                        fontSize: '11px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      <span>{emoji}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(labelKey)}</span>
                    </button>
                  );
                })}
              </div>

              <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', display: 'flex', gap: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editIsPetFriendly} onChange={(e) => setEditIsPetFriendly(e.target.checked)} />
                  <span>🐕 {t('petOk')}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editHasParking} onChange={(e) => setEditHasParking(e.target.checked)} />
                  <span>🅿️ {t('parkingOk')}</span>
                </label>
              </div>

              <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', maxHeight: '120px', overflowY: 'auto' }}>
                  {allUniqueSeasonalTagsForEdit.map((tagItem) => {
                    const selected = editSeasonalTags.includes(tagItem.label);
                    return (
                      <button
                        key={tagItem.id}
                        type="button"
                        onClick={() =>
                          setEditSeasonalTags((prev) =>
                            prev.includes(tagItem.label) ? prev.filter((item) => item !== tagItem.label) : [...prev, tagItem.label]
                          )
                        }
                        style={{
                          padding: '4px 9px',
                          borderRadius: '14px',
                          border: `1.5px solid ${selected ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                          background: selected ? PIN_BLUE_COLOR : '#ffffff',
                          color: selected ? '#ffffff' : '#0f172a',
                          fontSize: '11px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                        }}
                      >
                        {tagItem.emoji} {tagItem.label} {selected ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setEditingSpot(null)}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  {t('close')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedSpot}
                  style={{ flex: 2, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  {t('saveProfileBtn')} ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ピン絞り込み画面：「ペットOK」のすぐ横に「駐車場あり」を配置 */}
        {isModeSelectScreenOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100002, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <button
                type="button"
                aria-label={t('back')}
                onClick={() => setIsModeSelectScreenOpen(false)}
                style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '8px 14px', fontSize: '15px', fontWeight: '900', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                ← 戻る
              </button>

              <div style={{ fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t('filterBtn')}
              </div>

              <button
                type="button"
                onClick={handleClearCategoryFilter}
                style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '10px', padding: '6px 12px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                {t('clearModesBtn')}
              </button>
            </div>

            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(40px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: '16px', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                {ALL_MODES.map(({ cat, emoji, labelKey }) => {
                  const isSelected = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategoryFilter(cat)}
                      style={{
                        height: '48px',
                        padding: '0 12px',
                        borderRadius: '14px',
                        border: `2px solid ${isSelected ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                        background: isSelected ? '#f0f9ff' : '#ffffff',
                        color: isSelected ? PIN_BLUE_COLOR : '#334155',
                        fontWeight: '900',
                        fontSize: '13px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        boxShadow: isSelected ? '0 4px 14px rgba(2,132,199,0.14)' : 'none',
                        touchAction: 'manipulation',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <span style={{ fontSize: '18px', flexShrink: 0 }}>{emoji}</span>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(labelKey)}</span>
                      </span>
                      <span style={{ flexShrink: 0 }}>{isSelected ? '✓' : ''}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setFilterSavedOnly((prev) => !prev)}
                  style={{
                    height: '48px',
                    padding: '0 12px',
                    borderRadius: '14px',
                    border: `2px solid ${filterSavedOnly ? '#f43f5e' : '#e2e8f0'}`,
                    background: filterSavedOnly ? '#fff1f2' : '#ffffff',
                    color: filterSavedOnly ? '#e11d48' : '#334155',
                    fontWeight: '900',
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    boxShadow: filterSavedOnly ? '0 4px 14px rgba(244,63,94,0.16)' : 'none',
                    touchAction: 'manipulation',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '18px', flexShrink: 0 }}>❤️</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('savedOnlyFilter')}</span>
                  </span>
                  <span style={{ flexShrink: 0 }}>{filterSavedOnly ? '✓' : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterPetOk((prev) => !prev)}
                  style={{
                    height: '48px',
                    padding: '0 12px',
                    borderRadius: '14px',
                    border: `2px solid ${filterPetOk ? '#16a34a' : '#e2e8f0'}`,
                    background: filterPetOk ? '#f0fdf4' : '#ffffff',
                    color: filterPetOk ? '#15803d' : '#334155',
                    fontWeight: '900',
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    boxShadow: filterPetOk ? '0 4px 14px rgba(22,163,74,0.16)' : 'none',
                    touchAction: 'manipulation',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '18px', flexShrink: 0 }}>🐕</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('petOk')}</span>
                  </span>
                  <span style={{ flexShrink: 0 }}>{filterPetOk ? '✓' : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterParkingOk((prev) => !prev)}
                  style={{
                    height: '48px',
                    padding: '0 12px',
                    borderRadius: '14px',
                    border: `2px solid ${filterParkingOk ? '#16a34a' : '#e2e8f0'}`,
                    background: filterParkingOk ? '#f0fdf4' : '#ffffff',
                    color: filterParkingOk ? '#15803d' : '#334155',
                    fontWeight: '900',
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    boxShadow: filterParkingOk ? '0 4px 14px rgba(22,163,74,0.16)' : 'none',
                    touchAction: 'manipulation',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '18px', flexShrink: 0 }}>🅿️</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('parkingOk')}</span>
                  </span>
                  <span style={{ flexShrink: 0 }}>{filterParkingOk ? '✓' : ''}</span>
                </button>
              </div>

              <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '13px', fontWeight: '900', color: '#0f172a' }}>
                    {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)} × {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].emoji} {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].label}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowOtherSeasons((prev) => !prev)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '10px',
                      border: `1px solid ${showOtherSeasons ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                      background: showOtherSeasons ? '#e0f2fe' : '#ffffff',
                      color: showOtherSeasons ? PIN_BLUE_COLOR : '#334155',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      touchAction: 'manipulation',
                    }}
                  >
                    {showOtherSeasons ? '現在の季節に戻す ✓' : '他の季節を見る 🔄'}
                  </button>
                </div>

                {isViewModePrioritized && (
                  <div style={{ fontSize: '11px', color: PIN_BLUE_COLOR, background: '#e0f2fe', border: '1px solid #bae6fd', borderRadius: '8px', padding: '6px 10px', marginBottom: '10px', fontWeight: 'bold' }}>
                    🏔️ 「景色」モードON中：{getLocalizedLabelText(currentConfig.names, userLangCode)}の現在の季節（{SEASON_META[currentCountrySeason].emoji}{SEASON_META[currentCountrySeason].label}）の投稿を優先表示しています
                  </div>
                )}

                {showOtherSeasons && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '10px' }}>
                    {ALL_SEASON_KEYS.map((sKey) => {
                      const isCurrentSeasonTab = activeFilterSeason === sKey;
                      return (
                        <button
                          key={sKey}
                          type="button"
                          onClick={() => setActiveFilterSeason(sKey)}
                          style={{
                            padding: '7px 4px',
                            borderRadius: '10px',
                            border: `1.5px solid ${isCurrentSeasonTab ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                            background: isCurrentSeasonTab ? PIN_BLUE_COLOR : '#ffffff',
                            color: isCurrentSeasonTab ? '#ffffff' : '#0f172a',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            touchAction: 'manipulation',
                          }}
                        >
                          {SEASON_META[sKey].emoji} {SEASON_META[sKey].label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {availableFilterSeasonTags.map((tagItem) => {
                    const isPicked = selectedSeasonalTagLabels.includes(tagItem.label);
                    return (
                      <button
                        key={`${tagItem.season}-${tagItem.id}`}
                        type="button"
                        onClick={() => toggleSeasonalFilterTag(tagItem.label)}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '20px',
                          border: `1.5px solid ${isPicked ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                          background: isPicked ? PIN_BLUE_COLOR : '#ffffff',
                          color: isPicked ? '#ffffff' : '#0f172a',
                          fontSize: '12px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          touchAction: 'manipulation',
                        }}
                      >
                        <span>{tagItem.emoji}</span>
                        <span>{tagItem.label}</span>
                        {isPicked && <span>✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 初期設定（オンボーディング） */}
        {isOnboarding && (
          <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', touchAction: 'none' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '440px', width: '100%', maxHeight: '92dvh', overflowY: 'auto', padding: '24px 22px', boxShadow: '0 20px 60px rgba(0,0,0,0.15)', textAlign: 'center', touchAction: 'pan-y', border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
              <div style={{ fontSize: '36px', marginBottom: '4px' }}>🗺️</div>
              <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '900', color: PIN_BLUE_COLOR }}>wap</h1>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', margin: '14px 0 18px 0' }}>
                <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep >= 1 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
                <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep >= 2 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
                <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep >= 3 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
                <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep === 4 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
              </div>

              {onboardingStep === 1 && (
                <div style={{ textAlign: 'left' }}>
                  <h3 style={{ fontSize: '15px', margin: '0 0 8px 0', color: '#0f172a' }}>{t('step1Title')}</h3>
                  <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 14px 0' }}>{t('step1Desc')}</p>
                  <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '20px', touchAction: 'pan-y' }}>
                    {Object.entries(LANGUAGES).map(([code, lang]) => (
                      <div
                        key={code}
                        onClick={() => handleSelectLanguageWithNotice(code)}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '10px',
                          border: `2px solid ${userLangCode === code ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                          background: userLangCode === code ? '#f0f9ff' : '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ fontSize: '14px', fontWeight: 'bold' }}>{lang.flag} {lang.nativeName} ({lang.name})</span>
                        {userLangCode === code && <span style={{ color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>✓</span>}
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={() => setOnboardingStep(2)} style={{ width: '100%', padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                    {t('next')}
                  </button>
                </div>
              )}

              {onboardingStep === 2 && (
                <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
                  <h3 style={{ fontSize: '15px', margin: '0 0 4px 0', color: '#0f172a' }}>{t('step2Title')}</h3>
                  <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 10px 0' }}>{t('step2Desc')}</p>
                  <input
                    type="text"
                    placeholder={t('countrySearchPlaceholder')}
                    value={countrySearchQuery}
                    onChange={(e) => setCountrySearchQuery(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', marginBottom: '8px', boxSizing: 'border-box', touchAction: 'manipulation' }}
                  />

                  <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px', paddingRight: '4px', touchAction: 'pan-y' }}>
                    {Object.entries(filteredCountries).map(([region, countries]) => (
                      <div key={region}>
                        <div style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginBottom: '4px', borderBottom: '1px solid #e2e8f0', paddingBottom: '2px' }}>
                          {region}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {countries.map(([code, c]) => {
                            const isSelected = userCountry === code;
                            return (
                              <div
                                key={code}
                                onClick={() => setUserCountry(code)}
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: '8px',
                                  border: `2px solid ${isSelected ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                                  background: isSelected ? '#f0f9ff' : '#ffffff',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  cursor: 'pointer',
                                }}
                              >
                                <span style={{ fontSize: '13px', fontWeight: isSelected ? '900' : 'bold', color: isSelected ? PIN_BLUE_COLOR : '#0f172a' }}>
                                  {c.flag} {getLocalizedLabelText(c.names, userLangCode)}
                                </span>
                                {isSelected && <span style={{ color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '12px' }}>✓</span>}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" onClick={() => setOnboardingStep(1)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('back')}
                    </button>
                    <button type="button" onClick={() => setOnboardingStep(3)} style={{ flex: 2, padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('next')}
                    </button>
                  </div>
                </div>
              )}

              {onboardingStep === 3 && (() => {
                const isUserNameValid = currentUserNameCheck.ok;
                const isNicknameValid = nickname.trim().length >= 1 && nickname.trim().length <= 20;
                const canProceedStep3 = isUserNameValid && isNicknameValid && !isSavingProfile;
                return (
                  <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
                    <h3 style={{ fontSize: '15px', margin: '0 0 10px 0', color: '#0f172a' }}>{t('step3Title')}</h3>

                    <div style={{ marginBottom: '14px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsTransferModalOpen(true);
                          setTimeout(() => restoreCodeInputRef.current?.focus(), 120);
                        }}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          background: '#f0f9ff',
                          color: PIN_BLUE_COLOR,
                          border: `1px solid ${PIN_BLUE_COLOR}`,
                          borderRadius: '10px',
                          fontSize: '12px',
                          fontWeight: '900',
                          cursor: 'pointer',
                          touchAction: 'manipulation',
                        }}
                      >
                        🔄 引き継ぎコードをお持ちの方はこちら
                      </button>
                    </div>

                    <div style={{ background: '#f8fafc', border: '1.5px dashed #93c5fd', borderRadius: '16px', padding: '12px', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <label
                        style={{
                          width: '72px', height: '72px', borderRadius: '50%',
                          background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                          color: '#fff', fontSize: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          boxShadow: '0 6px 16px rgba(2,132,199,0.28)', cursor: 'pointer', position: 'relative', flexShrink: 0,
                          border: '3px solid #ffffff',
                          touchAction: 'manipulation',
                        }}
                      >
                        {!userAvatar && <span>👤</span>}
                        <span
                          style={{
                            position: 'absolute',
                            bottom: '-2px',
                            right: '-2px',
                            width: '26px',
                            height: '26px',
                            borderRadius: '50%',
                            background: '#0f172a',
                            color: '#ffffff',
                            border: '2px solid #ffffff',
                            fontSize: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          📷
                        </span>
                        <input type="file" accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
                      </label>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: '900', color: '#0f172a', marginBottom: '5px' }}>
                          プロフィールアイコン画像
                        </div>
                        <label
                          style={{
                            padding: '8px 12px',
                            background: PIN_BLUE_COLOR,
                            color: '#ffffff',
                            borderRadius: '10px',
                            fontSize: '11px',
                            fontWeight: '900',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            touchAction: 'manipulation',
                          }}
                        >
                          <span>📷</span>
                          <span>{userAvatar ? 'アイコンを変更・調整する' : '写真を選んでアイコンを設定'}</span>
                          <input type="file" accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
                        </label>
                        {userAvatar && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftAvatarDataUrl(userAvatar);
                              setDraftAvatarZoom(userAvatarZoom);
                              setDraftAvatarOffset(userAvatarOffset);
                              setIsAvatarEditorOpen(true);
                            }}
                            style={{
                              marginTop: '6px',
                              padding: '5px 10px',
                              background: '#e0f2fe',
                              color: PIN_BLUE_COLOR,
                              border: '1px solid #bae6fd',
                              borderRadius: '8px',
                              fontSize: '10px',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              display: 'block',
                            }}
                          >
                            🔍 位置・拡大率を微調整
                          </button>
                        )}
                      </div>
                    </div>

                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('userNameLabel')}</label>
                    <input
                      type="text"
                      maxLength={USERNAME_MAX_LEN}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="wap_travel.01"
                      value={userName}
                      onChange={(e) => setUserName(sanitizeUsernameInput(e.target.value))}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        marginTop: '4px',
                        marginBottom: userName.trim() && !isUserNameValid ? '4px' : '12px',
                        borderRadius: '10px',
                        border: `1.5px solid ${userName.trim() && !isUserNameValid ? '#ef4444' : isUserNameValid ? '#cbd5e1' : '#fca5a5'}`,
                        fontSize: '16px',
                        fontWeight: 'bold',
                        touchAction: 'manipulation',
                        boxSizing: 'border-box',
                      }}
                    />
                    {userName.trim() && !isUserNameValid && (
                      <div style={{ fontSize: '11px', color: '#dc2626', fontWeight: 'bold', marginBottom: '10px' }}>
                        {currentUserNameCheck.reason}
                      </div>
                    )}

                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('nicknameLabel')}</label>
                    <input
                      type="text"
                      maxLength={20}
                      placeholder="表示されるニックネームを入力"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        marginTop: '4px',
                        marginBottom: '12px',
                        borderRadius: '10px',
                        border: `1.5px solid ${isNicknameValid ? '#cbd5e1' : '#fca5a5'}`,
                        fontSize: '16px',
                        fontWeight: 'bold',
                        touchAction: 'manipulation',
                        boxSizing: 'border-box',
                      }}
                    />

                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('bioLabel')}</label>
                    <input
                      type="text"
                      value={userBio}
                      onChange={(e) => setUserBio(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', marginTop: '4px', marginBottom: '16px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                    />
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="button" onClick={() => setOnboardingStep(2)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                        {t('back')}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await handleSaveProfileWithValidation(false);
                          if (ok) {
                            setOnboardingStep(4);
                          }
                        }}
                        style={{
                          flex: 2,
                          padding: '12px',
                          background: canProceedStep3 ? PIN_BLUE_COLOR : '#94a3b8',
                          color: '#fff',
                          fontWeight: 'bold',
                          border: 'none',
                          borderRadius: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        {t('next')}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {onboardingStep === 4 && (
                <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
                  <h3 style={{ fontSize: '15px', margin: '0 0 8px 0', color: '#0f172a' }}>{t('step3TitleEula')}</h3>
                  <div
                    onScroll={(e) => {
                      const target = e.currentTarget;
                      if (target.scrollHeight - target.scrollTop <= target.clientHeight + 30) {
                        setHasScrolledToBottom(true);
                      }
                    }}
                    style={{ maxHeight: '180px', overflowY: 'auto', background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '11px', color: '#475569', lineHeight: '1.6', whiteSpace: 'pre-line', marginBottom: '10px', touchAction: 'pan-y' }}
                  >
                    {t('eulaFullText')}
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 'bold', cursor: hasScrolledToBottom ? 'pointer' : 'not-allowed', color: hasScrolledToBottom ? PIN_BLUE_COLOR : '#94a3b8', marginBottom: '16px' }}>
                    <input type="checkbox" disabled={!hasScrolledToBottom} checked={eulaChecked} onChange={(e) => setEulaChecked(e.target.checked)} />
                    <span>{t('eulaAgree')}</span>
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" onClick={() => setOnboardingStep(3)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('back')}
                    </button>
                    <button
                      type="button"
                      disabled={!eulaChecked || !hasScrolledToBottom}
                      onClick={handleCompleteOnboarding}
                      style={{
                        flex: 2,
                        padding: '12px',
                        background: (eulaChecked && hasScrolledToBottom) ? PIN_BLUE_COLOR : '#94a3b8',
                        color: '#fff',
                        fontWeight: 'bold',
                        border: 'none',
                        borderRadius: '12px',
                        cursor: (eulaChecked && hasScrolledToBottom) ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {t('startApp')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* プロフィール編集モーダル */}
        {isEditProfileOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '20px', maxWidth: '380px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>{t('editProfileBtn')}</h3>
                <button type="button" onClick={() => setIsEditProfileOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                <label
                  style={{
                    width: '72px', height: '72px', borderRadius: '50%',
                    background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                    color: '#fff', fontSize: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', position: 'relative', boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                    border: `2.5px solid ${PIN_BLUE_COLOR}`,
                  }}
                >
                  {!userAvatar && <span>👤</span>}
                  <span style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '24px', height: '24px', borderRadius: '50%', background: '#0f172a', color: '#fff', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff' }}>
                    📷
                  </span>
                  <input type="file" accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <label
                    style={{ padding: '6px 12px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: `1px solid ${PIN_BLUE_COLOR}`, borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    📷 アイコンを変更
                    <input type="file" accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
                  </label>
                  {userAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftAvatarDataUrl(userAvatar);
                        setDraftAvatarZoom(userAvatarZoom);
                        setDraftAvatarOffset(userAvatarOffset);
                        setIsAvatarEditorOpen(true);
                      }}
                      style={{ padding: '6px 10px', background: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      🔍 位置・拡大率調整
                    </button>
                  )}
                </div>
              </div>

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>
                {t('userNameLabel')}（残り変更可能: {remainingUsernameChanges}回 / 14日間）
              </label>
              <input
                type="text"
                maxLength={USERNAME_MAX_LEN}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={userName}
                onChange={(e) => setUserName(sanitizeUsernameInput(e.target.value))}
                style={{
                  width: '100%',
                  padding: '10px',
                  marginTop: '4px',
                  marginBottom: userName.trim() && !currentUserNameCheck.ok ? '4px' : '12px',
                  borderRadius: '8px',
                  border: `1.5px solid ${userName.trim() && !currentUserNameCheck.ok ? '#ef4444' : '#cbd5e1'}`,
                  fontSize: '16px',
                  fontWeight: 'bold',
                  touchAction: 'manipulation',
                  boxSizing: 'border-box',
                }}
              />
              {userName.trim() && !currentUserNameCheck.ok && (
                <div style={{ fontSize: '11px', color: '#dc2626', fontWeight: 'bold', marginBottom: '10px' }}>
                  {currentUserNameCheck.reason}
                </div>
              )}

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('nicknameLabel')}</label>
              <input
                type="text"
                maxLength={20}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                style={{ width: '100%', padding: '10px', marginTop: '4px', marginBottom: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 'bold', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('bioLabel')}</label>
              <input
                type="text"
                value={userBio}
                onChange={(e) => setUserBio(e.target.value)}
                style={{ width: '100%', padding: '10px', marginTop: '4px', marginBottom: '20px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />

              <button
                type="button"
                disabled={!currentUserNameCheck.ok || nickname.trim().length < 1 || isSavingProfile}
                onClick={() => {
                  handleSaveProfileWithValidation(true);
                }}
                style={{
                  width: '100%',
                  padding: '12px',
                  background: currentUserNameCheck.ok && nickname.trim().length >= 1 ? themeAccent : '#94a3b8',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: 'bold',
                  fontSize: '13px',
                  cursor: currentUserNameCheck.ok && nickname.trim().length >= 1 ? 'pointer' : 'not-allowed',
                }}
              >
                {t('saveProfileBtn')}
              </button>
            </div>
          </div>
        )}

        {/* ヘッダー */}
        <header style={{ height: '48px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: headerBgColor, color: headerTextColor, borderBottom: '1px solid #e2e8f0', flexShrink: 0, zIndex: 700, touchAction: 'manipulation' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
            <button type="button" onClick={() => setIsSettingsOpen(true)} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', padding: '4px', flexShrink: 0, color: headerTextColor }}>
              ☰
            </button>
            <h1 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR, letterSpacing: '-0.5px', flexShrink: 0 }}>wap</h1>
            <select
              value={userCountry}
              onChange={(e) => {
                setUserCountry(e.target.value);
                const conf = COUNTRIES[e.target.value];
                if (conf) {
                  setTargetCenter([conf.lat, conf.lon]);
                  setTargetZoom(conf.zoom);
                }
              }}
              style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '3px 4px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', maxWidth: '150px', textOverflow: 'ellipsis' }}
            >
              {Object.entries(COUNTRIES).map(([code, c]) => (
                <option key={code} value={code}>
                  {c.flag} {getLocalizedLabelText(c.names, userLangCode)}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              aria-label="Notifications"
              title="通知一覧"
              onClick={handleOpenNotificationsModal}
              style={{
                width: '34px', height: '34px', minWidth: '34px', minHeight: '34px', borderRadius: '50%',
                background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
                fontSize: '15px', fontWeight: 'bold', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative', touchAction: 'manipulation'
              }}
            >
              <span>✉️</span>
              {unreadNotificationCount > 0 && (
                <span style={{ position: 'absolute', top: '-3px', right: '-3px', background: '#ef4444', color: '#fff', borderRadius: '999px', padding: '1px 4px', fontSize: '9px', fontWeight: '900', lineHeight: '1.1' }}>
                  {Math.min(99, unreadNotificationCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label={t('retryBtn')}
              title="最新データに更新"
              disabled={isRefreshingLatest}
              onClick={handleHeaderLatestReload}
              style={{
                width: '34px', height: '34px', minWidth: '34px', minHeight: '34px', borderRadius: '50%',
                background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
                fontSize: '15px', fontWeight: 'bold', cursor: isRefreshingLatest ? 'default' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, touchAction: 'manipulation'
              }}
            >
              <span style={{ display: 'inline-block', transform: isRefreshingLatest ? 'rotate(180deg)' : 'none', transition: 'transform 0.35s ease' }}>
                🔄
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('profile')}
              style={{
                width: '34px', height: '34px', minWidth: '34px', minHeight: '34px', borderRadius: '50%',
                background: userAvatar ? `url(${userAvatar}) center/cover` : PIN_BLUE_COLOR,
                color: '#fff', border: 'none', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', position: 'relative'
              }}
            >
              {!userAvatar && '👤'}
              {receivedFriendRequests.length > 0 && (
                <span style={{ position: 'absolute', top: '-2px', right: '-2px', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444', border: '1.5px solid #fff' }} />
              )}
            </button>
          </div>
        </header>

        <div style={{ flex: 1, minHeight: 0, height: 'calc(100dvh - 48px - env(safe-area-inset-top, 0px))', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', padding: 0, margin: 0, boxSizing: 'border-box' }}>

          {/* マップタブ */}
          <div style={{ display: currentTab === 'map' ? 'flex' : 'none', flexDirection: 'column', height: '100%', width: '100%', flex: 1, minHeight: 0, position: 'relative', background: getMapContainerBgColor(mapTheme), border: 'none', boxSizing: 'border-box' }}>
            <div style={{ position: 'absolute', top: '10px', left: '12px', right: '12px', zIndex: 600, display: 'flex', flexDirection: 'column', gap: '6px', pointerEvents: 'none', boxSizing: 'border-box' }}>
              <div style={{ position: 'relative', pointerEvents: 'auto', boxSizing: 'border-box', touchAction: 'auto' }}>
                <form onSubmit={handleJumpLocationSearch} style={{ display: 'flex', gap: '8px', background: 'rgba(255,255,255,0.95)', color: '#000', backdropFilter: 'blur(10px)', padding: '5px 12px', borderRadius: '30px', boxShadow: '0 4px 18px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
                  <input
                    type="text"
                    placeholder={t('searchPlaceholder')}
                    value={mapSearchKeyword}
                    onChange={(e) => {
                      const v = e.target.value;
                      setMapSearchKeyword(v);
                      if (!v.trim()) setActiveSearchFilter('');
                    }}
                    style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', color: '#000', fontSize: '16px', fontWeight: '500', padding: '2px 4px', boxSizing: 'border-box', touchAction: 'manipulation' }}
                  />
                  <button
                    type="submit"
                    disabled={isSearchingLocation}
                    style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '20px', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', boxSizing: 'border-box', flexShrink: 0 }}
                  >
                    {isSearchingLocation ? '...' : '🔍'}
                  </button>
                </form>

                {mapSearchSuggestions.length > 0 && (
                  <div style={{ position: 'absolute', top: '40px', insetInline: 0, background: '#ffffff', color: '#000', borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', overflow: 'hidden', zIndex: 650, border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
                    {mapSearchSuggestions.map((item) => (
                      <div
                        key={item.place_id}
                        onClick={() => handleSelectMapSuggestion(item)}
                        style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxSizing: 'border-box' }}
                      >
                        <span>📍</span>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.display_name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pointerEvents: 'none', gap: '6px', boxSizing: 'border-box' }}>
                <button
                  type="button"
                  onClick={() => setIsModeSelectScreenOpen(true)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '20px',
                    border: '1px solid #e2e8f0',
                    background: !isAllModesSelected ? PIN_BLUE_COLOR : 'rgba(255,255,255,0.96)',
                    color: !isAllModesSelected ? '#ffffff' : '#0f172a',
                    fontWeight: 'bold',
                    fontSize: '11.5px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 'calc(100% - 96px)',
                    pointerEvents: 'auto',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                    touchAction: 'manipulation',
                  }}
                >
                  {filterButtonDisplayText}
                </button>

                <div style={{ display: 'flex', background: 'rgba(255,255,255,0.95)', padding: '3px 8px', borderRadius: '20px', boxShadow: '0 4px 18px rgba(0,0,0,0.1)', pointerEvents: 'auto', border: '1px solid #e2e8f0', boxSizing: 'border-box', touchAction: 'manipulation', flexShrink: 0 }}>
                  <select
                    value={displayScope}
                    onChange={(e) => setDisplayScope(e.target.value as DisplayScope)}
                    style={{ background: 'transparent', border: 'none', color: '#0f172a', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer', padding: '2px', outline: 'none' }}
                  >
                    <option value="world">{t('scopeWorld')}</option>
                    <option value="friends">{t('scopeFriends')}</option>
                    <option value="my">{t('scopeMy')}</option>
                  </select>
                </div>
              </div>

              {isViewModePrioritized && (
                <div style={{ alignSelf: 'flex-start', pointerEvents: 'auto', background: 'rgba(240, 249, 255, 0.96)', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '16px', padding: '4px 10px', fontSize: '10.5px', fontWeight: '900', boxShadow: '0 2px 10px rgba(2,132,199,0.14)', backdropFilter: 'blur(6px)' }}>
                  🏔️ 景色モード：{currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)}の現在季節（{SEASON_META[currentCountrySeason].emoji}{SEASON_META[currentCountrySeason].label}）の投稿を優先表示中
                </div>
              )}
            </div>

            <div ref={exportRef} style={{ flex: 1, width: '100%', height: '100%', minHeight: '200px', position: 'relative', background: getMapContainerBgColor(mapTheme), boxSizing: 'border-box' }}>
              <LeafletMapComponent
                spots={filteredSpots}
                center={currentMapCenter}
                zoom={currentMapZoom}
                targetCenter={targetCenter}
                targetZoom={targetZoom}
                theme={mapTheme}
                userLang={userLangCode}
                baseCountryCode={userCountry}
                currentSeason={currentCountrySeason}
                isViewModeActive={isViewModePrioritized}
                focusedSpotId={focusedSpotId}
                onFocusSpot={setFocusedSpotId}
                isVisibleTab={currentTab === 'map'}
                onMapReady={() => setIsMapReady(true)}
                onMoveEnd={handleMapMoveEnd}
                onSelectSpot={(spot) => {
                  setFocusedSpotId(null);
                  const nearby = spots.filter(s => isSpotVisibleForUser(s) && Math.abs(s.lat - spot.lat) < 0.005 && Math.abs(s.lon - spot.lon) < 0.005);
                  if (nearby.length > 1) {
                    setMultiPostsList(nearby);
                    setMultiPostSearchKeyword('');
                    setMultiPostSortType('newest');
                    setIsMultiPostsModalOpen(true);
                  } else {
                    handleOpenSpot(spot);
                  }
                }}
                onSelectCluster={(groupSpots) => {
                  setFocusedSpotId(null);
                  setMultiPostsList(groupSpots);
                  setMultiPostSearchKeyword('');
                  setMultiPostSortType('newest');
                  setIsMultiPostsModalOpen(true);
                }}
                onDoubleTap={handleMapDoubleTap}
              />

              {/* 右下のマップ操作ボタン群（メニューバーと被らないよう bottom: calc(82px + env(safe-area-inset-bottom, 0px)) に配置） */}
              <div style={{ position: 'absolute', bottom: 'calc(82px + env(safe-area-inset-bottom, 0px))', right: '16px', zIndex: 550, display: 'flex', flexDirection: 'column', gap: '8px', boxSizing: 'border-box' }}>
                <button
                  type="button"
                  title="現在地へ移動"
                  onClick={() => {
                    if (navigator.geolocation) {
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          const lat = pos.coords.latitude;
                          const lon = pos.coords.longitude;
                          setUserGpsCoords([lat, lon]);
                          setTargetCenter([lat, lon]);
                          setTargetZoom(15);
                          if (pendingUploads.length > 0) {
                            setManualLat(lat.toString());
                            setManualLon(lon.toString());
                            setIsCurrentLocationExif(false);
                            setAddressSearchQuery('📍 おおよその位置情報（現在地GPS）');
                          }
                          showToast('🎯 現在地へ移動しました');
                        },
                        (err) => {
                          console.error(err);
                          setIsLocationGuideOpen(true);
                        },
                        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                      );
                    } else {
                      showWarning('⚠️ お使いの端末では位置情報機能を利用できません。');
                    }
                  }}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  🎯
                </button>
                <button
                  type="button"
                  title="広域表示に切り替え"
                  onClick={handleStepZoomOut}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  🪟
                </button>
                <button
                  type="button"
                  title={t('exportMap')}
                  disabled={isExportingMap}
                  onClick={handleSaveMyMap}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0f172a', color: '#fff', border: 'none', boxShadow: '0 4px 16px rgba(0,0,0,0.3)', fontSize: '16px', cursor: isExportingMap ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  💾
                </button>
              </div>
            </div>

            {/* 左下の投稿ボタン：メニューバー（bottom: 4px, height: 54px）と被らないよう bottom: calc(82px + env(safe-area-inset-bottom, 0px)) に配置 */}
            <div style={{ position: 'absolute', bottom: 'calc(82px + env(safe-area-inset-bottom, 0px))', left: '16px', zIndex: 550, boxSizing: 'border-box' }}>
              <button
                type="button"
                onClick={() => setIsMediaTypePickerOpen(true)}
                style={{
                  padding: '11px 18px',
                  background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '30px',
                  fontWeight: '900',
                  fontSize: '13px',
                  boxShadow: '0 4px 20px rgba(2,132,199,0.42)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  touchAction: 'manipulation',
                }}
              >
                <span>📷＋</span>
                <span>{t('addMedia')}</span>
              </button>
            </div>
          </div>

          {/* タイムラインタブ：右端の動くスクロールバー線を非表示＆住所表示 */}
          {currentTab === 'timeline' && (
            <div className="scrollable-content wap-timeline-no-scrollbar" style={{ flex: 1, overflowY: isAnyTimelineCommentOpen ? 'hidden' : 'auto', background: '#0f172a', display: 'flex', flexDirection: 'column', scrollSnapType: isAnyTimelineCommentOpen ? 'none' : 'y mandatory', height: '100%', WebkitOverflowScrolling: 'touch', touchAction: isAnyTimelineCommentOpen ? 'none' : 'pan-y', paddingBottom: 'calc(92px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
              <div style={{ position: 'sticky', top: 0, zIndex: 500, padding: '10px 16px', background: 'rgba(15,23,42,0.9)', backdropFilter: 'blur(8px)', display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder={t('timelineSearchPlaceholder')}
                  value={timelineSearchKeyword}
                  onChange={(e) => setTimelineSearchKeyword(e.target.value)}
                  style={{ flex: 1, padding: '8px 12px', borderRadius: '20px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontSize: '16px', outline: 'none', touchAction: 'manipulation' }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                {timelineSpots.map((spot) => {
                  const isCommentsOpen = openCommentsForSpot[spot.id] || false;
                  const visibleComments = (spot.comments || []).filter((c) => isCommentVisibleForUser(c));
                  const distBadge = getSpotDistanceBadgeText(spot);
                  const authorBadgeText = getSpotAuthorBadgeLabel(spot);
                  const authorHandleText = getSpotAuthorHandleLabel(spot);
                  const spotAvSrc = getSpotAvatarSrc(spot);
                  const mediaItems = getSpotMediaItems(spot);
                  const formattedAddress = formatSpotAddressDisplay(spot, userLangCode);

                  return (
                    <div
                      key={spot.id}
                      onClick={() => {
                        if (!isCommentsOpen) handleOpenSpot(spot);
                      }}
                      style={{ width: '100%', height: 'calc(100dvh - 48px - env(safe-area-inset-top, 0px))', scrollSnapAlign: 'start', scrollSnapStop: 'always', position: 'relative', display: 'flex', flexDirection: 'column', background: '#0f172a', overflow: 'hidden', cursor: 'pointer', flexShrink: 0, touchAction: isCommentsOpen ? 'none' : 'pan-y' }}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          padding: '8px 14px',
                          background: '#0f172a',
                          borderBottom: '1px solid rgba(255,255,255,0.1)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexShrink: 0,
                          zIndex: 25,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                          <div
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              background: spotAvSrc ? `url(${spotAvSrc}) center/cover` : PIN_BLUE_COLOR,
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 'bold',
                              fontSize: '12px',
                              flexShrink: 0,
                              border: '1.5px solid #ffffff',
                              overflow: 'hidden',
                            }}
                          >
                            {!spotAvSrc && (spot.userName || 'T').charAt(0)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '12px', fontWeight: '900', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {authorHandleText}
                            </div>
                            <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#bae6fd', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {authorBadgeText}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openFullscreenMedia(mediaItems, 0, spot.title)}
                          style={{
                            background: 'rgba(255,255,255,0.14)',
                            color: '#ffffff',
                            border: '1px solid rgba(255,255,255,0.28)',
                            borderRadius: '14px',
                            padding: '5px 10px',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          ⛶
                        </button>
                      </div>

                      <div style={{ flex: 1, width: '100%', minHeight: 0, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {spot.fileType === 'video' ? (
                          <TimelineAutoVideo
                            src={spot.fileUrl}
                            fallbackThumb={spot.thumbUrl}
                            spotTitle={spot.title || formattedAddress}
                            isMuted={isTimelineMuted}
                            onToggleMute={() => setIsTimelineMuted((prev) => !prev)}
                          />
                        ) : (
                          <img
                            src={resolveMediaSrc(spot.fileUrl, spot.thumbUrl, spot.title || formattedAddress || 'WAP', false)}
                            alt={spot.title}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || formattedAddress || 'WAP', false);
                            }}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            loading="lazy"
                          />
                        )}
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 55%, rgba(0,0,0,0.2) 100%)', pointerEvents: 'none' }}></div>
                      </div>

                      <div style={{ position: 'absolute', bottom: '84px', left: '14px', right: '76px', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontSize: '11px', color: '#e0f2fe', fontWeight: 'bold' }}>
                              📍 {formattedAddress} ・ {getSpotPhotoDateKey(spot)}
                              {distBadge ? ` (${distBadge})` : ''}
                            </div>
                          </div>
                          {!isMyOwnedSpot(spot) && (
                            <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto' }}>
                              <button
                                type="button"
                                onClick={() => openReportModalForSpot(spot)}
                                style={{ background: 'rgba(239,68,68,0.22)', color: '#fecaca', border: '1px solid rgba(248,113,113,0.45)', borderRadius: '8px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                              >
                                🚨 通報
                              </button>
                              {spot.userId !== 'user-official' && (
                                <button
                                  type="button"
                                  onClick={() => startTwoStageBlockUser(spot.userId, spot.userName)}
                                  style={{ background: 'rgba(15,23,42,0.75)', color: '#e2e8f0', border: '1px solid rgba(148,163,184,0.45)', borderRadius: '8px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                >
                                  🚫 ブロック
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <h3 style={{ margin: '0 0 3px 0', fontSize: '15px', fontWeight: 'bold' }}>{spot.title}</h3>
                        {spot.description && (
                          <p style={{ margin: 0, fontSize: '12px', color: '#e2e8f0', lineHeight: '1.35' }}>{spot.description}</p>
                        )}
                      </div>

                      <div style={{ position: 'absolute', right: '14px', bottom: '165px', display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleToggleLike(spot.id)}
                          style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '26px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                        >
                          <span>{likedSpotIds.includes(spot.id) ? '❤️' : '🤍'}</span>
                          <span style={{ fontSize: '11px', fontWeight: 'bold' }}>{spot.savedCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: !prev[spot.id] }))}
                          style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '24px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                        >
                          <span>💬</span>
                          <span style={{ fontSize: '11px', fontWeight: 'bold' }}>{visibleComments.length}</span>
                        </button>
                      </div>

                      {isCommentsOpen && (
                        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 99990, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', touchAction: 'none' }} onClick={(e) => { e.stopPropagation(); setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false })); }}>
                          <div style={{ background: '#ffffff', color: '#0f172a', width: '100%', maxHeight: '72vh', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', display: 'flex', flexDirection: 'column', boxShadow: '0 -10px 40px rgba(0,0,0,0.3)', padding: '16px', paddingBottom: isKeyboardOpen ? '16px' : 'calc(84px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', touchAction: 'pan-y' }} onClick={(e) => e.stopPropagation()}>
                            <div style={{ width: '40px', height: '4px', background: '#cbd5e1', borderRadius: '2px', alignSelf: 'center', marginBottom: '12px' }}></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: '#0f172a' }}>💬 コメント ({visibleComments.length})</h3>
                              <button type="button" onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false }))} style={bigCloseBtnStyle}>✕</button>
                            </div>

                            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '12px', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}>
                              {visibleComments.length > 0 ? (
                                visibleComments.map(c => {
                                  const isMyComment = (c.userId && myOwnerIds.has(c.userId)) || c.userName === userName || c.userName === nickname;
                                  const cNick = getCommentDisplayName(c, spot);
                                  const isAuthor = isAuthorOfSpot(c, spot);
                                  const cAvSrc = getCommentAvatarSrc(c);
                                  return (
                                    <div key={c.id} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                                      <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: cAvSrc ? `url(${cAvSrc}) center/cover` : PIN_BLUE_COLOR, color: '#fff', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', flexShrink: 0, overflow: 'hidden' }}>
                                        {!cAvSrc && cNick.charAt(0)}
                                      </div>
                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        {isAuthor && (
                                          <div style={{ fontSize: '10px', fontWeight: '900', color: PIN_BLUE_COLOR, marginBottom: '1px' }}>
                                            ✓ 投稿者
                                          </div>
                                        )}
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                                          <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#334155' }}>{cNick}</span>
                                          {!isMyComment && (
                                            <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                              <button
                                                type="button"
                                                onClick={() => openReportModalForComment(spot.id, c)}
                                                style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                              >
                                                🚨
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => startTwoStageBlockUser(c.userId || c.userName, cNick)}
                                                style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                              >
                                                🚫
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                        <div style={{ fontSize: '13px', color: '#0f172a', lineHeight: '1.4', wordBreak: 'break-word' }}>{c.text}</div>
                                        <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '2px' }}>{c.createdAt}</div>
                                      </div>
                                    </div>
                                  );
                                })
                              ) : (
                                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: '12px' }}>💬 まだコメントはありません</div>
                              )}
                            </div>

                            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', touchAction: 'manipulation' }}>
                              <input
                                type="text"
                                placeholder={t('modalCommentPlaceholder')}
                                value={newCommentText}
                                onFocus={() => setIsKeyboardOpen(true)}
                                onBlur={() => setTimeout(() => setIsKeyboardOpen(false), 120)}
                                onChange={(e) => setNewCommentText(e.target.value)}
                                style={{ flex: 1, padding: '10px 14px', borderRadius: '24px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '14px', outline: 'none', touchAction: 'manipulation' }}
                              />
                              <button
                                onClick={() => {
                                  handleAddComment(spot.id, newCommentText);
                                }}
                                style={{ padding: '8px 16px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '20px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', touchAction: 'manipulation' }}
                              >
                                {t('commentSend')}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ランキングタブ */}
          {currentTab === 'ranking' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(92px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <h2 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px' }}>🏆 {t('ranking')} (TOP 100)</h2>
              {rankingSpots.map((s, i) => {
                const rank = i + 1;
                const distBadge = getSpotDistanceBadgeText(s);
                const formattedAddress = formatSpotAddressDisplay(s, userLangCode);
                const rowStyle =
                  rank === 1
                    ? { background: 'linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)', border: '2px solid #eab308', borderRadius: '14px', marginBottom: '8px' }
                    : rank === 2
                    ? { background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)', border: '2px solid #94a3b8', borderRadius: '14px', marginBottom: '8px' }
                    : rank === 3
                    ? { background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)', border: '2px solid #ea580c', borderRadius: '14px', marginBottom: '8px' }
                    : rank <= 10
                    ? { background: '#f0f9ff', border: '1.5px solid #7dd3fc', borderRadius: '12px', marginBottom: '6px' }
                    : { borderBottom: '1px solid #e2e8f0' };

                const rankBadgeColor =
                  rank === 1 ? '#ca8a04' : rank === 2 ? '#475569' : rank === 3 ? '#c2410c' : rank <= 10 ? PIN_BLUE_COLOR : '#64748b';

                const rankIconLabel =
                  rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank <= 10 ? '🔥' : '';

                return (
                  <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ padding: '12px', display: 'flex', gap: '12px', alignItems: 'center', cursor: 'pointer', ...rowStyle }}>
                    <span style={{ fontSize: rank <= 3 ? '17px' : '14px', fontWeight: '900', minWidth: '38px', color: rankBadgeColor }}>
                      {rankIconLabel}#{rank}
                    </span>
                    <div style={{ width: '50px', height: '50px', borderRadius: '8px', overflow: 'hidden', background: '#0f172a', flexShrink: 0, border: rank <= 3 ? `2px solid ${rankBadgeColor}` : 'none' }}>
                      <img
                        src={resolveSpotThumbnailSrc(s)}
                        alt={s.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || formattedAddress || 'WAP', s.fileType === 'video');
                        }}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
                      <div style={{ fontSize: '11px', color: '#334155', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' }}>
                        📍 住所: {formattedAddress}
                        {distBadge ? ` (${distBadge})` : ''}
                      </div>
                      <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '2px' }}>
                        {s.isPetFriendly ? `🐕 ${t('petOk')} | ` : ''}
                        {s.hasParking ? `🅿️ ${t('parkingOk')} | ` : ''}
                        👀 {s.viewsCount} | ❤️ {s.savedCount}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* マイページタブ */}
          {currentTab === 'profile' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(92px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <div style={{ background: '#f8fafc', borderRadius: '20px', padding: '20px', border: '1px solid #e2e8f0', textAlign: 'center', boxSizing: 'border-box', marginBottom: '12px' }}>
                <label
                  title="タップしてアイコン写真を変更"
                  style={{ width: '76px', height: '76px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px auto', boxShadow: '0 4px 12px rgba(0,0,0,0.12)', cursor: 'pointer', position: 'relative', border: `2.5px solid ${PIN_BLUE_COLOR}`, touchAction: 'manipulation' }}
                >
                  {!userAvatar && <span>👤</span>}
                  <span style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '26px', height: '26px', borderRadius: '50%', background: '#0f172a', color: '#fff', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff' }}>
                    📷
                  </span>
                  <input type="file" accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
                </label>
                <div style={{ fontSize: '10px', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginBottom: '8px' }}>
                  アイコンをタップして写真を変更・調整
                </div>
                <h2 style={{ margin: '0 0 2px 0', fontSize: '18px' }}>{displayName}</h2>
                {(savedUserName || userName) && (
                  <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', marginBottom: '6px' }}>@{savedUserName || userName}</div>
                )}
                <span style={{ fontSize: '11px', background: userRank.color, color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold', display: 'inline-block', marginBottom: '6px' }}>{userRank.title}</span>
                <p style={{ margin: '0 0 10px 0', fontSize: '12px', color: '#64748b' }}>{userBio}</p>

                <div
                  onClick={() => {
                    navigator.clipboard?.writeText(myFriendCode);
                    showToast(`📋 フレンドコード「${myFriendCode}」をコピーしました`);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '12px', padding: '5px 12px', fontSize: '11px', fontWeight: '900', cursor: 'pointer', marginBottom: '12px' }}
                >
                  <span>🔑 {myFriendCode}</span>
                  <span>📋</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
                  <button
                    type="button"
                    onClick={() => setIsEditProfileOpen(true)}
                    style={{ padding: '7px 14px', background: '#ffffff', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', touchAction: 'manipulation' }}
                  >
                    {t('editProfileBtn')}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', textAlign: 'center', marginBottom: '16px' }}>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{mySpots.length}</div>
                    <div style={{ fontSize: '10px', color: '#64748b' }}>{t('posts')}</div>
                  </div>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{visitedCountryCount}</div>
                    <div style={{ fontSize: '10px', color: '#64748b' }}>{t('visited')}</div>
                  </div>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: PIN_BLUE_COLOR }}>{totalMyViewsCount}</div>
                    <div style={{ fontSize: '10px', color: '#64748b' }}>Views</div>
                  </div>
                  <div
                    onClick={() => setProfileSubTab('saved')}
                    style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0', cursor: 'pointer' }}
                  >
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f43f5e' }}>{totalMySavedCount}</div>
                    <div style={{ fontSize: '10px', color: '#64748b' }}>{t('savesLabel')}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginBottom: '8px' }}>
                  <button
                    onClick={() => setIsMyQrOpen(true)}
                    style={{ flex: 1, padding: '10px 12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    <span>{t('myQrCode')}</span>
                  </button>
                  <button
                    onClick={() => setIsScanQrOpen(true)}
                    style={{ flex: 1, padding: '10px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    <span>{t('scanQrCode')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleOpenDataTransferModal}
                  style={{ width: '100%', padding: '9px 12px', background: '#ffffff', color: PIN_BLUE_COLOR, border: `1px solid ${PIN_BLUE_COLOR}`, borderRadius: '10px', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}
                >
                  {t('transferMenuBtn')}
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '4px', marginBottom: '12px' }}>
                {(['posts', 'timeline', 'saved', 'badges', 'friends'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setProfileSubTab(tab)}
                    style={{
                      padding: '8px 2px',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      background: profileSubTab === tab ? themeAccent : '#f8fafc',
                      color: profileSubTab === tab ? '#fff' : '#64748b',
                      fontWeight: 'bold',
                      fontSize: '10px',
                      cursor: 'pointer',
                      textAlign: 'center',
                      position: 'relative',
                    }}
                  >
                    {tab === 'posts' ? t('tabPosts') : tab === 'timeline' ? t('tabTimeline') : tab === 'saved' ? t('tabSaved') : tab === 'badges' ? t('tabBadges') : t('tabFriends')}
                    {tab === 'friends' && receivedFriendRequests.length > 0 && (
                      <span style={{ position: 'absolute', top: '-4px', right: '-2px', background: '#ef4444', color: '#fff', borderRadius: '999px', padding: '1px 5px', fontSize: '9px', fontWeight: '900' }}>
                        {receivedFriendRequests.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {profileSubTab === 'posts' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                  {mySpots.map((s) => (
                    <div key={s.id} style={{ borderRadius: '12px', overflow: 'hidden', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>
                      <div onClick={() => handleOpenSpot(s)} style={{ height: '130px', background: '#0f172a', position: 'relative', cursor: 'pointer', overflow: 'hidden' }}>
                        <img
                          src={resolveSpotThumbnailSrc(s)}
                          alt={s.title}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || s.cityName || 'WAP', s.fileType === 'video');
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          loading="lazy"
                        />
                      </div>
                      <div style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                        <span
                          onClick={() => handleOpenSpot(s)}
                          style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer', flex: 1 }}
                        >
                          {s.title}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestDeleteMySpot(s.id);
                          }}
                          style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 7px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {profileSubTab === 'timeline' && (
                <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0', position: 'relative' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '12px' }}>
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>📸 {calendarYear}/{calendarMonth}</div>
                      <div style={{ fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{monthlyLogSummary.postCount}</div>
                    </div>
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>🌍 {t('visited')}</div>
                      <div style={{ fontSize: '16px', fontWeight: '900', color: '#10b981' }}>{monthlyLogSummary.countryCount}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => handleStepCalendarMonth(-1)}
                      style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                    >
                      ◀
                    </button>
                    <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 'bold', textAlign: 'center' }}>{t('tabTimeline')}</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                      {isViewingPastMonth ? (
                        <button
                          type="button"
                          onClick={() => handleStepCalendarMonth(1)}
                          style={{ width: '32px', height: '32px', borderRadius: '8px', border: `1px solid ${PIN_BLUE_COLOR}`, background: '#f0f9ff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          ▶
                        </button>
                      ) : (
                        <div style={{ width: '32px', height: '32px' }} />
                      )}
                    </div>
                  </div>

                  {(() => {
                    const year = calendarYear;
                    const month = calendarMonth - 1;
                    const firstDayIndex = new Date(year, month, 1).getDay();
                    const daysInMonth = new Date(year, month + 1, 0).getDate();

                    const postMap = new Map<string, Spot>();
                    mySpots.forEach(s => {
                      const photoKey = getSpotPhotoDateKey(s);
                      if (photoKey) postMap.set(photoKey, s);
                      s.mediaList?.forEach(m => {
                        const normMedia = normalizeDateKey(m.createdAt);
                        if (normMedia) postMap.set(normMedia, s);
                      });
                    });

                    const daysArray = [];
                    for (let i = 0; i < firstDayIndex; i++) {
                      daysArray.push(null);
                    }
                    for (let d = 1; d <= daysInMonth; d++) {
                      const mStr = String(month + 1).padStart(2, '0');
                      const dStr = String(d).padStart(2, '0');
                      const canonicalKey = `${year}/${mStr}/${dStr}`;
                      const foundSpot: Spot | undefined = postMap.get(canonicalKey);

                      daysArray.push({ day: d, dateStr: canonicalKey, spot: foundSpot });
                    }

                    return (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
                        {daysArray.map((item, idx) => {
                          if (!item) return <div key={idx} style={{ height: '44px' }}></div>;
                          return (
                            <div
                              key={idx}
                              onClick={() => {
                                if (item.spot) {
                                  setSelectedCalendarDate(item.dateStr);
                                }
                              }}
                              style={{
                                height: '44px',
                                borderRadius: '8px',
                                background: '#ffffff',
                                color: '#334155',
                                border: `2px solid ${item.spot ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: item.spot ? 'pointer' : 'default',
                                position: 'relative',
                                overflow: 'hidden'
                              }}
                            >
                              {item.spot ? (
                                <>
                                  <img
                                    src={resolveSpotThumbnailSrc(item.spot)}
                                    alt="thumb"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(item.spot!.title || 'WAP', item.spot!.fileType === 'video');
                                    }}
                                    style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }}
                                  />
                                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <span style={{ fontSize: '11px', fontWeight: '900', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>{item.day}</span>
                                  </div>
                                </>
                              ) : (
                                <span style={{ fontSize: '11px', color: '#94a3b8' }}>{item.day}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {profileSubTab === 'saved' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '6px' }}>
                  {savedSpots.map((s) => (
                    <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ height: '100px', borderRadius: '10px', overflow: 'hidden', cursor: 'pointer', background: '#0f172a', position: 'relative' }}>
                      <img
                        src={resolveSpotThumbnailSrc(s)}
                        alt={s.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || 'WAP', s.fileType === 'video');
                        }}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
              )}

              {profileSubTab === 'badges' && (
                <div style={{ padding: '16px', background: '#f8fafc', borderRadius: '12px', textAlign: 'center', color: '#64748b', fontSize: '12px', border: '1px solid #e2e8f0' }}>
                  🏅 {userRank.title}
                </div>
              )}

              {profileSubTab === 'friends' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 'bold' }}>{t('tabFriends')} ({acceptedFriends.length})</span>
                    <button onClick={() => setIsScanQrOpen(true)} style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                      {t('scanQrCode')}
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', background: '#f8fafc', padding: '8px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                    <input
                      type="text"
                      placeholder="WAP-XXXX-XXXX"
                      value={manualFriendCodeInput}
                      onChange={(e) => setManualFriendCodeInput(e.target.value)}
                      style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '13px', outline: 'none', textTransform: 'uppercase' }}
                    />
                    <button
                      type="button"
                      disabled={isAddingFriend}
                      onClick={() => handleAddFriendByCode(manualFriendCodeInput)}
                      style={{ padding: '7px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', flexShrink: 0 }}
                    >
                      {isAddingFriend ? '送信中...' : '申請する'}
                    </button>
                  </div>

                  {receivedFriendRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#fffbeb', padding: '8px 10px', borderRadius: '10px', border: '1px solid #fde68a' }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 'bold' }}>{req.name}</div>
                        <div style={{ fontSize: '10px', color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>{req.friendCode}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApproveFriendRequest(req)}
                        style={{ padding: '6px 10px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        承認 ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelOrDeclineFriendRequest(req, false)}
                        style={{ padding: '6px 8px', background: '#f1f5f9', color: '#64748b', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        拒否 ✕
                      </button>
                    </div>
                  ))}

                  {sentFriendRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', padding: '8px 10px', borderRadius: '10px', border: '1px solid #e2e8f0' }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 'bold' }}>{req.name}（申請中）</div>
                        <div style={{ fontSize: '10px', color: '#64748b' }}>{req.friendCode}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCancelOrDeclineFriendRequest(req, true)}
                        style={{ padding: '5px 9px', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        取消 ✕
                      </button>
                    </div>
                  ))}

                  {acceptedFriends.map((f) => (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFriend(f)}
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', cursor: 'pointer' }}
                    >
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '14px', flexShrink: 0 }}>
                        {f.name.charAt(0)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</div>
                        <div style={{ fontSize: '10px', color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>{f.friendCode}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveFriendWithConfirm(f);
                        }}
                        style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '5px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                      >
                        🗑️
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 下のメニュー選択バー：もっと下（bottom: calc(4px + env(safe-area-inset-bottom, 0px)) / height: 56px）に下げて投稿ボタンと重ならないように配置 */}
        {!isOnboarding && !isMultiPostsModalOpen && !isModeSelectScreenOpen && !isKeyboardOpen && pendingUploads.length === 0 && !selectedSpot && (
          <nav style={{ position: 'fixed', bottom: 'calc(4px + env(safe-area-inset-bottom, 0px))', left: '16px', right: '16px', maxWidth: '420px', margin: '0 auto', height: '56px', background: 'rgba(255, 255, 255, 0.98)', backdropFilter: 'blur(12px)', border: '1px solid #cbd5e1', borderRadius: '28px', boxShadow: '0 6px 24px rgba(0, 0, 0, 0.2)', display: 'flex', justifyContent: 'space-around', alignItems: 'center', zIndex: 950, boxSizing: 'border-box', padding: '0 8px', touchAction: 'manipulation' }}>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('map'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'map' ? '900' : 'normal', color: currentTab === 'map' ? themeAccent : '#64748b', padding: '4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '19px' }}>🗺️</span><span>{t('map')}</span>
            </button>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('timeline'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'timeline' ? '900' : 'normal', color: currentTab === 'timeline' ? themeAccent : '#64748b', padding: '4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '19px' }}>🗓️</span><span>{t('feed')}</span>
            </button>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('ranking'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'ranking' ? '900' : 'normal', color: currentTab === 'ranking' ? themeAccent : '#64748b', padding: '4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '19px' }}>🏆</span><span>{t('ranking')}</span>
            </button>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('profile'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'profile' ? '900' : 'normal', color: currentTab === 'profile' ? themeAccent : '#64748b', padding: '4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', flex: 1, touchAction: 'manipulation', position: 'relative' }}>
              <span style={{ fontSize: '19px' }}>👤</span><span>{t('profile')}</span>
              {receivedFriendRequests.length > 0 && (
                <span style={{ position: 'absolute', top: '3px', right: '22%', width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }} />
              )}
            </button>
          </nav>
        )}

        {/* 設定メニュー・利用規約・ガイド・フルスクリーン・詳細・投稿モーダル */}
        {isSettingsOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 6000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '400px', width: '100%', maxHeight: '85vh', overflowY: 'auto', touchAction: 'pan-y' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>{t('settings')}</h3>
                <button type="button" onClick={() => setIsSettingsOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '8px', gap: '10px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 'bold' }}>{t('notifSettingLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>{t('notifSettingDesc')}</div>
                </div>
                <FlickToggleSwitch
                  checked={notificationsEnabled}
                  onChange={(next) => {
                    setNotificationsEnabled(next);
                    showToast(next ? '✉️ アプリ内通知をオンにしました' : '🔕 アプリ内通知をオフにしました');
                  }}
                  activeColor={PIN_BLUE_COLOR}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f0f9ff', padding: '10px 12px', borderRadius: '10px', border: '1px solid #bae6fd', marginBottom: '12px', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 'bold', color: PIN_BLUE_COLOR }}>{t('deviceBannerLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#475569' }}>{t('deviceBannerDesc')}</div>
                </div>
                <FlickToggleSwitch
                  checked={browserNotifPermission === 'granted'}
                  onChange={(next) => {
                    if (next) {
                      void handleRequestDeviceNotificationPermission();
                    } else {
                      showToast('ℹ️ 端末の設定アプリから通知をオフに切り替えられます');
                    }
                  }}
                  activeColor="#10b981"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsSettingsOpen(false);
                  handleOpenDataTransferModal();
                }}
                style={{ width: '100%', padding: '10px 12px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '12px', textAlign: 'left' }}
              >
                {t('transferMenuBtn')}
              </button>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('langSetting')}</label>
                <select
                  value={userLangCode}
                  onChange={(e) => handleSelectLanguageWithNotice(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 'bold' }}
                >
                  {Object.entries(LANGUAGES).map(([code, lang]) => (
                    <option key={code} value={code}>
                      {lang.flag} {lang.nativeName} ({lang.name})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('mapColorSetting')}</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                  {(
                    [
                      { id: 'light', labelKey: 'mapColorWhite' },
                      { id: 'dark', labelKey: 'mapColorDark' },
                      { id: 'pastel', labelKey: 'mapColorBase' },
                    ] as const
                  ).map(({ id, labelKey }) => {
                    const active = mapTheme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setMapTheme(id)}
                        style={{
                          padding: '8px 6px',
                          borderRadius: '10px',
                          border: `2px solid ${active ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                          background: active ? '#f0f9ff' : '#ffffff',
                          color: active ? PIN_BLUE_COLOR : '#0f172a',
                          fontSize: '11px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                        }}
                      >
                        {t(labelKey)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('baseCountrySetting')} ({Object.keys(COUNTRIES).length}カ国対応)</label>
                <input
                  type="text"
                  placeholder={t('countrySearchPlaceholder')}
                  value={countrySearchQuery}
                  onChange={(e) => setCountrySearchQuery(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', marginBottom: '6px', boxSizing: 'border-box', touchAction: 'manipulation' }}
                />

                <div className="scrollable-content" style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px', touchAction: 'pan-y' }}>
                  {Object.entries(filteredCountries).map(([region, countries]) => (
                    <div key={region}>
                      <div style={{ fontSize: '10px', fontWeight: 'bold', color: PIN_BLUE_COLOR, margin: '4px 0' }}>{region}</div>
                      {countries.map(([code, c]) => {
                        const isSelected = userCountry === code;
                        return (
                          <div
                            key={code}
                            onClick={() => setUserCountry(code)}
                            style={{
                              padding: '6px 8px',
                              borderRadius: '6px',
                              background: isSelected ? '#f0f9ff' : '#ffffff',
                              border: `1px solid ${isSelected ? PIN_BLUE_COLOR : '#f1f5f9'}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              cursor: 'pointer',
                              fontSize: '12px'
                            }}
                          >
                            <span style={{ fontWeight: isSelected ? 'bold' : 'normal', color: isSelected ? PIN_BLUE_COLOR : '#0f172a' }}>
                              {c.flag} {getLocalizedLabelText(c.names, userLangCode)}
                            </span>
                            {isSelected && <span style={{ color: PIN_BLUE_COLOR, fontSize: '11px' }}>✓</span>}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {blockedUsers.length > 0 && (
                <div style={{ marginBottom: '14px', background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', marginBottom: '6px' }}>
                    {t('blockListTitle')} ({blockedUsers.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {blockedUsers.map((uid) => (
                      <div key={uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', background: '#fff', padding: '4px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                        <span>{uid}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setBlockedUsers((prev) => prev.filter((id) => id !== uid));
                            showToast('✓ ブロックを解除しました');
                          }}
                          style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          解除
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                <button
                  onClick={() => setIsGuideModalOpen(true)}
                  style={{ padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'left' }}
                >
                  {t('guideTitle')}
                </button>
                <button
                  onClick={() => setIsEulaModalOpen(true)}
                  style={{ padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'left' }}
                >
                  {t('eulaTitle')}
                </button>
                <a
                  href="mailto:wap.support.official@gmail.com?subject=wap"
                  style={{
                    padding: '10px',
                    background: '#e0f2fe',
                    color: PIN_BLUE_COLOR,
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    textDecoration: 'none',
                    textAlign: 'center',
                    display: 'block'
                  }}
                >
                  {t('supportContactBtn')}
                </a>
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={() => setIsDeleteAccountConfirmStage(true)}
                  style={{ padding: '10px', background: '#fef2f2', color: '#ef4444', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: isDeletingAccount ? 'not-allowed' : 'pointer', textAlign: 'center' }}
                >
                  {isDeletingAccount ? '削除中...' : t('deleteAccountBtn')}
                </button>
              </div>

              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  showToast('✓ 設定を閉じました');
                }}
                style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' }}
              >
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {isEulaModalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 7000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold' }}>{t('eulaTitle')}</h3>
                <button type="button" onClick={() => setIsEulaModalOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>
              <div style={{ fontSize: '12px', color: '#475569', lineHeight: '1.6', whiteSpace: 'pre-line', marginBottom: '16px' }}>
                {t('eulaFullText')}
              </div>
              <button onClick={() => setIsEulaModalOpen(false)} style={{ width: '100%', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {isGuideModalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 7000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y', whiteSpace: 'pre-line', fontSize: '13px', lineHeight: '1.6' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}>
                <button type="button" onClick={() => setIsGuideModalOpen(false)} style={bigCloseBtnStyle}>✕</button>
              </div>
              {t('guideFullText')}
              <button onClick={() => setIsGuideModalOpen(false)} style={{ width: '100%', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', marginTop: '16px' }}>
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {fullscreenMediaInfo && (() => {
          const curItem = fullscreenMediaInfo.items[fullscreenMediaInfo.index] || fullscreenMediaInfo.items[0];
          const totalItems = fullscreenMediaInfo.items.length;
          const clampFsPan = (z: number, raw: { x: number; y: number }) => {
            const safeZ = Math.max(1, Math.min(4.5, z));
            const maxX = Math.max(0, ((safeZ - 1) * 320) / 2);
            const maxY = Math.max(0, ((safeZ - 1) * 480) / 2);
            return {
              z: safeZ,
              x: Math.max(-maxX, Math.min(maxX, raw.x)),
              y: Math.max(-maxY, Math.min(maxY, raw.y)),
            };
          };
          return (
            <div
              onWheel={(e) => {
                const delta = e.deltaY < 0 ? 0.35 : -0.35;
                const next = clampFsPan(fullscreenZoom + delta, fullscreenPan);
                setFullscreenZoom(next.z);
                setFullscreenPan({ x: next.x, y: next.y });
              }}
              onTouchStart={(e) => {
                if (e.touches.length === 2) {
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  fullscreenPinchDistRef.current = Math.sqrt(dx * dx + dy * dy);
                  fullscreenPinchScaleRef.current = fullscreenZoom;
                  fullscreenSwipeStartXRef.current = null;
                } else if (e.touches.length === 1) {
                  if (fullscreenZoom > 1) {
                    fullscreenDraggingRef.current = true;
                    fullscreenDragStartRef.current = {
                      x: e.touches[0].clientX - fullscreenPan.x,
                      y: e.touches[0].clientY - fullscreenPan.y,
                    };
                  } else {
                    fullscreenSwipeStartXRef.current = e.touches[0].clientX;
                  }
                }
              }}
              onTouchMove={(e) => {
                if (e.touches.length === 2 && fullscreenPinchDistRef.current !== null) {
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  const dist = Math.sqrt(dx * dx + dy * dy);
                  const next = clampFsPan(
                    fullscreenPinchScaleRef.current * (dist / fullscreenPinchDistRef.current),
                    fullscreenPan
                  );
                  setFullscreenZoom(next.z);
                  setFullscreenPan({ x: next.x, y: next.y });
                } else if (fullscreenDraggingRef.current && e.touches.length === 1 && fullscreenZoom > 1) {
                  const next = clampFsPan(fullscreenZoom, {
                    x: e.touches[0].clientX - fullscreenDragStartRef.current.x,
                    y: e.touches[0].clientY - fullscreenDragStartRef.current.y,
                  });
                  setFullscreenZoom(next.z);
                  setFullscreenPan({ x: next.x, y: next.y });
                }
              }}
              onTouchEnd={(e) => {
                fullscreenPinchDistRef.current = null;
                fullscreenDraggingRef.current = false;
                if (fullscreenZoom > 1 || fullscreenSwipeStartXRef.current === null || totalItems <= 1) {
                  fullscreenSwipeStartXRef.current = null;
                  return;
                }
                const endX = e.changedTouches[0]?.clientX ?? fullscreenSwipeStartXRef.current;
                const deltaX = endX - fullscreenSwipeStartXRef.current;
                fullscreenSwipeStartXRef.current = null;
                if (deltaX > 45) {
                  setFullscreenZoom(1);
                  setFullscreenPan({ x: 0, y: 0 });
                  setFullscreenMediaInfo((prev) =>
                    prev
                      ? { ...prev, index: (prev.index - 1 + totalItems) % totalItems }
                      : null
                  );
                } else if (deltaX < -45) {
                  setFullscreenZoom(1);
                  setFullscreenPan({ x: 0, y: 0 });
                  setFullscreenMediaInfo((prev) =>
                    prev ? { ...prev, index: (prev.index + 1) % totalItems } : null
                  );
                }
              }}
              style={{
                position: 'fixed',
                inset: 0,
                background: '#000000',
                zIndex: 100020,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                overflow: 'hidden',
                touchAction: 'none',
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(env(safe-area-inset-top, 0px) + 14px)',
                  left: '16px',
                  right: '16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  zIndex: 10,
                }}
              >
                <span style={{ color: '#ffffff', fontSize: '12px', fontWeight: 'bold', background: 'rgba(15,23,42,0.75)', padding: '6px 12px', borderRadius: '16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {fullscreenMediaInfo.title} {totalItems > 1 ? `(${fullscreenMediaInfo.index + 1}/${totalItems})` : ''}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const next = clampFsPan(fullscreenZoom + 0.5, fullscreenPan);
                      setFullscreenZoom(next.z);
                      setFullscreenPan({ x: next.x, y: next.y });
                    }}
                    style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: '1px solid rgba(255,255,255,0.35)', borderRadius: '16px', padding: '7px 11px', fontSize: '13px', fontWeight: '900', cursor: 'pointer' }}
                  >
                    ＋
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = clampFsPan(fullscreenZoom - 0.5, fullscreenPan);
                      setFullscreenZoom(next.z);
                      setFullscreenPan({ x: next.x, y: next.y });
                    }}
                    style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: '1px solid rgba(255,255,255,0.35)', borderRadius: '16px', padding: '7px 11px', fontSize: '13px', fontWeight: '900', cursor: 'pointer' }}
                  >
                    －
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFullscreenZoom(1);
                      setFullscreenPan({ x: 0, y: 0 });
                      setFullscreenMediaInfo(null);
                    }}
                    style={{
                      background: 'rgba(255,255,255,0.25)',
                      color: '#ffffff',
                      border: '1.5px solid rgba(255,255,255,0.45)',
                      borderRadius: '22px',
                      padding: '8px 16px',
                      fontSize: '14px',
                      fontWeight: '900',
                      cursor: 'pointer',
                    }}
                  >
                    ✕ {t('close')}
                  </button>
                </div>
              </div>

              {curItem.fileType === 'video' ? (
                <video
                  src={curItem.fileUrl}
                  poster={resolveMediaSrc(curItem.thumbUrl, '', fullscreenMediaInfo.title, true)}
                  controls
                  autoPlay
                  loop
                  playsInline
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    transform: `translate(${fullscreenPan.x}px, ${fullscreenPan.y}px) scale(${fullscreenZoom})`,
                    transition: fullscreenDraggingRef.current ? 'none' : 'transform 0.15s ease-out',
                  }}
                />
              ) : (
                <img
                  src={resolveMediaSrc(curItem.fileUrl, curItem.thumbUrl, fullscreenMediaInfo.title, false)}
                  alt={fullscreenMediaInfo.title}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(fullscreenMediaInfo.title, false);
                  }}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    transform: `translate(${fullscreenPan.x}px, ${fullscreenPan.y}px) scale(${fullscreenZoom})`,
                    transition: fullscreenDraggingRef.current ? 'none' : 'transform 0.15s ease-out',
                  }}
                />
              )}
            </div>
          );
        })()}

        {selectedSpot && (() => {
          const detailMediaItems = getSpotMediaItems(selectedSpot);
          const safeIdx = activeMediaIndex % detailMediaItems.length;
          const currentMedia = detailMediaItems[safeIdx] || detailMediaItems[0];
          const spotAvSrc = getSpotAvatarSrc(selectedSpot);
          const captionSourceText =
            (currentMedia?.description || selectedSpot.description || selectedSpot.title || '').trim();
          const displayedCaptionText =
            translatedDescriptions[selectedSpot.id] || captionSourceText;
          const formattedAddress = formatSpotAddressDisplay(selectedSpot, userLangCode);
          const accuracyText = getLocationAccuracyLabel({
            isExifLocation: currentMedia?.isExifLocation ?? selectedSpot.isExifLocation,
          });

          return (
            <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 2000, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box', paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
              <div style={{ height: '52px', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', zIndex: 10, boxSizing: 'border-box', gap: '6px', flexShrink: 0 }}>
                <button onClick={() => setSelectedSpot(null)} style={{ background: '#f1f5f9', border: 'none', borderRadius: '10px', padding: '7px 12px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}>
                  ← {t('back')}
                </button>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {isMyOwnedSpot(selectedSpot) ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStartEditMySpot(selectedSpot)}
                        style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', padding: '5px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        ✏️ 編集
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteMySpot(selectedSpot.id)}
                        style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '5px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        🗑️ 削除
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => openReportModalForSpot(selectedSpot)}
                        style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fee2e2', borderRadius: '8px', padding: '5px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        {t('reportSpot')}
                      </button>
                      {selectedSpot.userId !== 'user-official' && (
                        <button
                          onClick={() => startTwoStageBlockUser(selectedSpot.userId, selectedSpot.userName)}
                          style={{ background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '5px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          {t('blockUser')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="scrollable-content" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 16px 16px 16px', maxWidth: '640px', margin: '0 auto', width: '100%', boxSizing: 'border-box', touchAction: 'pan-y' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: '#f8fafc',
                    padding: '8px 12px',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    marginBottom: '8px',
                  }}
                >
                  <div
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '50%',
                      background: spotAvSrc ? `url(${spotAvSrc}) center/cover` : PIN_BLUE_COLOR,
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 'bold',
                      fontSize: '13px',
                      flexShrink: 0,
                      overflow: 'hidden',
                    }}
                  >
                    {!spotAvSrc && (selectedSpot.userName || 'T').charAt(0)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '12px', fontWeight: '900', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {getSpotAuthorHandleLabel(selectedSpot)}
                    </div>
                    <div style={{ fontSize: '10px', fontWeight: 'bold', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {getSpotAuthorBadgeLabel(selectedSpot)}
                    </div>
                  </div>
                </div>

                <div
                  onTouchStart={(e) => {
                    if (e.touches.length === 1) {
                      detailSwipeStartXRef.current = e.touches[0].clientX;
                    }
                  }}
                  onTouchEnd={(e) => {
                    if (detailSwipeStartXRef.current === null || detailMediaItems.length <= 1) return;
                    const endX = e.changedTouches[0]?.clientX ?? detailSwipeStartXRef.current;
                    const deltaX = endX - detailSwipeStartXRef.current;
                    detailSwipeStartXRef.current = null;
                    if (deltaX < -40) {
                      setActiveMediaIndex((prev) => (prev + 1) % detailMediaItems.length);
                    } else if (deltaX > 40) {
                      setActiveMediaIndex((prev) => (prev - 1 + detailMediaItems.length) % detailMediaItems.length);
                    }
                  }}
                  style={{ width: '100%', height: '360px', minHeight: '320px', background: '#0f172a', borderRadius: '18px', overflow: 'hidden', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}
                >
                  {(() => {
                    const labelSeed = selectedSpot.title || formattedAddress || 'WAP';
                    const safePoster = resolveMediaSrc(currentMedia.thumbUrl, selectedSpot.thumbUrl, labelSeed, currentMedia.fileType === 'video');
                    return currentMedia.fileType === 'video' ? (
                      <video
                        src={currentMedia.fileUrl}
                        poster={safePoster}
                        controls
                        autoPlay
                        loop
                        muted={false}
                        playsInline
                        preload="auto"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <img
                        src={resolveMediaSrc(currentMedia.fileUrl, selectedSpot.fileUrl, labelSeed, false)}
                        alt={selectedSpot.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(labelSeed, false);
                        }}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    );
                  })()}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openFullscreenMedia(detailMediaItems, safeIdx, selectedSpot.title);
                    }}
                    style={{
                      position: 'absolute',
                      top: '10px',
                      right: '10px',
                      zIndex: 15,
                      background: 'rgba(15,23,42,0.78)',
                      color: '#ffffff',
                      border: '1px solid rgba(255,255,255,0.32)',
                      borderRadius: '14px',
                      padding: '6px 11px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                    }}
                  >
                    ⛶
                  </button>

                  {detailMediaItems.length > 1 && (
                    <div style={{ position: 'absolute', bottom: '10px', background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold' }}>
                      📷 {safeIdx + 1} / {detailMediaItems.length}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', background: '#f8fafc', padding: '8px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '10px', fontSize: '12px' }}>
                  <span style={{ fontWeight: 'bold', color: '#0f172a' }}>
                    📍 住所: {formattedAddress} ・ {getSpotPhotoDateKey(selectedSpot)}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        background: (currentMedia?.isExifLocation ?? selectedSpot.isExifLocation) ? '#dcfce7' : '#fef3c7',
                        color: (currentMedia?.isExifLocation ?? selectedSpot.isExifLocation) ? '#15803d' : '#92400e',
                        padding: '3px 9px',
                        borderRadius: '10px',
                        fontWeight: '900',
                        fontSize: '10.5px',
                      }}
                    >
                      🧭 {accuracyText}
                    </span>
                    {getSpotDistanceBadgeText(selectedSpot) && (
                      <span style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, padding: '3px 9px', borderRadius: '10px', fontWeight: '900', fontSize: '11px' }}>
                        📏 {getSpotDistanceBadgeText(selectedSpot)}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', boxSizing: 'border-box' }}>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${selectedSpot.lat},${selectedSpot.lon}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      flex: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '11px',
                      background: '#10b981',
                      color: '#fff',
                      borderRadius: '12px',
                      fontWeight: 'bold',
                      fontSize: '13px',
                      textDecoration: 'none',
                      boxSizing: 'border-box'
                    }}
                  >
                    <span>{t('openGoogleMaps')}</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => handleToggleLike(selectedSpot.id)}
                    style={{
                      flex: 1,
                      padding: '11px',
                      background: likedSpotIds.includes(selectedSpot.id) ? '#f43f5e' : '#f1f5f9',
                      color: likedSpotIds.includes(selectedSpot.id) ? '#fff' : '#0f172a',
                      border: 'none',
                      borderRadius: '12px',
                      fontWeight: 'bold',
                      fontSize: '13px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      boxSizing: 'border-box'
                    }}
                  >
                    <span style={{ color: likedSpotIds.includes(selectedSpot.id) ? '#ffffff' : '#f43f5e' }}>❤️</span>
                    <span>{selectedSpot.savedCount}</span>
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', flex: 1 }}>
                    {currentMedia?.title || selectedSpot.title}
                  </h2>
                  <button
                    type="button"
                    disabled={Boolean(translatingSpotIds[selectedSpot.id])}
                    onClick={() => handleTranslateDescription(selectedSpot.id, captionSourceText)}
                    style={{ background: translatedDescriptions[selectedSpot.id] ? PIN_BLUE_COLOR : '#e0f2fe', color: translatedDescriptions[selectedSpot.id] ? '#ffffff' : PIN_BLUE_COLOR, border: 'none', borderRadius: '16px', padding: '6px 14px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                  >
                    {translatingSpotIds[selectedSpot.id] ? '翻訳中...' : t('translate')}
                  </button>
                </div>

                <p style={{ fontSize: '13px', color: '#334155', lineHeight: '1.6', whiteSpace: 'pre-wrap', marginBottom: '10px' }}>
                  {displayedCaptionText}
                </p>

                {inferSpotSeasonalTags(selectedSpot).length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                    {inferSpotSeasonalTags(selectedSpot).map((st) => (
                      <span key={st} style={{ fontSize: '11px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', padding: '4px 10px', borderRadius: '14px', fontWeight: 'bold' }}>
                        🌿 {st}
                      </span>
                    ))}
                  </div>
                )}

                {(selectedSpot.hasParking || selectedSpot.isPetFriendly) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
                    {selectedSpot.isPetFriendly && (
                      <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                        🐕 {t('petOk')}
                      </div>
                    )}
                    {selectedSpot.hasParking && (
                      <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                        🅿️ {t('parkingOk')}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
                  {(() => {
                    const visibleDetailComments = (selectedSpot.comments || []).filter((c) => isCommentVisibleForUser(c));
                    return (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                          <h3 style={{ fontSize: '14px', fontWeight: 'bold', margin: 0 }}>
                            💬 コメント ({visibleDetailComments.length})
                          </h3>
                          {replyTargetUser && (
                            <span onClick={() => setReplyTargetUser(null)} style={{ color: '#ef4444', fontSize: '11px', cursor: 'pointer' }}>@{replyTargetUser} ✕</span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {visibleDetailComments.map((c) => {
                            const isMyComment = (c.userId && myOwnerIds.has(c.userId)) || c.userName === userName || c.userName === nickname;
                            const cNick = getCommentDisplayName(c, selectedSpot);
                            const isAuthor = isAuthorOfSpot(c, selectedSpot);
                            const cAvSrc = getCommentAvatarSrc(c);
                            return (
                              <div
                                key={c.id}
                                style={{ background: replyTargetUser === cNick ? '#e0f2fe' : '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', gap: '10px', alignItems: 'flex-start' }}
                              >
                                <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: cAvSrc ? `url(${cAvSrc}) center/cover` : PIN_BLUE_COLOR, color: '#fff', fontSize: '12px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                                  {!cAvSrc && cNick.charAt(0)}
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  {isAuthor && (
                                    <div style={{ fontSize: '10px', fontWeight: '900', color: PIN_BLUE_COLOR, marginBottom: '1px' }}>
                                      ✓ 投稿者
                                    </div>
                                  )}
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                                    <span
                                      onClick={() => setReplyTargetUser(cNick)}
                                      style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, cursor: 'pointer' }}
                                    >
                                      {cNick}
                                    </span>
                                    {!isMyComment && (
                                      <div style={{ display: 'flex', gap: '4px' }}>
                                        <button
                                          type="button"
                                          onClick={() => openReportModalForComment(selectedSpot.id, c)}
                                          style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                        >
                                          🚨
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => startTwoStageBlockUser(c.userId || c.userName, cNick)}
                                          style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                        >
                                          🚫
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <div
                                    onClick={() => setReplyTargetUser(cNick)}
                                    style={{ fontSize: '12px', color: '#334155', cursor: 'pointer' }}
                                  >
                                    {c.text}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', background: '#ffffff', padding: '8px 16px', flexShrink: 0, boxShadow: '0 -4px 16px rgba(0,0,0,0.06)' }}>
                <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder={replyTargetUser ? `@${replyTargetUser}` : t('commentPlaceholder')}
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    style={{ flex: 1, padding: '10px 14px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '15px', touchAction: 'manipulation', outline: 'none' }}
                  />
                  <button
                    onClick={() => handleAddComment(selectedSpot.id)}
                    style={{ padding: '10px 16px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '20px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', flexShrink: 0 }}
                  >
                    {t('commentSend')}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {pendingUploads.length > 0 && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 4000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '18px', paddingBottom: '24px', borderRadius: '20px', maxWidth: '460px', width: '100%', maxHeight: '90dvh', overflowY: 'auto', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold' }}>
                  {pendingUploads[currentUploadIndex].fileType === 'video' ? '🎬 動画スポット投稿' : '📷 写真スポット投稿'} ({currentUploadIndex + 1}/{pendingUploads.length})
                </h3>
                <button type="button" onClick={() => setPendingUploads([])} style={bigCloseBtnStyle}>✕</button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px', touchAction: 'manipulation' }}>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <label
                    style={{ flex: 1, padding: '8px 10px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', touchAction: 'manipulation' }}
                  >
                    📷＋ 写真を追加
                    <input type="file" accept="image/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />
                  </label>
                  <label
                    style={{ flex: 1, padding: '8px 10px', background: '#f8fafc', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', touchAction: 'manipulation' }}
                  >
                    🎬＋ 動画を追加
                    <input type="file" accept="video/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />
                  </label>
                </div>

                {pendingUploads.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSeparateCaptionsMode(prev => !prev)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      background: separateCaptionsMode ? PIN_BLUE_COLOR : '#f8fafc',
                      color: separateCaptionsMode ? '#ffffff' : '#0f172a',
                      border: `1.5px solid ${separateCaptionsMode ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                      borderRadius: '10px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      touchAction: 'manipulation'
                    }}
                  >
                    {separateCaptionsMode ? '✓ 各メディアごとに個別キャプション入力中' : '📝 メディアごとに別々のキャプションを書く'}
                  </button>
                )}
              </div>

              <div
                ref={previewBoxRef}
                onMouseDown={(e) => {
                  isDraggingRef.current = true;
                  dragStartRef.current = { x: e.clientX - previewOffset.x, y: e.clientY - previewOffset.y };
                }}
                onMouseMove={(e) => {
                  if (!isDraggingRef.current) return;
                  applySafePreviewMove(previewScale, {
                    x: e.clientX - dragStartRef.current.x,
                    y: e.clientY - dragStartRef.current.y,
                  });
                }}
                onMouseUp={() => {
                  isDraggingRef.current = false;
                  applySafePreviewMove(previewScale, previewOffset);
                }}
                onMouseLeave={() => {
                  if (isDraggingRef.current) {
                    isDraggingRef.current = false;
                    applySafePreviewMove(previewScale, previewOffset);
                  }
                }}
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    isDraggingRef.current = true;
                    dragStartRef.current = { x: e.touches[0].clientX - previewOffset.x, y: e.touches[0].clientY - previewOffset.y };
                    initialPinchDistRef.current = null;
                  } else if (e.touches.length === 2) {
                    isDraggingRef.current = false;
                    const dx = e.touches[0].clientX - e.touches[1].clientX;
                    const dy = e.touches[0].clientY - e.touches[1].clientY;
                    initialPinchDistRef.current = Math.sqrt(dx * dx + dy * dy);
                    initialScaleRef.current = previewScale;
                  }
                }}
                onTouchMove={(e) => {
                  if (e.touches.length === 2 && initialPinchDistRef.current !== null) {
                    const dx = e.touches[0].clientX - e.touches[1].clientX;
                    const dy = e.touches[0].clientY - e.touches[1].clientY;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    const nextScale = initialScaleRef.current * (dist / initialPinchDistRef.current);
                    applySafePreviewMove(nextScale, previewOffset);
                  } else if (isDraggingRef.current && e.touches.length === 1) {
                    applySafePreviewMove(previewScale, {
                      x: e.touches[0].clientX - dragStartRef.current.x,
                      y: e.touches[0].clientY - dragStartRef.current.y,
                    });
                  }
                }}
                onTouchEnd={() => {
                  isDraggingRef.current = false;
                  initialPinchDistRef.current = null;
                  applySafePreviewMove(previewScale, previewOffset);
                }}
                style={{ width: '100%', height: '250px', borderRadius: '14px', overflow: 'hidden', background: '#0f172a', border: '1px solid #cbd5e1', marginBottom: '8px', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none' }}
              >
                {pendingUploads[currentUploadIndex].fileType === 'image' ? (
                  <img
                    src={pendingUploads[currentUploadIndex].fileUrl}
                    alt="preview"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                      transformOrigin: 'center center',
                      transition: isDraggingRef.current ? 'none' : 'transform 0.15s ease-out'
                    }}
                  />
                ) : (
                  <video
                    src={pendingUploads[currentUploadIndex].fileUrl}
                    poster={pendingUploads[currentUploadIndex].thumbUrl}
                    controls={false}
                    autoPlay
                    loop
                    muted
                    playsInline
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                      transformOrigin: 'center center',
                      transition: isDraggingRef.current ? 'none' : 'transform 0.15s ease-out'
                    }}
                  />
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '12px', background: '#f8fafc', padding: '6px 10px', borderRadius: '8px', border: '1px solid #e2e8f0', touchAction: 'manipulation' }}>
                <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>
                  📸 {pendingUploads[currentUploadIndex].dateTime || formatZeroPaddedDate(nowDateObj)}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={() => applySafePreviewMove(previewScale + 0.35, previewOffset)}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0 8px', height: '28px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    ＋
                  </button>
                  <button
                    type="button"
                    onClick={() => applySafePreviewMove(previewScale - 0.35, previewOffset)}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0 8px', height: '28px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    －
                  </button>
                  <button
                    type="button"
                    onClick={resetPreviewToSafeCenter}
                    style={{ background: '#e2e8f0', border: 'none', borderRadius: '6px', padding: '0 8px', height: '28px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
                  >
                    リセット
                  </button>
                </div>
              </div>

              {(currentUploadIndex === 0 || separateCaptionsMode) && (
                <>
                  {currentUploadIndex === 0 && (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px', touchAction: 'manipulation' }}>
                        {ALL_MODES.map(({ cat, emoji, labelKey }) => {
                          const isSelected = postCategory === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setPostCategory(cat)}
                              style={{
                                height: '42px',
                                padding: '0 6px',
                                borderRadius: '10px',
                                border: `2px solid ${isSelected ? themeAccent : '#e2e8f0'}`,
                                background: isSelected ? '#f0f9ff' : '#ffffff',
                                color: isSelected ? themeAccent : '#64748b',
                                fontWeight: 'bold',
                                fontSize: '11px',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '4px',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                touchAction: 'manipulation'
                              }}
                            >
                              <span>{emoji}</span>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(labelKey)}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '12px', touchAction: 'manipulation' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '11px', fontWeight: '900', color: '#0f172a' }}>
                            🌿 {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPostShowAllSeasons((prev) => !prev)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '8px',
                              border: `1px solid ${postShowAllSeasons ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                              background: postShowAllSeasons ? '#e0f2fe' : '#ffffff',
                              color: postShowAllSeasons ? PIN_BLUE_COLOR : '#475569',
                              fontSize: '10px',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              touchAction: 'manipulation',
                            }}
                          >
                            {postShowAllSeasons ? '季節別に戻す ✓' : '全季節を表示 🔄'}
                          </button>
                        </div>

                        {!postShowAllSeasons && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', marginBottom: '8px' }}>
                            {ALL_SEASON_KEYS.map((sKey) => {
                              const active = postSeasonKey === sKey;
                              return (
                                <button
                                  key={sKey}
                                  type="button"
                                  onClick={() => setPostSeasonKey(sKey)}
                                  style={{
                                    padding: '5px 2px',
                                    borderRadius: '8px',
                                    border: `1px solid ${active ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                                    background: active ? PIN_BLUE_COLOR : '#ffffff',
                                    color: active ? '#ffffff' : '#0f172a',
                                    fontSize: '10px',
                                    fontWeight: 'bold',
                                    cursor: 'pointer',
                                    touchAction: 'manipulation',
                                  }}
                                >
                                  {SEASON_META[sKey].emoji} {SEASON_META[sKey].label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {availablePostSeasonTags.map((tagItem) => {
                            const selected = selectedPostSeasonalTags.includes(tagItem.label);
                            return (
                              <button
                                key={`${tagItem.season}-${tagItem.id}`}
                                type="button"
                                onClick={() => togglePostSeasonalTag(tagItem.label)}
                                style={{
                                  padding: '5px 10px',
                                  borderRadius: '16px',
                                  border: `1.5px solid ${selected ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                                  background: selected ? PIN_BLUE_COLOR : '#ffffff',
                                  color: selected ? '#ffffff' : '#0f172a',
                                  fontSize: '11px',
                                  fontWeight: 'bold',
                                  cursor: 'pointer',
                                  touchAction: 'manipulation',
                                }}
                              >
                                {tagItem.emoji} {tagItem.label} {selected ? '✓' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px', touchAction: 'manipulation' }}>
                        {(['world', 'friends', 'my'] as const).map((scope) => {
                          const isSelected = selectedScopes.includes(scope);
                          return (
                            <div
                              key={scope}
                              onClick={() => toggleScopeSelection(scope)}
                              style={{
                                padding: '10px 12px',
                                borderRadius: '10px',
                                border: `2px solid ${isSelected ? themeAccent : '#e2e8f0'}`,
                                background: isSelected ? '#f0f9ff' : '#ffffff',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: 'bold',
                                color: isSelected ? themeAccent : '#0f172a',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                touchAction: 'manipulation'
                              }}
                            >
                              <span>{scope === 'world' ? t('scopeWorld') : scope === 'friends' ? t('scopeFriends') : t('scopeMy')}</span>
                              <span>{isSelected ? '☑️' : '☐'}</span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}

                  <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', touchAction: 'manipulation' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 'bold', color: '#0f172a', cursor: 'pointer', touchAction: 'manipulation' }}>
                        <input
                          type="checkbox"
                          checked={pendingUploads[currentUploadIndex].isPetFriendly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, isPetFriendly: checked } : item));
                          }}
                        />
                        <span>🐕 {t('petOk')}</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 'bold', color: '#0f172a', cursor: 'pointer', touchAction: 'manipulation' }}>
                        <input
                          type="checkbox"
                          checked={pendingUploads[currentUploadIndex].hasParking}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, hasParking: checked } : item));
                          }}
                        />
                        <span>🅿️ {t('parkingOk')}</span>
                      </label>
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="タイトル（任意・書くと「いいね」がつきやすくなります）"
                    value={pendingUploads[currentUploadIndex].title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, title: val } : item));
                    }}
                    style={{ width: '100%', padding: '8px 10px', marginTop: '3px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />

                  <textarea
                    rows={2}
                    placeholder="キャプション・メモ（任意・書くと「いいね」がつきやすくなります）"
                    value={pendingUploads[currentUploadIndex].description}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, description: val } : item));
                    }}
                    style={{ width: '100%', padding: '8px 10px', marginTop: '3px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />
                </>
              )}

              {currentUploadIndex === 0 && (
                <div style={{ background: '#f0fdf4', padding: '10px', borderRadius: '10px', border: '1px solid #bbf7d0', marginBottom: '12px', position: 'relative', boxSizing: 'border-box' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: '900', color: '#15803d' }}>
                      📍 場所・住所の設定
                    </span>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: '900',
                        padding: '2px 8px',
                        borderRadius: '10px',
                        background: isCurrentLocationExif ? '#dcfce7' : '#fef3c7',
                        color: isCurrentLocationExif ? '#15803d' : '#92400e',
                      }}
                    >
                      {isCurrentLocationExif ? '🧭 正確な位置情報' : '🧭 おおよその位置情報'}
                    </span>
                  </div>

                  <input
                    type="text"
                    placeholder="住所・駅名・スポット名で検索（例: 京都駅、渋谷）"
                    value={addressSearchQuery}
                    onChange={(e) => {
                      setAddressSearchQuery(e.target.value);
                      setIsCurrentLocationExif(false);
                    }}
                    style={{ width: '100%', padding: '7px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />

                  {addressSuggestions.length > 0 && (
                    <div style={{ background: '#ffffff', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.15)', overflow: 'hidden', marginBottom: '6px', border: '1px solid #cbd5e1', zIndex: 700 }}>
                      {addressSuggestions.map((item) => (
                        <div
                          key={item.place_id}
                          onClick={() => handleSelectAddressSuggestion(item)}
                          style={{ padding: '8px 10px', fontSize: '11px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', touchAction: 'manipulation' }}
                        >
                          <span>📍</span>
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.display_name}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="number"
                      step="any"
                      placeholder="緯度 (lat)"
                      value={manualLat}
                      onChange={(e) => {
                        setManualLat(e.target.value);
                        setIsCurrentLocationExif(false);
                      }}
                      style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }}
                    />
                    <input
                      type="number"
                      step="any"
                      placeholder="経度 (lon)"
                      value={manualLon}
                      onChange={(e) => {
                        setManualLon(e.target.value);
                        setIsCurrentLocationExif(false);
                      }}
                      style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', touchAction: 'manipulation', paddingBottom: '6px' }}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setPendingUploads([])}
                  style={{ flex: 1, padding: '12px', background: '#f1f5f9', border: 'none', borderRadius: '12px', color: '#0f172a', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  {t('close')}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmPost}
                  style={{ flex: 2, padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: isSubmitting ? 'not-allowed' : 'pointer', touchAction: 'manipulation' }}
                >
                  {isSubmitting
                    ? '投稿中...'
                    : currentUploadIndex + 1 < pendingUploads.length
                    ? `${t('next')} ➡️`
                    : '投稿する 🚀'}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </>
  );
}
