'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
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

const FORMAL_WAP_FONT_FAMILY = 'Georgia, "Times New Roman", "Yu Mincho", "Hiragino Mincho ProN", serif';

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

export const IOS_INFO_PLIST_DESCRIPTIONS = {
  NSLocationWhenInUseUsageDescription:
    '周辺の旅のスポットを検索・表示し、現在地を中心にマップを表示するために位置情報を利用します',
  NSCameraUsageDescription:
    '旅の写真・動画の撮影やQRコードのスキャンによるフレンド追加のためにカメラを利用します',
  NSPhotoLibraryUsageDescription:
    '旅のスポット投稿やプロフィール設定、QRコード画像読み取りのために写真・動画ライブラリを利用します',
} as const;

export const REPORT_REASONS = [
  { id: 'spam_scam', label: 'スパム・詐欺・外部誘導' },
  { id: 'harassment', label: '暴言・誹謗中傷・嫌がらせ' },
  { id: 'sexual_inappropriate', label: '性的・露骨・不適切な表現' },
  { id: 'illegal_danger', label: '違法行為・危険・自傷・暴力' },
  { id: 'privacy_copyright', label: '個人情報・著作権・権利侵害' },
  { id: 'other', label: 'その他の規約違反' },
] as const;

export type ReportReasonId = (typeof REPORT_REASONS)[number]['id'];

export const BLOCK_REASONS = [
  { id: 'spam', label: 'スパム・宣伝・外部誘導が多い' },
  { id: 'harassment', label: '不快なコメント・嫌がらせ・暴言' },
  { id: 'inappropriate_content', label: '不適切な写真・動画・投稿内容' },
  { id: 'other', label: 'その他（関わりたくない）' },
] as const;

export type BlockReasonId = (typeof BLOCK_REASONS)[number]['id'];

export type NotificationKind = 'like' | 'comment' | 'friend_request' | 'mention' | 'action';

export interface AppNotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  actorName: string;
  targetSpotId?: string;
  createdAt: string;
  read: boolean;
}

function formatZeroPaddedDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

function normalizeDateKey(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();

  const exifColonMatch = trimmed.match(/^(\d{4}):(\d{1,2}):(\d{1,2})/);
  if (exifColonMatch) {
    const y = Number(exifColonMatch[1]);
    const m = String(Number(exifColonMatch[2])).padStart(2, '0');
    const d = String(Number(exifColonMatch[3])).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }

  const slashOrDashMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (slashOrDashMatch) {
    const y = Number(slashOrDashMatch[1]);
    const m = String(Number(slashOrDashMatch[2])).padStart(2, '0');
    const d = String(Number(slashOrDashMatch[3])).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }

  const jpMatch = trimmed.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (jpMatch) {
    const y = Number(jpMatch[1]);
    const m = String(Number(jpMatch[2])).padStart(2, '0');
    const d = String(Number(jpMatch[3])).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }

  const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (usMatch) {
    const m = String(Number(usMatch[1])).padStart(2, '0');
    const d = String(Number(usMatch[2])).padStart(2, '0');
    const y = Number(usMatch[3]);
    return `${y}/${m}/${d}`;
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return formatZeroPaddedDate(parsed);
  }

  return trimmed;
}

function getSpotPhotoDateKey(spot: Spot): string {
  const mediaDates = (spot.mediaList || [])
    .map((m) => normalizeDateKey(m.createdAt))
    .filter(Boolean);
  if (mediaDates.length > 0) {
    return mediaDates[0];
  }
  return normalizeDateKey(spot.createdAt) || formatZeroPaddedDate(new Date());
}

function extractMonthFromDateString(raw: any): number | null {
  if (!raw) return null;
  const str = String(raw).trim();
  const exifColonMatch = str.match(/^(\d{4}):(\d{1,2}):(\d{1,2})/);
  if (exifColonMatch) {
    const m = Number(exifColonMatch[2]);
    if (m >= 1 && m <= 12) return m;
  }
  const norm = normalizeDateKey(str);
  const parts = norm.split('/');
  if (parts.length >= 2) {
    const m = Number(parts[1]);
    if (m >= 1 && m <= 12) return m;
  }
  return null;
}

function encodeCompactTransferCode(obj: unknown): string {
  const jsonStr = JSON.stringify(obj);
  const utf8Bytes = new TextEncoder().encode(jsonStr);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i++) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  const base64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `WAP1-${base64}`;
}

function decodeCompactTransferCode(input: string): any {
  const cleaned = input.trim();
  if (cleaned.startsWith('WAP1-')) {
    let b64 = cleaned.slice(5).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) {
      b64 += '=';
    }
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jsonStr = new TextDecoder().decode(bytes);
    return JSON.parse(jsonStr);
  }
  return JSON.parse(cleaned);
}

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  if (![nLat1, nLon1, nLat2, nLon2].every((v) => Number.isFinite(v))) {
    return NaN;
  }
  if (
    Math.abs(nLat1) > 90 ||
    Math.abs(nLat2) > 90 ||
    Math.abs(nLon1) > 180 ||
    Math.abs(nLon2) > 180
  ) {
    return NaN;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371.0088;
  const dLat = toRad(nLat2 - nLat1);
  const dLon = toRad(nLon2 - nLon1);
  const rLat1 = toRad(nLat1);
  const rLat2 = toRad(nLat2);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const a = sinDLat * sinDLat + Math.cos(rLat1) * Math.cos(rLat2) * sinDLon * sinDLon;
  const clampedA = Math.max(0, Math.min(1, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return R * c;
}

function formatDistanceLabel(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 0.01) {
    return '10m未満';
  }
  if (km < 1) {
    return `${Math.round(km * 1000)}m`;
  }
  if (km < 10) {
    return `${(Math.round(km * 100) / 100).toFixed(2).replace(/\.?0+$/, '')}km`;
  }
  if (km < 100) {
    return `${(Math.round(km * 10) / 10).toFixed(1).replace(/\.0$/, '')}km`;
  }
  return `${Math.round(km).toLocaleString()}km`;
}

function isBlobUrl(url?: string): boolean {
  return Boolean(url && url.trim().startsWith('blob:'));
}

function isUsableImageUrl(url?: string): boolean {
  if (!url) return false;
  const u = url.trim();
  if (!u || isBlobUrl(u)) return false;
  return (
    u.startsWith('https://') ||
    u.startsWith('http://') ||
    u.startsWith('data:image/') ||
    u.startsWith('/')
  );
}

function isUsableVideoUrl(url?: string): boolean {
  if (!url) return false;
  const u = url.trim();
  if (!u) return false;
  return (
    u.startsWith('https://') ||
    u.startsWith('http://') ||
    u.startsWith('blob:') ||
    u.startsWith('data:video/')
  );
}

function compressImageToDataUrl(file: File, maxSide = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve) => {
    try {
      const tempUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxSide || h > maxSide) {
            if (w >= h) {
              h = Math.round((h * maxSide) / w);
              w = maxSide;
            } else {
              w = Math.round((w * maxSide) / h);
              h = maxSide;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            URL.revokeObjectURL(tempUrl);
            resolve(dataUrl);
            return;
          }
        } catch {}
        URL.revokeObjectURL(tempUrl);
        resolve('');
      };
      img.onerror = () => {
        URL.revokeObjectURL(tempUrl);
        resolve('');
      };
      img.src = tempUrl;
    } catch {
      resolve('');
    }
  });
}

function readFileAsPersistentDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          resolve('');
        }
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    } catch {
      resolve('');
    }
  });
}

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
    if (isUsableImageUrl(cand)) {
      return cand!.trim();
    }
  }
  for (const cand of candidates) {
    if (cand && cand.trim() !== '') {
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
  if (isUsableImageUrl(primary)) return primary!.trim();
  if (isUsableImageUrl(secondary)) return secondary!.trim();
  if (primary && primary.trim() !== '') return primary.trim();
  if (secondary && secondary.trim() !== '') return secondary.trim();
  return createCustomSpotPlaceholder(fallbackLabel, isVideo);
}

const MYMEMORY_LANG_MAP: Record<string, string> = {
  ja: 'ja-JP',
  en: 'en-US',
  ko: 'ko-KR',
  zh: 'zh-CN',
  zh_tw: 'zh-TW',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  pt: 'pt-PT',
  it: 'it-IT',
  ru: 'ru-RU',
  ar: 'ar-SA',
  hi: 'hi-IN',
  th: 'th-TH',
  vi: 'vi-VN',
  id: 'id-ID',
  ms: 'ms-MY',
  tl: 'fil-PH',
  tr: 'tr-TR',
  nl: 'nl-NL',
  pl: 'pl-PL',
  sv: 'sv-SE',
  uk: 'uk-UA',
};

function detectSourceLangForMyMemory(text: string, targetCode: string): string {
  if (/[\u3040-\u30ff]/.test(text)) return targetCode === 'ja-JP' ? 'en-US' : 'ja-JP';
  if (/[\uac00-\ud7af]/.test(text)) return targetCode === 'ko-KR' ? 'en-US' : 'ko-KR';
  if (/[\u0600-\u06ff]/.test(text)) return targetCode === 'ar-SA' ? 'en-US' : 'ar-SA';
  if (/[\u0400-\u04ff]/.test(text)) return targetCode === 'ru-RU' ? 'en-US' : 'ru-RU';
  if (/[\u0e00-\u0e7f]/.test(text)) return targetCode === 'th-TH' ? 'en-US' : 'th-TH';
  if (/[\u0900-\u097f]/.test(text)) return targetCode === 'hi-IN' ? 'en-US' : 'hi-IN';
  if (/[\u4e00-\u9fff]/.test(text)) return targetCode === 'zh-CN' ? 'ja-JP' : 'zh-CN';
  return targetCode === 'en-US' ? 'ja-JP' : 'en-US';
}

function buildTranslatedSpotText(text: string, langCode: string): string {
  const stripped = (text || '')
    .replace(/^\[[^\]]+\]\s*\n?/, '')
    .replace(/^【[^】]+】\s*\n?/, '')
    .trim();
  if (!stripped) return '';

  const phrasePairs: Record<string, Record<string, string>> = {
    en: {
      'おすすめのスポットです': 'A recommended spot to visit',
      '旅の思い出': 'Travel memories',
      '絶景': 'scenic view',
      '温泉': 'hot spring',
      'カフェ': 'cafe',
      'グルメ': 'gourmet',
      '桜': 'cherry blossoms',
      '紅葉': 'autumn leaves',
      '夜景': 'night view',
      '星空': 'starry sky',
      '海': 'ocean',
      '山': 'mountain',
      '旅': 'travel',
      '東京': 'Tokyo',
      '京都': 'Kyoto',
      '大阪': 'Osaka',
      '渋谷': 'Shibuya',
      'スクランブル交差点': 'Scramble Crossing',
      '公式スポット': 'official spot',
    },
    ko: {
      'おすすめのスポットです': '추천하는 스팟입니다',
      '旅の思い出': '여행의 추억',
      '絶景': '절경',
      '温泉': '온천',
      'カフェ': '카페',
      'グルメ': '맛집',
      '桜': '벚꽃',
      '紅葉': '단풍',
      '夜景': '야경',
      '星空': '밤하늘 별빛',
      '海': '바다',
      '山': '산',
      '旅': '여행',
      '東京': '도쿄',
      '京都': '교토',
      '大阪': '오사카',
      '渋谷': '시부야',
      'スクランブル交差点': '스크램블 교차로',
      '公式スポット': '공식 스팟',
    },
    zh: {
      'おすすめのスポットです': '值得推荐的景点',
      '旅の思い出': '旅行回忆',
      '絶景': '绝景',
      '温泉': '温泉',
      'カフェ': '咖啡馆',
      'グルメ': '美食',
      '桜': '樱花',
      '紅葉': '红叶',
      '夜景': '夜景',
      '星空': '星空',
      '海': '大海',
      '山': '山脉',
      '旅': '旅行',
      '東京': '东京',
      '京都': '京都',
      '大阪': '大阪',
      '渋谷': '涩谷',
      'スクランブル交差点': '十字路口',
      '公式スポット': '官方景点',
    },
    zh_tw: {
      'おすすめのスポットです': '值得推薦的景點',
      '旅の思い出': '旅遊回憶',
      '絶景': '絕景',
      '温泉': '溫泉',
      'カフェ': '咖啡廳',
      'グルメ': '美食',
      '桜': '櫻花',
      '紅葉': '楓葉',
      '夜景': '夜景',
      '星空': '星空',
      '海': '大海',
      '山': '山脈',
      '旅': '旅遊',
      '東京': '東京',
      '京都': '京都',
      '大阪': '大阪',
      '渋谷': '澀谷',
      'スクランブル交差点': '十字路口',
      '公式景點': '官方景點',
    },
    ja: {
      'scenic view': '絶景',
      'hot spring': '温泉',
      'cafe': 'カフェ',
      'gourmet': 'グルメ',
      'cherry blossoms': '桜',
      'autumn leaves': '紅葉',
      'night view': '夜景',
      'starry sky': '星空',
      'ocean': '海',
      'mountain': '山',
      'travel': '旅',
      'Tokyo': '東京',
      'Kyoto': '京都',
      'Osaka': '大阪',
      'Shibuya': '渋谷',
    },
  };

  let converted = stripped;
  const map = phrasePairs[langCode] || phrasePairs.en;
  Object.entries(map).forEach(([srcWord, dstWord]) => {
    converted = converted.split(srcWord).join(dstWord);
  });

  const headers: Record<string, string> = {
    ja: '[日本語訳]',
    en: '[English]',
    ko: '[한국어]',
    zh: '[简体中文]',
    zh_tw: '[繁體中文]',
    es: '[Español]',
    fr: '[Français]',
    de: '[Deutsch]',
    pt: '[Português]',
    it: '[Italiano]',
    ru: '[Русский]',
    ar: '[العربية]',
    hi: '[हिन्दी]',
    th: '[ไทย]',
    vi: '[Tiếng Việt]',
    id: '[Bahasa Indonesia]',
    ms: '[Bahasa Melayu]',
    tl: '[Tagalog]',
    tr: '[Türkçe]',
    nl: '[Nederlands]',
    pl: '[Polski]',
    sv: '[Svenska]',
    uk: '[Українська]',
  };

  const prefix = headers[langCode] || `[${langCode.toUpperCase()}]`;
  return `${prefix} ${converted}`;
}

async function translateSpotTextWithFreeApi(text: string, langCode: string): Promise<string> {
  const stripped = (text || '')
    .replace(/^\[[^\]]+\]\s*\n?/, '')
    .replace(/^【[^】]+】\s*\n?/, '')
    .trim();
  if (!stripped) return '';

  const targetCode = MYMEMORY_LANG_MAP[langCode] || 'en-US';
  const sourceCode = detectSourceLangForMyMemory(stripped, targetCode);

  const headers: Record<string, string> = {
    ja: '[日本語訳]',
    en: '[English]',
    ko: '[한국어]',
    zh: '[简体中文]',
    zh_tw: '[繁體中文]',
    es: '[Español]',
    fr: '[Français]',
    de: '[Deutsch]',
    pt: '[Português]',
    it: '[Italiano]',
    ru: '[Русский]',
    ar: '[العربية]',
    hi: '[हिन्दी]',
    th: '[ไทย]',
    vi: '[Tiếng Việt]',
    id: '[Bahasa Indonesia]',
    ms: '[Bahasa Melayu]',
    tl: '[Tagalog]',
    tr: '[Türkçe]',
    nl: '[Nederlands]',
    pl: '[Polski]',
    sv: '[Svenska]',
    uk: '[Українська]',
  };
  const prefix = headers[langCode] || `[${langCode.toUpperCase()}]`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const queryText = stripped.slice(0, 480);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(queryText)}&langpair=${encodeURIComponent(`${sourceCode}|${targetCode}`)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (res.ok) {
      const data = await res.json();
      const translated: string | undefined = data?.responseData?.translatedText;
      const isInvalid =
        !translated ||
        translated.toUpperCase().includes('MYMEMORY WARNING') ||
        translated.toUpperCase().includes('INVALID LANGUAGE PAIR') ||
        translated.toUpperCase().includes('PLEASE SELECT TWO DISTINCT LANGUAGES');
      if (!isInvalid && translated.trim()) {
        return `${prefix} ${translated.trim()}`;
      }
    }
  } catch {
  } finally {
    clearTimeout(timeoutId);
  }

  return buildTranslatedSpotText(stripped, langCode);
}

function extractStoragePath(url?: string): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const p = url.slice(idx + marker.length).split('?')[0];
  return p ? decodeURIComponent(p) : null;
}

async function deleteStorageMediaForSpots(targetSpots: Spot[]) {
  if (!supabase || targetSpots.length === 0) return;
  const paths = new Set<string>();
  targetSpots.forEach((s) => {
    const p1 = extractStoragePath(s.fileUrl);
    const p2 = extractStoragePath(s.thumbUrl);
    if (p1) paths.add(p1);
    if (p2) paths.add(p2);
    s.mediaList?.forEach((m) => {
      const mp1 = extractStoragePath(m.fileUrl);
      const mp2 = extractStoragePath(m.thumbUrl);
      if (mp1) paths.add(mp1);
      if (mp2) paths.add(mp2);
    });
  });
  if (paths.size > 0) {
    try {
      await supabase.storage.from(MEDIA_BUCKET).remove(Array.from(paths));
    } catch {}
  }
}

function clampPreviewTransform(
  scale: number,
  offset: { x: number; y: number },
  containerWidth = 360,
  containerHeight = 250
): { scale: number; offset: { x: number; y: number } } {
  const safeScale = Math.max(1, Math.min(3.5, scale));
  const maxX = Math.max(0, ((safeScale - 1) * containerWidth) / 2);
  const maxY = Math.max(0, ((safeScale - 1) * containerHeight) / 2);
  const clampedX = Math.max(-maxX, Math.min(maxX, offset.x));
  const clampedY = Math.max(-maxY, Math.min(maxY, offset.y));
  return { scale: safeScale, offset: { x: clampedX, y: clampedY } };
}
// ==========================================
// 1. 型定義 & 多言語・国×季節・自然現象マスターデータ
// ==========================================
export type ViewCategory =
  | 'view'
  | 'gourmet'
  | 'rain'
  | 'cafe'
  | 'onsen'
  | 'shopping'
  | 'cottage_villa'
  | 'sauna'
  | 'inn';
export type DisplayScope = 'my' | 'friends' | 'world';
export type TabType = 'map' | 'timeline' | 'ranking' | 'profile';
export type MapThemeType = 'light' | 'dark' | 'pastel';
export type MultiPostSortType = 'newest' | 'likes' | 'views';
export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';
export type FriendRelationStatus = 'accepted' | 'pending_sent' | 'pending_received';

export interface SeasonNaturalTag {
  id: string;
  label: string;
  emoji: string;
  season: SeasonKey;
  keywords: string[];
}

export interface CommentItem {
  id: string;
  userId?: string;
  userName: string;
  nickname?: string;
  userAvatar?: string;
  text: string;
  replyTo?: string;
  createdAt: string;
}

export interface FriendUser {
  id: string;
  userId?: string;
  userName?: string;
  friendCode: string;
  name: string;
  avatar: string;
  bio: string;
  postsCount: number;
  status?: FriendRelationStatus;
}

export interface MediaItem {
  fileUrl: string;
  thumbUrl: string;
  fileType: 'image' | 'video';
  fileName: string;
  title?: string;
  description?: string;
  createdAt?: string;
}

export interface Spot {
  id: string;
  userId: string;
  userName: string;
  userHandle?: string;
  userBadge?: string;
  userAvatar?: string;
  isOfficial?: boolean;
  isFeatured?: boolean;
  isFirstExplorer?: boolean;
  viewsCount: number;
  savedCount: number;
  title: string;
  description: string;
  fileName: string;
  fileUrl: string;
  thumbUrl: string;
  fileType: 'image' | 'video';
  mediaList?: MediaItem[];
  lat: number;
  lon: number;
  countryCode: string;
  cityName: string;
  category: ViewCategory;
  scopes: DisplayScope[];
  hasParking?: boolean;
  isPetFriendly?: boolean;
  tags?: string[];
  seasonalTags?: string[];
  season?: SeasonKey;
  comments?: CommentItem[];
  reportCount?: number;
  createdAt: string;
}

export interface PendingUploadItem {
  id: string;
  file: File;
  fileUrl: string;
  thumbUrl?: string;
  fileType: 'image' | 'video';
  lat?: number;
  lon?: number;
  hasGps: boolean;
  dateTime?: string;
  photoMonth?: number | null;
  title: string;
  description: string;
  hasParking: boolean;
  isPetFriendly: boolean;
  seasonalTags?: string[];
}

export interface PlaceSuggestion {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

interface LocalizedPlaceLabel {
  id: string;
  lat: number;
  lon: number;
  minZoom: number;
  names: Record<string, string>;
}

const SEASON_META: Record<SeasonKey, { label: string; emoji: string }> = {
  spring: { label: '春', emoji: '🌸' },
  summer: { label: '夏', emoji: '☀️' },
  autumn: { label: '秋', emoji: '🍁' },
  winter: { label: '冬', emoji: '❄️' },
};

const ALL_SEASON_KEYS: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];

const SEASONAL_PHENOMENON_MASTER: SeasonNaturalTag[] = [
  { id: 'sakura', label: '桜・お花見', emoji: '🌸', season: 'spring', keywords: ['桜', 'さくら', 'お花見', 'cherry blossom', 'sakura'] },
  { id: 'flower_field', label: '花畑・ひまわり畑', emoji: '🌻', season: 'spring', keywords: ['花畑', 'ひまわり', 'チューリップ', 'flower', 'tulip', 'sunflower'] },
  { id: 'fresh_greenery', label: '新緑', emoji: '🌿', season: 'spring', keywords: ['新緑', '若葉', '森林', 'greenery', 'fresh green'] },
  { id: 'hotaru', label: '蛍（ほたる）', emoji: '✨', season: 'spring', keywords: ['蛍', 'ほたる', 'ホタル', 'firefly'] },
  { id: 'beach', label: '海水浴場・ビーチ', emoji: '🏖️', season: 'summer', keywords: ['海水浴', 'ビーチ', '海', 'beach', 'coast', 'island'] },
  { id: 'pool', label: 'プール', emoji: '🏊', season: 'summer', keywords: ['プール', 'pool', 'resort'] },
  { id: 'diving', label: 'ダイビング', emoji: '🤿', season: 'summer', keywords: ['ダイビング', 'シュノーケル', 'diving', 'snorkel', 'coral'] },
  { id: 'sunset', label: 'サンセット', emoji: '🌅', season: 'summer', keywords: ['サンセット', '夕日', '夕焼け', 'sunset', 'dusk'] },
  { id: 'fireworks', label: '花火・夏祭り', emoji: '🎆', season: 'summer', keywords: ['花火', '夏祭り', '祭り', 'fireworks', 'festival'] },
  { id: 'starry_sky', label: '星空', emoji: '🌌', season: 'summer', keywords: ['星空', '天の川', '星', 'starry', 'stargazing', 'milky way'] },
  { id: 'koyo', label: '紅葉', emoji: '🍁', season: 'autumn', keywords: ['紅葉', 'もみじ', '秋葉', 'autumn leaves', 'fall foliage', 'maple'] },
  { id: 'sea_of_clouds', label: '雲海・朝霧', emoji: '🌫️', season: 'autumn', keywords: ['雲海', '朝霧', '霧', 'sea of clouds', 'mist', 'fog'] },
  { id: 'autumn_sunset', label: 'サンセット', emoji: '🌇', season: 'autumn', keywords: ['サンセット', '夕日', 'sunset'] },
  { id: 'autumn_stars', label: '星空', emoji: '✨', season: 'autumn', keywords: ['星空', '星', 'stargazing'] },
  { id: 'drift_ice', label: '流氷・氷河', emoji: '🧊', season: 'winter', keywords: ['流氷', '氷河', '氷', 'glacier', 'drift ice', 'ice'] },
  { id: 'snowboard_ski', label: 'スノボー・スキー', emoji: '🏂', season: 'winter', keywords: ['スノボー', 'スキー', '雪山', 'ski', 'snowboard', 'snow'] },
  { id: 'illumination', label: 'イルミネーション', emoji: '🎄', season: 'winter', keywords: ['イルミネーション', 'ライトアップ', 'illumination', 'lights'] },
  { id: 'christmas_market', label: 'クリスマスマーケット', emoji: '🎅', season: 'winter', keywords: ['クリスマスマーケット', 'クリスマス', 'christmas market', 'christmas'] },
  { id: 'aurora', label: 'オーロラ', emoji: '🌠', season: 'winter', keywords: ['オーロラ', 'aurora', 'northern lights'] },
  { id: 'yukimi_onsen', label: '雪見温泉', emoji: '♨️', season: 'winter', keywords: ['雪見温泉', '温泉', 'onsen', 'hot spring'] },
];

const SOUTHERN_HEMISPHERE_COUNTRIES = new Set<string>([
  'AU', 'NZ', 'FJ', 'PG', 'VU', 'WS', 'NC', 'PF', 'SB', 'TO', 'KI', 'TV',
  'BR', 'AR', 'CL', 'PE', 'BO', 'PY', 'UY', 'EC',
  'ZA', 'KE', 'TZ', 'MU', 'SC', 'MG', 'RW', 'UG', 'ZM', 'ZW', 'BW', 'NA', 'AO', 'MZ', 'CD', 'CG', 'KM', 'LS', 'MW', 'ST',
  'ID', 'TL',
]);

const COUNTRY_SEASON_TAG_IDS: Record<string, Record<SeasonKey, string[]>> = {
  JP: {
    spring: ['sakura', 'flower_field', 'fresh_greenery', 'hotaru'],
    summer: ['beach', 'pool', 'diving', 'sunset', 'fireworks', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'autumn_sunset', 'autumn_stars'],
    winter: ['snowboard_ski', 'illumination', 'christmas_market', 'yukimi_onsen', 'drift_ice'],
  },
  IS: {
    spring: ['fresh_greenery', 'flower_field'],
    summer: ['sunset', 'starry_sky', 'diving'],
    autumn: ['sea_of_clouds', 'autumn_sunset', 'aurora'],
    winter: ['aurora', 'drift_ice', 'snowboard_ski', 'yukimi_onsen'],
  },
  NO: {
    spring: ['fresh_greenery', 'flower_field'],
    summer: ['beach', 'sunset', 'diving', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'aurora'],
    winter: ['aurora', 'drift_ice', 'snowboard_ski', 'christmas_market'],
  },
  SE: {
    spring: ['fresh_greenery', 'flower_field'],
    summer: ['beach', 'sunset', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'aurora'],
    winter: ['aurora', 'drift_ice', 'snowboard_ski', 'christmas_market', 'illumination'],
  },
  FI: {
    spring: ['fresh_greenery', 'flower_field'],
    summer: ['beach', 'sunset', 'starry_sky'],
    autumn: ['koyo', 'aurora'],
    winter: ['aurora', 'drift_ice', 'snowboard_ski', 'christmas_market', 'yukimi_onsen'],
  },
  CA: {
    spring: ['sakura', 'flower_field', 'fresh_greenery'],
    summer: ['beach', 'sunset', 'fireworks', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'aurora'],
    winter: ['aurora', 'snowboard_ski', 'christmas_market', 'illumination'],
  },
  US: {
    spring: ['sakura', 'flower_field', 'fresh_greenery'],
    summer: ['beach', 'pool', 'diving', 'sunset', 'fireworks', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'autumn_sunset'],
    winter: ['aurora', 'snowboard_ski', 'christmas_market', 'illumination'],
  },
  DE: {
    spring: ['flower_field', 'fresh_greenery'],
    summer: ['beach', 'pool', 'sunset', 'fireworks'],
    autumn: ['koyo', 'sea_of_clouds', 'autumn_sunset'],
    winter: ['christmas_market', 'illumination', 'snowboard_ski'],
  },
  FR: {
    spring: ['flower_field', 'fresh_greenery'],
    summer: ['beach', 'flower_field', 'sunset', 'fireworks'],
    autumn: ['koyo', 'autumn_sunset'],
    winter: ['christmas_market', 'illumination', 'snowboard_ski'],
  },
  AU: {
    spring: ['flower_field', 'fresh_greenery', 'beach'],
    summer: ['beach', 'pool', 'diving', 'sunset', 'fireworks', 'starry_sky'],
    autumn: ['koyo', 'autumn_sunset', 'autumn_stars'],
    winter: ['snowboard_ski', 'illumination'],
  },
  NZ: {
    spring: ['flower_field', 'fresh_greenery'],
    summer: ['beach', 'diving', 'sunset', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'autumn_stars'],
    winter: ['snowboard_ski', 'drift_ice', 'aurora'],
  },
  KR: {
    spring: ['sakura', 'flower_field', 'fresh_greenery'],
    summer: ['beach', 'pool', 'sunset', 'fireworks', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'autumn_sunset'],
    winter: ['snowboard_ski', 'illumination', 'christmas_market'],
  },
  TW: {
    spring: ['sakura', 'flower_field', 'fresh_greenery'],
    summer: ['beach', 'pool', 'diving', 'sunset', 'fireworks', 'starry_sky'],
    autumn: ['koyo', 'sea_of_clouds', 'autumn_sunset'],
    winter: ['yukimi_onsen', 'illumination', 'christmas_market'],
  },
  TH: {
    spring: ['pool', 'diving', 'sunset'],
    summer: ['beach', 'pool', 'diving', 'sunset', 'starry_sky'],
    autumn: ['sea_of_clouds', 'autumn_sunset'],
    winter: ['sunset', 'starry_sky', 'illumination'],
  },
};

function getSeasonFromMonth(month: number, countryCode: string): SeasonKey {
  const isSouthern = SOUTHERN_HEMISPHERE_COUNTRIES.has(countryCode);
  let northernSeason: SeasonKey;
  if (month >= 3 && month <= 5) northernSeason = 'spring';
  else if (month >= 6 && month <= 8) northernSeason = 'summer';
  else if (month >= 9 && month <= 11) northernSeason = 'autumn';
  else northernSeason = 'winter';

  if (!isSouthern) return northernSeason;
  const flipMap: Record<SeasonKey, SeasonKey> = {
    spring: 'autumn',
    summer: 'winter',
    autumn: 'spring',
    winter: 'summer',
  };
  return flipMap[northernSeason];
}

function getTagsForCountryAndSeason(countryCode: string, season: SeasonKey): SeasonNaturalTag[] {
  const specificIds = COUNTRY_SEASON_TAG_IDS[countryCode]?.[season];
  let sourceList: SeasonNaturalTag[];

  if (specificIds && specificIds.length > 0) {
    sourceList = specificIds
      .map((id) => SEASONAL_PHENOMENON_MASTER.find((m) => m.id === id))
      .filter((m): m is SeasonNaturalTag => Boolean(m));
  } else {
    sourceList = SEASONAL_PHENOMENON_MASTER.filter((item) => item.season === season);
  }

  const seen = new Set<string>();
  const combined: SeasonNaturalTag[] = [];
  sourceList.forEach((tag) => {
    if (!seen.has(tag.id)) {
      seen.add(tag.id);
      combined.push(tag);
    }
  });
  return combined;
}

function inferSpotSeasonalTags(spot: Spot): string[] {
  if (spot.seasonalTags && spot.seasonalTags.length > 0) {
    return spot.seasonalTags;
  }
  const haystack = `${spot.title || ''} ${spot.description || ''} ${(spot.tags || []).join(' ')}`.toLowerCase();
  const matched: string[] = [];
  SEASONAL_PHENOMENON_MASTER.forEach((item) => {
    const hit = item.keywords.some((kw) => haystack.includes(kw.toLowerCase())) || haystack.includes(item.label.toLowerCase());
    if (hit && !matched.includes(item.label)) {
      matched.push(item.label);
    }
  });
  return matched;
}

const MAJOR_COUNTRY_LABEL_CODES = [
  'RU', 'CA', 'US', 'CN', 'BR', 'AU', 'IN', 'AR', 'KZ', 'DZ',
  'MX', 'ID', 'LY', 'IR', 'MN', 'PE', 'SA', 'SD', 'CD', 'ZA',
  'JP', 'KR', 'TW', 'TH', 'VN', 'MY', 'PH', 'FR', 'ES', 'IT',
  'GB', 'DE', 'UA', 'SE', 'NO', 'FI', 'NZ', 'EG', 'TR', 'SG'
];

function getCountryFontSizePx(countryCode: string): number {
  const areaSqKm: Record<string, number> = {
    RU: 17098242, CA: 9984670, US: 9833517, CN: 9596961, BR: 8515767,
    AU: 7692024, IN: 3287263, AR: 2780400, KZ: 2724900, DZ: 2381741,
    CD: 2344858, SA: 2149690, MX: 1964375, ID: 1904569, LY: 1759540,
    IR: 1648195, MN: 1564116, PE: 1285216, ZA: 1221037, EG: 1002450,
    TR: 783562, UA: 603550, FR: 551695, TH: 513120, ES: 505992,
    SE: 450295, NO: 385207, JP: 377975, DE: 357114, FI: 338424,
    VN: 331212, MY: 330803, IT: 301340, PH: 300000, NZ: 268838,
    GB: 242495, KR: 100210, TW: 36193, SG: 734,
  };
  const area = areaSqKm[countryCode] || 150000;
  if (area >= 7000000) return 18;
  if (area >= 2000000) return 16;
  if (area >= 900000) return 14.5;
  if (area >= 300000) return 13.5;
  if (area >= 100000) return 12.5;
  return 11.5;
}

const LOCALIZED_PLACE_LABELS: LocalizedPlaceLabel[] = [
  { id: 'hokkaido', lat: 43.4, lon: 142.4, minZoom: 6, names: { ja: '北海道', en: 'Hokkaido', ko: '홋카이도', zh: '北海道', zh_tw: '北海道' } },
  { id: 'sapporo', lat: 43.0618, lon: 141.3545, minZoom: 8, names: { ja: '札幌', en: 'Sapporo', ko: '삿포로', zh: '札幌', zh_tw: '札幌' } },
  { id: 'tokyo', lat: 35.68, lon: 139.76, minZoom: 6, names: { ja: '東京都', en: 'Tokyo', ko: '도쿄', zh: '东京', zh_tw: '東京' } },
  { id: 'kyoto', lat: 35.02, lon: 135.75, minZoom: 7, names: { ja: '京都府', en: 'Kyoto', ko: '교토', zh: '京都', zh_tw: '京都' } },
  { id: 'osaka', lat: 34.68, lon: 135.50, minZoom: 7, names: { ja: '大阪府', en: 'Osaka', ko: '오사카', zh: '大阪', zh_tw: '大阪' } },
  { id: 'fukuoka', lat: 33.59, lon: 130.40, minZoom: 7, names: { ja: '福岡県', en: 'Fukuoka', ko: '후쿠오카', zh: '福冈', zh_tw: '福岡' } },
  { id: 'okinawa', lat: 26.33, lon: 127.80, minZoom: 7, names: { ja: '沖縄県・那覇', en: 'Okinawa / Naha', ko: '오키나와・나하', zh: '冲绳・那霸', zh_tw: '沖繩・那霸' } },
  { id: 'seoul', lat: 37.5665, lon: 126.9780, minZoom: 6, names: { ja: 'ソウル', en: 'Seoul', ko: '서울', zh: '首尔', zh_tw: '首爾' } },
  { id: 'taipei', lat: 25.0330, lon: 121.5654, minZoom: 7, names: { ja: '台北', en: 'Taipei', ko: '타이베이', zh: '台北', zh_tw: '臺北' } },
  { id: 'bangkok', lat: 13.7563, lon: 100.5018, minZoom: 6, names: { ja: 'バンコク', en: 'Bangkok', ko: '방콕', zh: '曼谷', zh_tw: '曼谷' } },
  { id: 'london', lat: 51.5072, lon: -0.1276, minZoom: 6, names: { ja: 'ロンドン', en: 'London', ko: '런던', zh: '伦敦', zh_tw: '倫敦' } },
  { id: 'paris', lat: 48.8566, lon: 2.3522, minZoom: 6, names: { ja: 'パリ', en: 'Paris', ko: '파리', zh: '巴黎', zh_tw: '巴黎' } },
  { id: 'newyork', lat: 40.7128, lon: -74.0060, minZoom: 6, names: { ja: 'ニューヨーク', en: 'New York', ko: '뉴욕', zh: '纽约', zh_tw: '紐約' } },
  { id: 'sydney', lat: -33.8688, lon: 151.2093, minZoom: 6, names: { ja: 'シドニー', en: 'Sydney', ko: '시드니', zh: '悉尼', zh_tw: '雪梨' } },
];

const NG_PATTERNS = [
  '死ね', 'しね', '死んで', 'しんで', '殺す', 'ころす', '殺してやる', 'ぶっ殺す', '消えろ', 'きえろ', '消え失せろ', 'くたばれ',
  'バカ', 'ばか', 'アホ', 'あほ', 'クズ', 'くず', 'カス', 'かす', 'ゴミ', 'ごみ', 'クソ', 'くそ', 'うざい', 'きもい', 'きもちわるい',
  'ブス', 'ぶす', 'デブ', 'でぶ', 'ブサイク', 'チビ', 'ハゲ', '池沼', '知的障害', 'ガイジ', 'きちがい',
  'レイプ', 'れいぷ', '強姦', '痴漢', '盗撮', '売春', 'ばいしゅん', '買春', '援交', 'パパ活', 'ママ活', '児童ポルノ', 'ロリコン',
  'ドラッグ', 'どらっぐ', '覚醒剤', '覚せい剤', '大麻', 'たいま', 'コカイン', 'ヘロイン', 'MDMA', '違法薬物', 'オーバードーズ', 'OD',
  '暴力', '暴行', '殴る', '蹴る', '刺す', '放火', '爆破', 'テロ', '脅迫', 'ゆすり', 'たかり', 'いじめ', 'いじめる',
  '自殺', 'じさつ', '死にたい', '消えたい', '飛び降り', 'リストカット', 'リスカ',
  'ホモ', 'ほも', 'オカマ', 'おかま', 'レズ', '差別', 'さべつ', 'ヘイト', '中国人差別', '韓国人差別', '外国人差別', '黒人差別',
  'セックス', 'せっくす', 'エロ', 'えろ', 'ちんこ', 'まんこ', 'おっぱい', 'オナニー', 'おなにー', 'フェラ', '中出し', '無修正',
  '詐欺', 'さぎ', 'マルチ', 'ねずみ講', '情報商材', '副業紹介', '稼げる', '月収100万', '現金配布', '裏垢', 'DMください', 'LINE追加', 'ライン追加', 'カカオ', 'telegram', 'テレグラム',
  'fuck', 'shit', 'bitch', 'asshole', 'idiot', 'stupid', 'moron', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'cock', 'porn', 'xxx',
  'nigger', 'nigga', 'faggot', 'retard', 'suicide', 'selfharm', 'kill yourself', 'kys', 'rape', 'cocaine', 'heroin', 'meth', 'nazi', 'hitler', 'bastard', 'suck', 'scam', 'dm me',
  '시발', '씨발', '새끼', '개새끼', '병신', '지랄', '미친', '죽여', '죽어', '꺼져', '창녀', '호구', '쓰레기', '자살', '마약', '성매매',
  '操', '傻逼', '去死', '混蛋', '废物', '滚', '贱人', '妓女', '白痴', '毒品', '自杀', '约炮', '色情', '赌博', '诈骗',
];

const RESERVED_USERNAMES = [
  'admin', 'administrator', 'support', 'moderator', 'mod', 'official', 'wap', 'wap公式', '運営', '公式', 'system', 'root', 'null', 'undefined'
];

const URL_SPAM_REGEX = /(https?:\/\/|www\.|t\.me\/|bit\.ly\/|tinyurl\.com\/|line\.me\/|instagram\.com\/|x\.com\/|twitter\.com\/|tiktok\.com\/@|\b\d{1,3}(?:\.\d{1,3}){3}\b|[a-z0-9-]+\.(com|net|org|jp|co|xyz|top|info|biz|ru|cn|tk|link|click|gg|io|me|tv|app|ly)\b)/i;
const PHONE_OR_EMAIL_REGEX = /(\b0\d{1,3}[-ー\s]?\d{2,4}[-ー\s]?\d{3,4}\b|\b\+\d{1,3}[-ー\s]?\d{2,4}[-ー\s]?\d{3,4}\b|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;
const REPEATED_CHAR_SPAM_REGEX = /(.)\1{6,}/;

const INSTAGRAM_USERNAME_ALLOWED_REGEX = /^[a-zA-Z0-9._]+$/;

const POST_COOLDOWN_MS = 15000;
const COMMENT_COOLDOWN_MS = 5000;
const AUTO_HIDE_REPORT_THRESHOLD = 3;

function normalizeForStrictFilter(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\u3000\-_・.。、,!！?？/\\|+*~^"'`@#$%^&()[\]{}<>:;＝｜／＼＊・。、]/g, '')
    .replace(/(.)\1{2,}/g, '$1$1');
}

function checkSpamAndInappropriateContent(text: string): { isViolating: boolean; reason: string } {
  if (!text) return { isViolating: false, reason: '' };
  const trimmed = text.trim();

  if (URL_SPAM_REGEX.test(trimmed)) {
    return {
      isViolating: true,
      reason: '⚠️ 審査・スパム対策のため、URL・外部リンク・SNS誘導の投稿は禁止されています。',
    };
  }

  if (PHONE_OR_EMAIL_REGEX.test(trimmed)) {
    return {
      isViolating: true,
      reason: '⚠️ 個人情報保護のため、電話番号やメールアドレスの記載は禁止されています。',
    };
  }

  if (REPEATED_CHAR_SPAM_REGEX.test(trimmed)) {
    return {
      isViolating: true,
      reason: '⚠️ 同じ文字の極端な連続入力はスパムとみなされるため送信できません。',
    };
  }

  const rawLower = trimmed.toLowerCase().normalize('NFKC');
  const normalized = normalizeForStrictFilter(trimmed);

  for (const word of NG_PATTERNS) {
    const target = word.toLowerCase().normalize('NFKC');
    if (rawLower.includes(target) || normalized.includes(target)) {
      return {
        isViolating: true,
        reason: '⚠️ 安全基準（Apple審査ガイドライン）に反する不適切な表現が含まれているため送信できません。',
      };
    }
  }

  return { isViolating: false, reason: '' };
}

function validateUniqueUserName(
  candidateName: string,
  existingSpots: Spot[],
  existingFriends: FriendUser[],
  myOwnerIds: Set<string>,
  remoteTakenUserNames?: Set<string>,
  myFriendCode?: string
): { ok: boolean; reason: string; normalizedName: string } {
  const trimmed = candidateName.trim().normalize('NFKC');
  if (!trimmed || trimmed.length < 2) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名は2文字以上で入力してください（空欄のままでは進めません）。',
      normalizedName: trimmed,
    };
  }
  if (trimmed.length > 20) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名は20文字以内で入力してください。',
      normalizedName: trimmed,
    };
  }

  if (!INSTAGRAM_USERNAME_ALLOWED_REGEX.test(trimmed)) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名には半角英数字（a-z, 0-9）・ピリオド（.）・アンダースコア（_）のみ使用できます。',
      normalizedName: trimmed,
    };
  }

  if (trimmed.startsWith('.') || trimmed.endsWith('.') || trimmed.includes('..')) {
    return {
      ok: false,
      reason: '⚠️ ピリオド（.）を先頭・末尾、または連続（..）で使うことはできません。',
      normalizedName: trimmed,
    };
  }

  const contentCheck = checkSpamAndInappropriateContent(trimmed);
  if (contentCheck.isViolating) {
    return {
      ok: false,
      reason: contentCheck.reason,
      normalizedName: trimmed,
    };
  }

  const lowerTrimmed = trimmed.toLowerCase();
  if (RESERVED_USERNAMES.some((res) => lowerTrimmed === res || lowerTrimmed === `${res}公式`)) {
    return {
      ok: false,
      reason: '⚠️ このユーザー名は予約語のため使用できません。別の名前を入力してください。',
      normalizedName: trimmed,
    };
  }

  const takenNames = new Set<string>();
  existingSpots.forEach((s) => {
    if (!myOwnerIds.has(s.userId) && s.userName) {
      takenNames.add(s.userName.trim().normalize('NFKC').toLowerCase());
    }
  });
  existingFriends.forEach((f) => {
    const isSelfRow =
      (f.userId && myOwnerIds.has(f.userId)) ||
      (myFriendCode && normalizeFriendCode(f.friendCode) === normalizeFriendCode(myFriendCode));
    if (!isSelfRow) {
      if (f.userName) {
        takenNames.add(f.userName.trim().normalize('NFKC').toLowerCase());
      }
      if (f.name) {
        takenNames.add(f.name.trim().normalize('NFKC').toLowerCase());
      }
    }
  });
  if (remoteTakenUserNames) {
    remoteTakenUserNames.forEach((n) => {
      if (n) takenNames.add(n.trim().normalize('NFKC').toLowerCase());
    });
  }

  if (takenNames.has(lowerTrimmed)) {
    return {
      ok: false,
      reason: `⚠️ 「${trimmed}」は既に他のユーザーが使用しています。被らない別のユーザー名を入力してください。`,
      normalizedName: trimmed,
    };
  }

  return { ok: true, reason: '', normalizedName: trimmed };
}

function getUserTitle(count: number, lang: string) {
  if (lang !== 'ja') {
    if (count >= 100) return { title: '👑 Master of 100 Views', color: '#eab308' };
    if (count >= 50) return { title: '🏔️ Explorer of 50 Views', color: '#8b5cf6' };
    if (count >= 10) return { title: '🎒 Traveler of 10 Views', color: '#38bdf8' };
    if (count >= 1) return { title: '🌱 Apprentice Explorer', color: '#22c55e' };
    return { title: '🐣 Travel Beginner', color: '#94a3b8' };
  }
  if (count >= 100) return { title: '👑 百景の覇者', color: '#eab308' };
  if (count >= 50) return { title: '🏔️ 五十景の開拓者', color: '#8b5cf6' };
  if (count >= 10) return { title: '🎒 十景のトラベラー', color: '#38bdf8' };
  if (count >= 1) return { title: '🌱 見習い探検家', color: '#22c55e' };
  return { title: '🐣 旅のビギナー', color: '#94a3b8' };
}

export const LANGUAGES: Record<string, { name: string; nativeName: string; flag: string }> = {
  ja: { name: 'Japanese', nativeName: '日本語', flag: '🇯🇵' },
  en: { name: 'English', nativeName: 'English', flag: '🇬🇧' },
  ko: { name: 'Korean', nativeName: '한국어', flag: '🇰🇷' },
  zh: { name: 'Chinese (Simplified)', nativeName: '简体中文', flag: '🇨🇳' },
  zh_tw: { name: 'Chinese (Traditional)', nativeName: '繁體中文', flag: '🇹🇼' },
  es: { name: 'Spanish', nativeName: 'Español', flag: '🇪🇸' },
  fr: { name: 'French', nativeName: 'Français', flag: '🇫🇷' },
  de: { name: 'German', nativeName: 'Deutsch', flag: '🇩🇪' },
  pt: { name: 'Portuguese', nativeName: 'Português', flag: '🇧🇷' },
  it: { name: 'Italian', nativeName: 'Italiano', flag: '🇮🇹' },
  ru: { name: 'Russian', nativeName: 'Русский', flag: '🇷🇺' },
  ar: { name: 'Arabic', nativeName: 'العربية', flag: '🇸🇦' },
  hi: { name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
  th: { name: 'Thai', nativeName: 'ไทย', flag: '🇹🇭' },
  vi: { name: 'Vietnamese', nativeName: 'Tiếng Việt', flag: '🇻🇳' },
  id: { name: 'Indonesian', nativeName: 'Bahasa Indonesia', flag: '🇮🇩' },
  ms: { name: 'Malay', nativeName: 'Bahasa Melayu', flag: '🇲🇾' },
  tl: { name: 'Filipino', nativeName: 'Tagalog', flag: '🇵🇭' },
  tr: { name: 'Turkish', nativeName: 'Türkçe', flag: '🇹🇷' },
  nl: { name: 'Dutch', nativeName: 'Nederlands', flag: '🇳🇱' },
  pl: { name: 'Polish', nativeName: 'Polski', flag: '🇵🇱' },
  sv: { name: 'Swedish', nativeName: 'Svenska', flag: '🇸🇪' },
  uk: { name: 'Ukrainian', nativeName: 'Українська', flag: '🇺🇦' }
};

function buildDictionaryForLang(langCode: string): Record<string, string> {
  const jaDict: Record<string, string> = {
    step1Title: 'Step 1: 表示言語を選択',
    step1Desc: '世界中の人々が使えるよう、お好みの言語を選択してください。',
    step2Title: 'Step 2: ベースの国（初期マップ）を選択',
    step2Desc: 'マップの初期表示位置となるメインの国を選んでください（全196カ国対応・地域別）。',
    step3Title: 'Step 3: 基本情報（プロフィール作成）',
    step3TitleEula: 'Step 4: 利用規約 & 位置情報ポリシーの確認',
    next: '次へ進む',
    back: '戻る',
    startApp: '🚀 wap をはじめる',
    eulaAgree: '利用規約および位置情報の利用方針に同意する（必須）',
    map: 'マップ',
    feed: 'タイムライン',
    ranking: 'ランキング',
    profile: 'マイページ',
    addPhoto: '写真 / 動画を追加',
    exportMap: 'マップ保存',
    filterBtn: 'ピンを絞り込む',
    selectedModesLabel: '選択中のモード',
    clearModesBtn: 'クリア',
    view: '景色',
    gourmet: 'グルメ',
    rain: '雨の日',
    cafe: 'カフェ',
    onsen: '温泉',
    shopping: 'ショッピング',
    cottage_villa: 'コテージ・ヴィラ',
    sauna: 'サウナ',
    inn: '宿',
    petOk: 'ペットOK',
    parkingOk: '駐車場あり',
    myMap: 'マイマップ',
    friends: 'フレンド',
    world: 'ワールド',
    openGoogleMaps: '🧭 Googleマップで経路案内',
    visited: '訪問国',
    posts: '投稿',
    savesLabel: 'Saves',
    searchPlaceholder: '🔍 地域・都市・#タグを検索（例: 京都、#絶景）',
    timelineSearchPlaceholder: '🔍 タグやワードで検索（例: #絶景, 東京）',
    countrySearchPlaceholder: '🔍 国名で検索（例: 日本、フランス）',
    settings: '⚙️ 設定メニュー',
    notifSettingLabel: '✉️ 通知設定（いいねされた時・コメント・申請・メンション）',
    notifSettingDesc: 'アクション発生時の通知をオン/オフ',
    deviceBannerLabel: '📲 携帯・端末バナー通知',
    deviceBannerDesc: 'アプリを開いていない時も携帯に通知を表示',
    transferMenuBtn: '🔄 データ引き継ぎ（機種変更・削除時のバックアップ/復元）',
    editProfileBtn: '✏️ プロフィール編集',
    userNameLabel: 'ユーザー名（半角英数字・.・_ のみ／重複不可・2〜20文字）',
    nicknameLabel: 'ニックネーム（表示用・1〜20文字）',
    bioLabel: '自己紹介',
    saveProfileBtn: '保存する',
    langSetting: '🌐 表示言語 (Language)',
    mapColorSetting: '🎨 マップの色',
    mapColorWhite: '⬜ ホワイト',
    mapColorDark: '⬛ ダーク',
    mapColorBase: '🌿 ナチュラル',
    baseCountrySetting: '📍 ベースの国 (初期マップ)',
    blockListTitle: '🚫 ブロック中ユーザー管理',
    eulaTitle: '📜 利用規約 (EULA)',
    guideTitle: '📖 アプリの操作説明',
    translate: '🌐 翻訳する',
    close: '閉じる',
    tabPosts: '📸 投稿',
    tabTimeline: '📅 ログ',
    tabSaved: '❤️ 保存',
    tabBadges: '🏅 バッジ',
    tabFriends: '👥 フレンド',
    reportSpot: '🚨 この投稿を通報する',
    blockUser: '🚫 このユーザーをブロックする',
    supportContactBtn: '✉️ サポート・お問い合わせ（メールを送る）',
    scopeWorld: '🌎 ワールド',
    scopeFriends: '👥 フレンド',
    scopeMy: '📍 マイマップ',
    deleteAccountBtn: '⚠️ アカウントを削除（退会する）',
    commentPlaceholder: '💬 コメントを入力...',
    inlineCommentPlaceholder: '💬 タイムラインからコメント...',
    modalCommentPlaceholder: '💬 すてきなコメントを書く...',
    commentSend: '送信',
    myQrCode: '📱 自分のQRコード',
    scanQrCode: '📷 QRコードをスキャン',
    retryBtn: '🔄 再試行する',
    eulaFullText: `【wap 利用規約および位置情報ポリシー（Apple審査対応・ゼロトレランス版）】

第1条（目的および同意・ゼロトレランス方針）
本規約は、マップ共有アプリ「wap」の利用条件を定めるものです。当サービスは暴言、ハラスメント、差別、性的・露骨な表現、自傷・暴力、違法薬物、詐欺、外部URL/SNS誘導スパム、個人情報晒しなどの不適切コンテンツに対してゼロトレランス（一切容認しない）方針を採用しています。違反が確認された場合、事前の通知なく投稿削除、機能制限、またはアカウント停止措置を行います。

第2条（位置情報の取得・利用について・パーミッション目的）
1. 当サービスは、ユーザーがマップ画面の「現在地ボタン（🎯）」をタップした際、または写真EXIF/地名検索・距離表示を利用する際に、位置情報を一時的に取得します。
2. 取得した位置情報（iOS: NSLocationWhenInUseUsageDescription）は、「${IOS_INFO_PLIST_DESCRIPTIONS.NSLocationWhenInUseUsageDescription}」にのみ使用されます。
3. カメラ・写真ライブラリ（iOS: NSCameraUsageDescription / NSPhotoLibraryUsageDescription）は、写真・動画の撮影や選択、QRコード読み取り・フレンド追加のために利用され、ユーザーの明示的な許可なしにバックグラウンドでの位置情報追跡や第三者への販売・提供を行うことはありません。

第3条（コンテンツの安全性・通報・ブロック・アカウント削除）
1. ユーザー名の一意性および23言語NGワード・URL/連絡先・連続投稿制限により安全なコミュニティを維持します。
2. 各投稿や個別コメント、タイムライン・詳細画面には理由選択式の「通報」機能および悪質ユーザーの「ブロック（🚫）」機能、設定画面からの「アカウント削除（退会）」機能、ならびにお問い合わせ窓口（wap.support.official@gmail.com）を完備しています。`,
    guideFullText: `📖【wap（ワップ）アップグレード操作ガイド】

1️⃣ **マップの探索・ピン絞り込み・国×季節フィルター**
- マップを引くと近くのピンが「+数字」で合体して見やすくなり、タップで一覧や詳細を開けます。
- 「ピンを絞り込む」から全9モード（景色・グルメ・雨の日・カフェ・温泉・ショッピング・コテージ・ヴィラ・サウナ・宿）や「🐕 ペットOK」「🅿️ 駐車場あり」に加え、国×季節に応じた自然現象タグで絞り込めます。

2️⃣ **写真・動画の投稿・編集・削除とログカレンダー**
- 「📷＋ 写真/動画を追加」から写真や動画を選ぶと、撮影日（EXIF）が自動反映され、マイページの「📅 ログ」カレンダーでは投稿日ではなく**写真を撮った日**に記録されます。

3️⃣ **タイムライン＆詳細画面のコメント機能**
- タイムライン画面からもその場でコメントを確認・入力でき、詳細画面では大きな画像の下に広がるスペースでコメントを楽しめます。`
  };

  if (langCode === 'ja') return jaDict;

  const enDict: Record<string, string> = {
    step1Title: 'Step 1: Select Display Language',
    step1Desc: 'Choose your preferred language for wap.',
    step2Title: 'Step 2: Select Base Country',
    step2Desc: 'Choose your main country for the initial map (all 196 countries by region).',
    step3Title: 'Step 3: Basic Info & Profile',
    step3TitleEula: 'Step 4: Terms of Service & Location Policy',
    next: 'Next',
    back: 'Back',
    startApp: '🚀 Start wap',
    eulaAgree: 'I agree to the Terms of Service and Location Policy (Required)',
    map: 'Map',
    feed: 'Timeline',
    ranking: 'Ranking',
    profile: 'My Page',
    addPhoto: 'Add Photo / Video',
    exportMap: 'Save Map',
    filterBtn: 'Filter Pins',
    selectedModesLabel: 'Selected Modes',
    clearModesBtn: 'Clear',
    view: 'View',
    gourmet: 'Gourmet',
    rain: 'Rainy Day',
    cafe: 'Cafe',
    onsen: 'Onsen',
    shopping: 'Shopping',
    cottage_villa: 'Cottage & Villa',
    sauna: 'Sauna',
    inn: 'Inn',
    petOk: 'Pet OK',
    parkingOk: 'Parking',
    myMap: 'My Map',
    friends: 'Friends',
    world: 'World',
    openGoogleMaps: '🧭 Navigate with Google Maps',
    visited: 'Countries',
    posts: 'Posts',
    savesLabel: 'Saves',
    searchPlaceholder: '🔍 Search city, place, #tag (e.g. Tokyo, #view)',
    timelineSearchPlaceholder: '🔍 Search tags or keywords (e.g. #view, Tokyo)',
    countrySearchPlaceholder: '🔍 Search country name (e.g. Japan, France)',
    settings: '⚙️ Settings',
    notifSettingLabel: '✉️ Notifications (Likes received, comments, requests, mentions)',
    notifSettingDesc: 'Toggle notifications ON / OFF',
    deviceBannerLabel: '📲 Device Banner Notifications',
    deviceBannerDesc: 'Show banner alerts even when the app is not open',
    transferMenuBtn: '🔄 Data Transfer (Backup & Restore across devices)',
    editProfileBtn: '✏️ Edit Profile',
    userNameLabel: 'Username (Letters, numbers, . and _ only, 2-20 chars)',
    nicknameLabel: 'Nickname (Display name, 1-20 chars)',
    bioLabel: 'Bio',
    saveProfileBtn: 'Save',
    langSetting: '🌐 Display Language',
    mapColorSetting: '🎨 Map Theme',
    mapColorWhite: '⬜ White',
    mapColorDark: '⬛ Dark',
    mapColorBase: '🌿 Natural',
    baseCountrySetting: '📍 Base Country (Initial Map)',
    blockListTitle: '🚫 Blocked Users',
    eulaTitle: '📜 Terms of Service (EULA)',
    guideTitle: '📖 User Guide',
    translate: '🌐 Translate',
    close: 'Close',
    tabPosts: '📸 Posts',
    tabTimeline: '📅 Log',
    tabSaved: '❤️ Saved',
    tabBadges: '🏅 Badges',
    tabFriends: '👥 Friends',
    reportSpot: '🚨 Report post',
    blockUser: '🚫 Block user',
    supportContactBtn: '✉️ Contact Support (wap.support.official@gmail.com)',
    scopeWorld: '🌎 World',
    scopeFriends: '👥 Friends',
    scopeMy: '📍 My Map',
    deleteAccountBtn: '⚠️ Delete Account',
    commentPlaceholder: '💬 Write a comment...',
    inlineCommentPlaceholder: '💬 Comment from timeline...',
    modalCommentPlaceholder: '💬 Write a nice comment...',
    commentSend: 'Send',
    myQrCode: '📱 My QR Code',
    scanQrCode: '📷 Scan QR Code',
    retryBtn: '🔄 Retry',
    eulaFullText: `【wap Terms of Service & Location Policy (Zero Tolerance Edition)】

Article 1 (Purpose, Consent & Zero Tolerance)
These terms govern the use of the map-sharing app "wap". We enforce a zero-tolerance policy against abusive, harassing, discriminatory, sexually explicit, self-harm, violent, illegal drug, scam, spam/external link, or privacy-violating content. Violations may result in immediate removal or account suspension without prior notice.

Article 2 (Location Data & Permissions)
1. Location data is retrieved temporarily when you tap the current-location button (🎯) or use EXIF/place search/distance features.
2. Location data (iOS: NSLocationWhenInUseUsageDescription) is used strictly for: "${IOS_INFO_PLIST_DESCRIPTIONS.NSLocationWhenInUseUsageDescription}".
3. Camera and photo library access (iOS: NSCameraUsageDescription / NSPhotoLibraryUsageDescription) are used for capturing/selecting photos or videos and scanning QR codes. No continuous background location tracking or third-party data sales occur without explicit permission.

Article 3 (Safety, Reporting, Blocking & Account Deletion)
1. Unique usernames, 23-language profanity/spam checks, and rate limits help maintain a safe community.
2. Each spot and comment provides reason-based reporting (🚨), two-step user blocking (🚫), account deletion in Settings, and support via wap.support.official@gmail.com.`,
    guideFullText: `📖【wap User Guide】

1️⃣ Map Exploration, Pin Filtering & Country × Season Filter
- Zooming out clusters nearby pins with a count badge; tap to open a list or spot details.
- Filter across all 9 modes (View, Gourmet, Rainy Day, Cafe, Onsen, Shopping, Cottage & Villa, Sauna, Inn), Pet OK, Parking, and country/season tags.

2️⃣ Posting, Editing, Deleting & Photo Date Log Calendar
- Select photos or videos via "Add Photo / Video". EXIF capture dates are recorded in your Profile Log calendar by the date the photo was taken.

3️⃣ Timeline & Detail Comments
- Read and post comments directly from the timeline or open any spot for full details and comments.`
  };

  if (langCode === 'en') return enDict;

  const langMeta = LANGUAGES[langCode];
  const nativeLabel = langMeta ? `${langMeta.flag} ${langMeta.nativeName}` : langCode.toUpperCase();

  if (langCode === 'ko') {
    return {
      ...enDict,
      step1Title: 'Step 1: 표시 언어 선택',
      step2Title: 'Step 2: 기본 국가 선택',
      step3Title: 'Step 3: 기본 정보 및 프로필',
      step3TitleEula: 'Step 4: 이용약관 및 위치정보 정책',
      next: '다음',
      back: '이전',
      startApp: '🚀 wap 시작하기',
      map: '지도',
      feed: '타임라인',
      ranking: '랭킹',
      profile: '마이페이지',
      addPhoto: '사진 / 동영상 추가',
      filterBtn: '핀 필터',
      settings: '⚙️ 설정',
      editProfileBtn: '✏️ 프로필 편집',
      translate: '🌐 번역하기',
      close: '닫기',
      commentPlaceholder: '💬 댓글을 입력하세요...',
      commentSend: '전송',
      myQrCode: '📱 내 QR 코드',
      scanQrCode: '📷 QR 코드 스캔',
    };
  }

  if (langCode === 'zh' || langCode === 'zh_tw') {
    const isTw = langCode === 'zh_tw';
    return {
      ...enDict,
      step1Title: isTw ? 'Step 1: 選擇顯示語言' : 'Step 1: 选择显示语言',
      step2Title: isTw ? 'Step 2: 選擇基準國家' : 'Step 2: 选择基准国家',
      step3Title: isTw ? 'Step 3: 基本資料與個人檔案' : 'Step 3: 基本信息与个人资料',
      step3TitleEula: isTw ? 'Step 4: 使用條款與定位政策' : 'Step 4: 使用条款与定位政策',
      next: isTw ? '下一步' : '下一步',
      back: isTw ? '返回' : '返回',
      startApp: isTw ? '🚀 開始使用 wap' : '🚀 开始使用 wap',
      map: isTw ? '地圖' : '地图',
      feed: isTw ? '動態時間軸' : '动态时间轴',
      ranking: isTw ? '排行榜' : '排行榜',
      profile: isTw ? '個人主頁' : '我的主页',
      addPhoto: isTw ? '新增照片 / 影片' : '添加照片 / 视频',
      filterBtn: isTw ? '篩選圖釘' : '筛选图钉',
      settings: isTw ? '⚙️ 設定' : '⚙️ 设置',
      editProfileBtn: isTw ? '✏️ 編輯個人資料' : '✏️ 编辑个人资料',
      translate: isTw ? '🌐 翻譯' : '🌐 翻译',
      close: isTw ? '關閉' : '关闭',
      commentPlaceholder: isTw ? '💬 輸入留言...' : '💬 输入评论...',
      commentSend: isTw ? '送出' : '发送',
      myQrCode: isTw ? '📱 我的 QR 條碼' : '📱 我的二维码',
      scanQrCode: isTw ? '📷 掃描 QR 條碼' : '📷 扫描二维码',
    };
  }

  return {
    ...enDict,
    step1Title: `${nativeLabel} — ${enDict.step1Title}`,
    step2Title: `${nativeLabel} — ${enDict.step2Title}`,
    step3Title: `${nativeLabel} — ${enDict.step3Title}`,
    step3TitleEula: `${nativeLabel} — ${enDict.step3TitleEula}`,
    settings: `${nativeLabel} — ${enDict.settings}`,
    eulaTitle: `${nativeLabel} — ${enDict.eulaTitle}`,
    guideTitle: `${nativeLabel} — ${enDict.guideTitle}`,
    eulaFullText: `[${nativeLabel}]\n${enDict.eulaFullText}`,
    guideFullText: `[${nativeLabel}]\n${enDict.guideFullText}`,
  };
}
```tsx
export const COUNTRIES: Record<string, { names: Record<string, string>; flag: string; region: string; lat: number; lon: number; zoom: number }> = {
  JP: { names: { ja: '日本', en: 'Japan', ko: '일본', zh: '日本' }, flag: '🇯🇵', region: '🌏 東アジア', lat: 36.2048, lon: 138.2529, zoom: 5 },
  KR: { names: { ja: '韓国', en: 'South Korea', ko: '한국', zh: '韩国' }, flag: '🇰🇷', region: '🌏 東アジア', lat: 35.9078, lon: 127.7669, zoom: 7 },
  KP: { names: { ja: '北朝鮮', en: 'North Korea', ko: '북한', zh: '朝鲜' }, flag: '🇰🇵', region: '🌏 東アジア', lat: 40.3399, lon: 127.5101, zoom: 6 },
  CN: { names: { ja: '中国', en: 'China', ko: '중국', zh: '中国' }, flag: '🇨🇳', region: '🌏 東アジア', lat: 35.8617, lon: 104.1954, zoom: 4 },
  TW: { names: { ja: '台湾', en: 'Taiwan', ko: '대만', zh: '台湾' }, flag: '🇹🇼', region: '🌏 東アジア', lat: 23.6978, lon: 120.9605, zoom: 7 },
  MN: { names: { ja: 'モンゴル', en: 'Mongolia', ko: '몽골', zh: '蒙古' }, flag: '🇲🇳', region: '🌏 東アジア', lat: 46.8625, lon: 103.8467, zoom: 5 },
  TH: { names: { ja: 'タイ', en: 'Thailand', ko: '태국', zh: '泰国' }, flag: '🇹🇭', region: '🌴 東南アジア', lat: 15.8700, lon: 100.9925, zoom: 6 },
  VN: { names: { ja: 'ベトナム', en: 'Vietnam', ko: '베트남', zh: '越南' }, flag: '🇻🇳', region: '🌴 東南アジア', lat: 14.0583, lon: 108.2772, zoom: 6 },
  SG: { names: { ja: 'シンガポール', en: 'Singapore', ko: '싱가포르', zh: '新加坡' }, flag: '🇸🇬', region: '🌴 東南アジア', lat: 1.3521, lon: 103.8198, zoom: 11 },
  MY: { names: { ja: 'マレーシア', en: 'Malaysia', ko: '말레이시아', zh: '马来西亚' }, flag: '🇲🇾', region: '🌴 東南アジア', lat: 4.2105, lon: 101.9758, zoom: 6 },
  ID: { names: { ja: 'インドネシア', en: 'Indonesia', ko: '인도네시아', zh: '印度尼西亚' }, flag: '🇮🇩', region: '🌴 東南アジア', lat: -0.7893, lon: 113.9213, zoom: 5 },
  PH: { names: { ja: 'フィリピン', en: 'Philippines', ko: '필리핀', zh: '菲律宾' }, flag: '🇵🇭', region: '🌴 東南アジア', lat: 12.8797, lon: 121.7740, zoom: 6 },
  KH: { names: { ja: 'カンボジア', en: 'Cambodia', ko: '캄보디아', zh: '柬埔寨' }, flag: '🇰🇭', region: '🌴 東南アジア', lat: 12.5657, lon: 104.9910, zoom: 7 },
  LA: { names: { ja: 'ラオス', en: 'Laos', ko: '라오스', zh: '老挝' }, flag: '🇱🇦', region: '🌴 東南アジア', lat: 19.8563, lon: 102.4955, zoom: 6 },
  MM: { names: { ja: 'ミャンマー', en: 'Myanmar', ko: '미얀마', zh: '缅甸' }, flag: '🇲🇲', region: '🌴 東南アジア', lat: 21.9162, lon: 95.9560, zoom: 6 },
  BN: { names: { ja: 'ブルネイ', en: 'Brunei', ko: '브루나이', zh: '文莱' }, flag: '🇧🇳', region: '🌴 東南アジア', lat: 4.5353, lon: 114.7277, zoom: 9 },
  TL: { names: { ja: '東ティモール', en: 'Timor-Leste', ko: '동티모르', zh: '东帝汶' }, flag: '🇹🇱', region: '🌴 東南アジア', lat: -8.8742, lon: 125.7275, zoom: 8 },
  IN: { names: { ja: 'インド', en: 'India', ko: '인도', zh: '印度' }, flag: '🇮🇳', region: '🍛 南・中央アジア', lat: 20.5937, lon: 78.9629, zoom: 5 },
  NP: { names: { ja: 'ネパール', en: 'Nepal', ko: '네팔', zh: '尼泊尔' }, flag: '🇳🇵', region: '🍛 南・中央アジア', lat: 28.3949, lon: 84.1240, zoom: 7 },
  LK: { names: { ja: 'スリランカ', en: 'Sri Lanka', ko: '스리랑카', zh: '斯里兰卡' }, flag: '🇱🇰', region: '🍛 南・中央アジア', lat: 7.8731, lon: 80.7718, zoom: 7 },
  MV: { names: { ja: 'モルディブ', en: 'Maldives', ko: '몰디브', zh: '马尔代夫' }, flag: '🇲🇻', region: '🍛 南・中央アジア', lat: 3.2028, lon: 73.2207, zoom: 7 },
  BD: { names: { ja: 'バングラデシュ', en: 'Bangladesh', ko: '방글라데시', zh: '孟加拉国' }, flag: '🇧🇩', region: '🍛 南・中央アジア', lat: 23.6850, lon: 90.3563, zoom: 7 },
  PK: { names: { ja: 'パキスタン', en: 'Pakistan', ko: '파키스탄', zh: '巴基斯坦' }, flag: '🇵🇰', region: '🍛 南・中央アジア', lat: 30.3753, lon: 69.3451, zoom: 5 },
  BT: { names: { ja: 'ブータン', en: 'Bhutan', ko: '부탄', zh: '不丹' }, flag: '🇧🇹', region: '🍛 南・中央アジア', lat: 27.5142, lon: 90.4336, zoom: 8 },
  AF: { names: { ja: 'アフガニスタン', en: 'Afghanistan', ko: '아프가니스탄', zh: '阿富汗' }, flag: '🇦🇫', region: '🍛 南・中央アジア', lat: 33.9391, lon: 67.7100, zoom: 6 },
  KZ: { names: { ja: 'カザフスタン', en: 'Kazakhstan', ko: '카자흐스탄', zh: '哈萨克斯坦' }, flag: '🇰🇿', region: '🍛 南・中央アジア', lat: 48.0196, lon: 66.9237, zoom: 4 },
  UZ: { names: { ja: 'ウズベキスタン', en: 'Uzbekistan', ko: '우즈베키스탄', zh: '乌兹别克斯坦' }, flag: '🇺🇿', region: '🍛 南・中央アジア', lat: 41.3775, lon: 64.5853, zoom: 6 },
  KG: { names: { ja: 'キルギス', en: 'Kyrgyzstan', ko: '키르기스스탄', zh: '吉尔吉斯斯坦' }, flag: '🇰🇬', region: '🍛 南・中央アジア', lat: 41.2044, lon: 74.7661, zoom: 6 },
  TJ: { names: { ja: 'タジキスタン', en: 'Tajikistan', ko: '타지키스탄', zh: '塔吉克斯坦' }, flag: '🇹🇯', region: '🍛 南・中央アジア', lat: 38.8610, lon: 71.2761, zoom: 6 },
  TM: { names: { ja: 'トルクメニスタン', en: 'Turkmenistan', ko: '투르크메니스탄', zh: '土库曼斯坦' }, flag: '🇹🇲', region: '🍛 南・中央アジア', lat: 38.9697, lon: 59.5563, zoom: 6 },
  AE: { names: { ja: 'アラブ首長国連邦', en: 'UAE', ko: '아랍에미리트', zh: '阿联酋' }, flag: '🇦🇪', region: '🕌 中東', lat: 23.4241, lon: 53.8478, zoom: 7 },
  SA: { names: { ja: 'サウジアラビア', en: 'Saudi Arabia', ko: '사우디아라비아', zh: '沙特阿拉伯' }, flag: '🇸🇦', region: '🕌 中東', lat: 23.8859, lon: 45.0792, zoom: 5 },
  QA: { names: { ja: 'カタール', en: 'Qatar', ko: '카타르', zh: '卡塔尔' }, flag: '🇶🇦', region: '🕌 中東', lat: 25.3548, lon: 51.1839, zoom: 8 },
  KW: { names: { ja: 'クウェート', en: 'Kuwait', ko: '쿠웨이트', zh: '科威特' }, flag: '🇰🇼', region: '🕌 中東', lat: 29.3117, lon: 47.4818, zoom: 8 },
  BH: { names: { ja: 'バーレーン', en: 'Bahrain', ko: '바레인', zh: '巴林' }, flag: '🇧🇭', region: '🕌 中東', lat: 26.0667, lon: 50.5577, zoom: 10 },
  OM: { names: { ja: 'オマーン', en: 'Oman', ko: '오만', zh: '阿曼' }, flag: '🇴🇲', region: '🕌 中東', lat: 21.4735, lon: 55.9754, zoom: 6 },
  YE: { names: { ja: 'イエメン', en: 'Yemen', ko: '예멘', zh: '也门' }, flag: '🇾🇪', region: '🕌 中東', lat: 15.5527, lon: 48.5164, zoom: 6 },
  JO: { names: { ja: 'ヨルダン', en: 'Jordan', ko: '요르단', zh: '约旦' }, flag: '🇯🇴', region: '🕌 中東', lat: 30.5852, lon: 36.2384, zoom: 7 },
  IL: { names: { ja: 'イスラエル', en: 'Israel', ko: '이스라엘', zh: '以色列' }, flag: '🇮🇱', region: '🕌 中東', lat: 31.0461, lon: 34.8516, zoom: 7 },
  PS: { names: { ja: 'パレスチナ', en: 'Palestine', ko: '팔레스타인', zh: '巴勒斯坦' }, flag: '🇵🇸', region: '🕌 中東', lat: 31.9522, lon: 35.2332, zoom: 9 },
  LB: { names: { ja: 'レバノン', en: 'Lebanon', ko: '레바논', zh: '黎巴嫩' }, flag: '🇱🇧', region: '🕌 中東', lat: 33.8547, lon: 35.8623, zoom: 8 },
  SY: { names: { ja: 'シリア', en: 'Syria', ko: '시리아', zh: '叙利亚' }, flag: '🇸🇾', region: '🕌 中東', lat: 34.8021, lon: 38.9968, zoom: 6 },
  IQ: { names: { ja: 'イラク', en: 'Iraq', ko: '이라크', zh: '伊拉克' }, flag: '🇮🇶', region: '🕌 中東', lat: 33.2232, lon: 43.6793, zoom: 6 },
  IR: { names: { ja: 'イラン', en: 'Iran', ko: '이란', zh: '伊朗' }, flag: '🇮🇷', region: '🕌 中東', lat: 32.4279, lon: 53.6880, zoom: 5 },
  TR: { names: { ja: 'トルコ', en: 'Turkey', ko: '튀르키예', zh: '土耳其' }, flag: '🇹🇷', region: '🕌 中東', lat: 38.9637, lon: 35.2433, zoom: 6 },
  GE: { names: { ja: 'ジョージア', en: 'Georgia', ko: '조지아', zh: '格鲁吉亚' }, flag: '🇬🇪', region: '🕌 中東', lat: 42.3154, lon: 43.3569, zoom: 7 },
  AM: { names: { ja: 'アルメニア', en: 'Armenia', ko: '아르메니아', zh: '亚美尼亚' }, flag: '🇦🇲', region: '🕌 中東', lat: 40.0691, lon: 45.0382, zoom: 8 },
  AZ: { names: { ja: 'アゼルバイジャン', en: 'Azerbaijan', ko: '아제르바이잔', zh: '阿塞拜疆' }, flag: '🇦🇿', region: '🕌 中東', lat: 40.1431, lon: 47.5769, zoom: 7 },
  FR: { names: { ja: 'フランス', en: 'France', ko: '프랑스', zh: '法国' }, flag: '🇫🇷', region: '🇪🇺 ヨーロッパ', lat: 46.6034, lon: 1.8883, zoom: 5 },
  ES: { names: { ja: 'スペイン', en: 'Spain', ko: '스페인', zh: '西班牙' }, flag: '🇪🇸', region: '🇪🇺 ヨーロッパ', lat: 40.4637, lon: -3.7492, zoom: 6 },
  IT: { names: { ja: 'イタリア', en: 'Italy', ko: '이탈리아', zh: '意大利' }, flag: '🇮🇹', region: '🇪🇺 ヨーロッパ', lat: 41.8719, lon: 12.5674, zoom: 6 },
  GB: { names: { ja: 'イギリス', en: 'United Kingdom', ko: '영국', zh: '英国' }, flag: '🇬🇧', region: '🇪🇺 ヨーロッパ', lat: 55.3781, lon: -3.4360, zoom: 5 },
  DE: { names: { ja: 'ドイツ', en: 'Germany', ko: '독일', zh: '德国' }, flag: '🇩🇪', region: '🇪🇺 ヨーロッパ', lat: 51.1657, lon: 10.4515, zoom: 5 },
  NL: { names: { ja: 'オランダ', en: 'Netherlands', ko: '네덜란드', zh: '荷兰' }, flag: '🇳🇱', region: '🇪🇺 ヨーロッパ', lat: 52.1326, lon: 5.2913, zoom: 7 },
  BE: { names: { ja: 'ベルギー', en: 'Belgium', ko: '벨기에', zh: '比利时' }, flag: '🇧🇪', region: '🇪🇺 ヨーロッパ', lat: 50.5039, lon: 4.4699, zoom: 7 },
  LU: { names: { ja: 'ルクセンブルク', en: 'Luxembourg', ko: '룩셈부르크', zh: '卢森堡' }, flag: '🇱🇺', region: '🇪🇺 ヨーロッパ', lat: 49.8153, lon: 6.1296, zoom: 9 },
  CH: { names: { ja: 'スイス', en: 'Switzerland', ko: '스위스', zh: '瑞士' }, flag: '🇨🇭', region: '🇪🇺 ヨーロッパ', lat: 46.8182, lon: 8.2275, zoom: 7 },
  AT: { names: { ja: 'オーストリア', en: 'Austria', ko: '오스트리아', zh: '奥地利' }, flag: '🇦🇹', region: '🇪🇺 ヨーロッパ', lat: 47.5162, lon: 14.5501, zoom: 7 },
  PT: { names: { ja: 'ポルトガル', en: 'Portugal', ko: '포르투갈', zh: '葡萄牙' }, flag: '🇵🇹', region: '🇪🇺 ヨーロッパ', lat: 39.3999, lon: -8.2245, zoom: 6 },
  IE: { names: { ja: 'アイルランド', en: 'Ireland', ko: '아일랜드', zh: '爱尔兰' }, flag: '🇮🇪', region: '🇪🇺 ヨーロッパ', lat: 53.1424, lon: -7.6921, zoom: 6 },
  SE: { names: { ja: 'スウェーデン', en: 'Sweden', ko: '스웨덴', zh: '瑞典' }, flag: '🇸🇪', region: '🇪🇺 ヨーロッパ', lat: 60.1282, lon: 18.6435, zoom: 5 },
  NO: { names: { ja: 'ノルウェー', en: 'Norway', ko: '노르웨이', zh: '挪威' }, flag: '🇳🇴', region: '🇪🇺 ヨーロッパ', lat: 60.4720, lon: 8.4689, zoom: 5 },
  FI: { names: { ja: 'フィンランド', en: 'Finland', ko: '핀란드', zh: '芬兰' }, flag: '🇫🇮', region: '🇪🇺 ヨーロッパ', lat: 61.9241, lon: 25.7482, zoom: 5 },
  DK: { names: { ja: 'デンマーク', en: 'Denmark', ko: '덴마크', zh: '丹麦' }, flag: '🇩🇰', region: '🇪🇺 ヨーロッパ', lat: 56.2639, lon: 9.5018, zoom: 6 },
  IS: { names: { ja: 'アイスランド', en: 'Iceland', ko: '아이슬란드', zh: '冰岛' }, flag: '🇮🇸', region: '🇪🇺 ヨーロッパ', lat: 64.9631, lon: -19.0208, zoom: 6 },
  PL: { names: { ja: 'ポーランド', en: 'Poland', ko: '폴란드', zh: '波兰' }, flag: '🇵🇱', region: '🇪🇺 ヨーロッパ', lat: 51.9194, lon: 19.1451, zoom: 6 },
  CZ: { names: { ja: 'チェコ', en: 'Czechia', ko: '체코', zh: '捷克' }, flag: '🇨🇿', region: '🇪🇺 ヨーロッパ', lat: 49.8175, lon: 15.4730, zoom: 7 },
  SK: { names: { ja: 'スロバキア', en: 'Slovakia', ko: '슬로바키아', zh: '斯洛伐克' }, flag: '🇸🇰', region: '🇪🇺 ヨーロッパ', lat: 48.6690, lon: 19.6990, zoom: 7 },
  HU: { names: { ja: 'ハンガリー', en: 'Hungary', ko: '헝가리', zh: '匈牙利' }, flag: '🇭🇺', region: '🇪🇺 ヨーロッパ', lat: 47.1625, lon: 19.5033, zoom: 7 },
  RO: { names: { ja: 'ルーマニア', en: 'Romania', ko: '루마니아', zh: '罗马尼亚' }, flag: '🇷🇴', region: '🇪🇺 ヨーロッパ', lat: 45.9432, lon: 24.9668, zoom: 6 },
  BG: { names: { ja: 'ブルガリア', en: 'Bulgaria', ko: '불가리아', zh: '保加利亚' }, flag: '🇧🇬', region: '🇪🇺 ヨーロッパ', lat: 42.7339, lon: 25.4858, zoom: 7 },
  GR: { names: { ja: 'ギリシャ', en: 'Greece', ko: '그리스', zh: '希腊' }, flag: '🇬🇷', region: '🇪🇺 ヨーロッパ', lat: 39.0742, lon: 21.8243, zoom: 6 },
  HR: { names: { ja: 'クロアチア', en: 'Croatia', ko: '크로아티아', zh: '克罗地亚' }, flag: '🇭🇷', region: '🇪🇺 ヨーロッパ', lat: 45.1000, lon: 15.2000, zoom: 7 },
  SI: { names: { ja: 'スロベニア', en: 'Slovenia', ko: '슬로베니아', zh: '斯洛文尼亚' }, flag: '🇸🇮', region: '🇪🇺 ヨーロッパ', lat: 46.1512, lon: 14.9955, zoom: 8 },
  RS: { names: { ja: 'セルビア', en: 'Serbia', ko: '세르비아', zh: '塞尔维亚' }, flag: '🇷🇸', region: '🇪🇺 ヨーロッパ', lat: 44.0165, lon: 21.0059, zoom: 7 },
  BA: { names: { ja: 'ボスニア・ヘルツェゴビナ', en: 'Bosnia and Herzegovina', ko: '보스니아 헤르체고비나', zh: '波黑' }, flag: '🇧🇦', region: '🇪🇺 ヨーロッパ', lat: 43.9159, lon: 17.6791, zoom: 7 },
  ME: { names: { ja: 'モンテネグロ', en: 'Montenegro', ko: '몬테네그로', zh: '黑山' }, flag: '🇲🇪', region: '🇪🇺 ヨーロッパ', lat: 42.7087, lon: 19.3744, zoom: 8 },
  MK: { names: { ja: '北マケドニア', en: 'North Macedonia', ko: '북마케도니아', zh: '北马其顿' }, flag: '🇲🇰', region: '🇪🇺 ヨーロッパ', lat: 41.6086, lon: 21.7453, zoom: 8 },
  AL: { names: { ja: 'アルバニア', en: 'Albania', ko: '알바니아', zh: '阿尔巴尼亚' }, flag: '🇦🇱', region: '🇪🇺 ヨーロッパ', lat: 41.1533, lon: 20.1683, zoom: 7 },
  EE: { names: { ja: 'エストニア', en: 'Estonia', ko: '에스토니아', zh: '爱沙尼亚' }, flag: '🇪🇪', region: '🇪🇺 ヨーロッパ', lat: 58.5953, lon: 25.0136, zoom: 7 },
  LV: { names: { ja: 'ラトビア', en: 'Latvia', ko: '라트비아', zh: '拉脱维亚' }, flag: '🇱🇻', region: '🇪🇺 ヨーロッパ', lat: 56.8796, lon: 24.6032, zoom: 7 },
  LT: { names: { ja: 'リトアニア', en: 'Lithuania', ko: '리투아니아', zh: '立陶宛' }, flag: '🇱🇹', region: '🇪🇺 ヨーロッパ', lat: 55.1694, lon: 23.8813, zoom: 7 },
  UA: { names: { ja: 'ウクライナ', en: 'Ukraine', ko: '우크라이나', zh: '乌克兰' }, flag: '🇺🇦', region: '🇪🇺 ヨーロッパ', lat: 48.3794, lon: 31.1656, zoom: 5 },
  BY: { names: { ja: 'ベラルーシ', en: 'Belarus', ko: '벨라루스', zh: '白俄罗斯' }, flag: '🇧🇾', region: '🇪🇺 ヨーロッパ', lat: 53.7098, lon: 27.9534, zoom: 6 },
  MD: { names: { ja: 'モルドバ', en: 'Moldova', ko: '몰도바', zh: '摩尔多瓦' }, flag: '🇲🇩', region: '🇪🇺 ヨーロッパ', lat: 47.4116, lon: 28.3699, zoom: 7 },
  RU: { names: { ja: 'ロシア', en: 'Russia', ko: '러시아', zh: '俄罗斯' }, flag: '🇷🇺', region: '🇪🇺 ヨーロッパ', lat: 61.5240, lon: 105.3188, zoom: 3 },
  CY: { names: { ja: 'キプロス', en: 'Cyprus', ko: '키프로스', zh: '塞浦路斯' }, flag: '🇨🇾', region: '🇪🇺 ヨーロッパ', lat: 35.1264, lon: 33.4299, zoom: 8 },
  MT: { names: { ja: 'マルタ', en: 'Malta', ko: '몰타', zh: '马耳他' }, flag: '🇲🇹', region: '🇪🇺 ヨーロッパ', lat: 35.9375, lon: 14.3754, zoom: 11 },
  MC: { names: { ja: 'モナコ', en: 'Monaco', ko: '모나코', zh: '摩纳哥' }, flag: '🇲🇨', region: '🇪🇺 ヨーロッパ', lat: 43.7384, lon: 7.4246, zoom: 13 },
  SM: { names: { ja: 'サンマリノ', en: 'San Marino', ko: '산마리노', zh: '圣马力诺' }, flag: '🇸🇲', region: '🇪🇺 ヨーロッパ', lat: 43.9424, lon: 12.4578, zoom: 12 },
  VA: { names: { ja: 'バチカン市国', en: 'Vatican City', ko: '바티칸 시국', zh: '梵蒂冈' }, flag: '🇻🇦', region: '🇪🇺 ヨーロッパ', lat: 41.9029, lon: 12.4534, zoom: 14 },
  AD: { names: { ja: 'アンドラ', en: 'Andorra', ko: '안도라', zh: '安道尔' }, flag: '🇦🇩', region: '🇪🇺 ヨーロッパ', lat: 42.5063, lon: 1.5218, zoom: 10 },
  LI: { names: { ja: 'リヒテンシュタイン', en: 'Liechtenstein', ko: '리히텐슈タ인', zh: '列支敦士登' }, flag: '🇱🇮', region: '🇪🇺 ヨーロッパ', lat: 47.1660, lon: 9.5554, zoom: 11 },
  US: { names: { ja: 'アメリカ', en: 'United States', ko: '미국', zh: '美国' }, flag: '🇺🇸', region: '🗽 北米・中米', lat: 37.0902, lon: -95.7129, zoom: 4 },
  CA: { names: { ja: 'カナダ', en: 'Canada', ko: '캐나다', zh: '加拿大' }, flag: '🇨🇦', region: '🗽 北米・中米', lat: 56.1304, lon: -106.3468, zoom: 3 },
  MX: { names: { ja: 'メキシコ', en: 'Mexico', ko: '멕시코', zh: '墨西哥' }, flag: '🇲🇽', region: '🗽 北米・中米', lat: 23.6345, lon: -102.5528, zoom: 5 },
  GT: { names: { ja: 'グアテマラ', en: 'Guatemala', ko: '과테말라', zh: '危地马拉' }, flag: '🇬🇹', region: '🗽 北米・中米', lat: 15.7835, lon: -90.2308, zoom: 7 },
  BZ: { names: { ja: 'ベリーズ', en: 'Belize', ko: '벨리즈', zh: '伯利兹' }, flag: '🇧🇿', region: '🗽 北米・中米', lat: 17.1899, lon: -88.4976, zoom: 8 },
  SV: { names: { ja: 'エルサルバドル', en: 'El Salvador', ko: '엘살바도르', zh: '萨尔瓦多' }, flag: '🇸🇻', region: '🗽 北米・中米', lat: 13.7942, lon: -88.8965, zoom: 8 },
  HN: { names: { ja: 'ホンジュラス', en: 'Honduras', ko: '온두라스', zh: '洪都拉斯' }, flag: '🇭🇳', region: '🗽 北米・中米', lat: 15.2000, lon: -86.2419, zoom: 7 },
  NI: { names: { ja: 'ニカラグア', en: 'Nicaragua', ko: '니카라과', zh: '尼加拉瓜' }, flag: '🇳🇮', region: '🗽 北米・中米', lat: 12.8654, lon: -85.2072, zoom: 7 },
  CR: { names: { ja: 'コスタリカ', en: 'Costa Rica', ko: '코스타리카', zh: '哥斯达黎加' }, flag: '🇨🇷', region: '🗽 北米・中米', lat: 9.7489, lon: -83.7534, zoom: 7 },
  PA: { names: { ja: 'パナマ', en: 'Panama', ko: '파나마', zh: '巴拿马' }, flag: '🇵🇦', region: '🗽 北米・中米', lat: 8.5380, lon: -80.7821, zoom: 7 },
  CU: { names: { ja: 'キューバ', en: 'Cuba', ko: '쿠바', zh: '古巴' }, flag: '🇨🇺', region: '🗽 北米・中米', lat: 21.5218, lon: -77.7812, zoom: 6 },
  JM: { names: { ja: 'ジャマイカ', en: 'Jamaica', ko: '자메이카', zh: '牙买加' }, flag: '🇯🇲', region: '🗽 北米・中米', lat: 18.1096, lon: -77.2975, zoom: 8 },
  HT: { names: { ja: 'ハイチ', en: 'Haiti', ko: '아이티', zh: '海地' }, flag: '🇭🇹', region: '🗽 北米・中米', lat: 18.9712, lon: -72.2852, zoom: 8 },
  DO: { names: { ja: 'ドミニカ共和国', en: 'Dominican Republic', ko: '도미니카 공화국', zh: '多米尼加' }, flag: '🇩🇴', region: '🗽 北米・中米', lat: 18.7357, lon: -70.1627, zoom: 8 },
  BS: { names: { ja: 'バハマ', en: 'Bahamas', ko: '바하마', zh: '巴哈马' }, flag: '🇧🇸', region: '🗽 北米・中米', lat: 25.0343, lon: -77.3963, zoom: 7 },
  BB: { names: { ja: 'バルバドス', en: 'Barbados', ko: '바베이도스', zh: '巴巴多斯' }, flag: '🇧🇧', region: '🗽 北米・中米', lat: 13.1939, lon: -59.5432, zoom: 10 },
  TT: { names: { ja: 'トリニダード・トバゴ', en: 'Trinidad and Tobago', ko: '트리니다드 토바고', zh: '特立尼达和多巴哥' }, flag: '🇹🇹', region: '🗽 北米・中米', lat: 10.6918, lon: -61.2225, zoom: 9 },
  AG: { names: { ja: 'アンティグア・バーブーダ', en: 'Antigua and Barbuda', ko: '앤티가 바부다', zh: '安提瓜和巴布达' }, flag: '🇦🇬', region: '🗽 北米・中米', lat: 17.0608, lon: -61.7964, zoom: 10 },
  DM: { names: { ja: 'ドミニカ国', en: 'Dominica', ko: '도미니카 연방', zh: '多米尼克' }, flag: '🇩🇲', region: '🗽 北米・中米', lat: 15.4150, lon: -61.3710, zoom: 10 },
  GD: { names: { ja: 'グレナダ', en: 'Grenada', ko: '그레나다', zh: '格林纳达' }, flag: '🇬🇩', region: '🗽 北米・中米', lat: 12.1165, lon: -61.6790, zoom: 10 },
  KN: { names: { ja: 'セントクリストファー・ネイビス', en: 'Saint Kitts and Nevis', ko: '세인트키츠 네비스', zh: '圣基茨和尼维斯' }, flag: '🇰🇳', region: '🗽 北米・中米', lat: 17.3578, lon: -62.7830, zoom: 10 },
  LC: { names: { ja: 'セントルシア', en: 'Saint Lucia', ko: '세인트루시아', zh: '圣卢西亚' }, flag: '🇱🇨', region: '🗽 北米・中米', lat: 13.9094, lon: -60.9789, zoom: 10 },
  VC: { names: { ja: 'セントビンセント・グレナディーン', en: 'Saint Vincent and the Grenadines', ko: '세인트빈센트 그레나딘', zh: '圣文森特和格林纳丁斯' }, flag: '🇻🇨', region: '🗽 北米・中米', lat: 12.9843, lon: -61.2872, zoom: 10 },
  BR: { names: { ja: 'ブラジル', en: 'Brazil', ko: '브라질', zh: '巴西' }, flag: '🇧🇷', region: '💃 南米', lat: -14.2350, lon: -51.9253, zoom: 4 },
  AR: { names: { ja: 'アルゼンチン', en: 'Argentina', ko: '아르헨티나', zh: '阿根廷' }, flag: '🇦🇷', region: '💃 南米', lat: -38.4161, lon: -63.6167, zoom: 4 },
  CL: { names: { ja: 'チリ', en: 'Chile', ko: '칠레', zh: '智利' }, flag: '🇨🇱', region: '💃 南米', lat: -35.6751, lon: -71.5430, zoom: 4 },
  PE: { names: { ja: 'ペルー', en: 'Peru', ko: '페루', zh: '秘鲁' }, flag: '🇵🇪', region: '💃 南米', lat: -9.1900, lon: -75.0152, zoom: 5 },
  CO: { names: { ja: 'コロンビア', en: 'Colombia', ko: '콜롬비아', zh: '哥伦比亚' }, flag: '🇨🇴', region: '💃 南米', lat: 4.5709, lon: -74.2973, zoom: 5 },
  VE: { names: { ja: 'ベネズエラ', en: 'Venezuela', ko: '베네수엘라', zh: '委内瑞拉' }, flag: '🇻🇪', region: '💃 南米', lat: 6.4238, lon: -66.5897, zoom: 5 },
  EC: { names: { ja: 'エクアドル', en: 'Ecuador', ko: '에콰도르', zh: '厄瓜多尔' }, flag: '🇪🇨', region: '💃 南米', lat: -1.8312, lon: -78.1834, zoom: 6 },
  BO: { names: { ja: 'ボリビア', en: 'Bolivia', ko: '볼리비아', zh: '玻利维亚' }, flag: '🇧🇴', region: '💃 南米', lat: -16.2902, lon: -63.5887, zoom: 5 },
  PY: { names: { ja: 'パラグアイ', en: 'Paraguay', ko: '파라과이', zh: '巴拉圭' }, flag: '🇵🇾', region: '💃 南米', lat: -23.4425, lon: -58.4438, zoom: 6 },
  UY: { names: { ja: 'ウルグアイ', en: 'Uruguay', ko: '우루과이', zh: '乌拉圭' }, flag: '🇺🇾', region: '💃 南米', lat: -32.5228, lon: -55.7658, zoom: 6 },
  GY: { names: { ja: 'ガイアナ', en: 'Guyana', ko: '가이아나', zh: '圭亚那' }, flag: '🇬🇾', region: '💃 南米', lat: 4.8604, lon: -58.9302, zoom: 6 },
  SR: { names: { ja: 'スリナム', en: 'Suriname', ko: '수리남', zh: '苏里南' }, flag: '🇸🇷', region: '💃 南米', lat: 3.9193, lon: -56.0278, zoom: 7 },
  AU: { names: { ja: 'オーストラリア', en: 'Australia', ko: '호주', zh: '澳大利亚' }, flag: '🇦🇺', region: '🦘 オセアニア', lat: -25.2744, lon: 133.7751, zoom: 4 },
  NZ: { names: { ja: 'ニュージーランド', en: 'New Zealand', ko: '뉴질랜드', zh: '新西兰' }, flag: '🇳🇿', region: '🦘 オセアニア', lat: -40.9006, lon: 174.8860, zoom: 5 },
  FJ: { names: { ja: 'フィジー', en: 'Fiji', ko: '피지', zh: '斐济' }, flag: '🇫🇯', region: '🦘 オセアニア', lat: -17.7134, lon: 178.0650, zoom: 7 },
  PG: { names: { ja: 'パプアニューギニア', en: 'Papua New Guinea', ko: '파푸아뉴기니', zh: '巴布亚新几内亚' }, flag: '🇵🇬', region: '🦘 オセアニア', lat: -6.3150, lon: 143.9555, zoom: 6 },
  PW: { names: { ja: 'パラオ', en: 'Palau', ko: '팔라우', zh: '帕劳' }, flag: '🇵🇼', region: '🦘 オセアニア', lat: 7.5150, lon: 134.5825, zoom: 9 },
  FM: { names: { ja: 'ミクロネシア連邦', en: 'Micronesia', ko: '미크로네시아', zh: '密克罗尼西亚' }, flag: '🇫🇲', region: '🦘 オセアニア', lat: 7.4256, lon: 150.5508, zoom: 7 },
  MH: { names: { ja: 'マーシャル諸島', en: 'Marshall Islands', ko: '마셜 제도', zh: '马绍尔群岛' }, flag: '🇲🇭', region: '🦘 オセアニア', lat: 7.1315, lon: 171.1845, zoom: 7 },
  WS: { names: { ja: 'サモア', en: 'Samoa', ko: '사모아', zh: '萨摩亚' }, flag: '🇼🇸', region: '🦘 オセアニア', lat: -13.7590, lon: -172.1046, zoom: 9 },
  TO: { names: { ja: 'トンガ', en: 'Tonga', ko: '통가', zh: '汤加' }, flag: '🇹🇴', region: '🦘 オセアニア', lat: -21.1790, lon: -175.1982, zoom: 8 },
  VU: { names: { ja: 'バヌアツ', en: 'Vanuatu', ko: '바누아투', zh: '瓦努阿图' }, flag: '🇻🇺', region: '🦘 オセアニア', lat: -15.3767, lon: 166.9592, zoom: 7 },
  SB: { names: { ja: 'ソロモン諸島', en: 'Solomon Islands', ko: '솔로몬 제도', zh: '所罗门群岛' }, flag: '🇸🇧', region: '🦘 オセアニア', lat: -9.6457, lon: 160.1562, zoom: 7 },
  KI: { names: { ja: 'キリバス', en: 'Kiribati', ko: '키리바시', zh: '基里巴斯' }, flag: '🇰🇮', region: '🦘 オセアニア', lat: -3.3704, lon: -168.7340, zoom: 6 },
  NR: { names: { ja: 'ナウル', en: 'Nauru', ko: '나우루', zh: '瑙鲁' }, flag: '🇳🇷', region: '🦘 オセアニア', lat: -0.5228, lon: 166.9315, zoom: 12 },
  TV: { names: { ja: 'ツバル', en: 'Tuvalu', ko: '투발루', zh: '图瓦卢' }, flag: '🇹🇻', region: '🦘 オセアニア', lat: -7.1095, lon: 177.6493, zoom: 9 },
  EG: { names: { ja: 'エジプト', en: 'Egypt', ko: '이집트', zh: '埃及' }, flag: '🇪🇬', region: '🌍 アフリカ', lat: 26.8206, lon: 30.8025, zoom: 5 },
  MA: { names: { ja: 'モロッコ', en: 'Morocco', ko: '모로코', zh: '摩洛哥' }, flag: '🇲🇦', region: '🌍 アフリカ', lat: 31.7917, lon: -7.0926, zoom: 6 },
  TN: { names: { ja: 'チュニジア', en: 'Tunisia', ko: '튀니지', zh: '突尼斯' }, flag: '🇹🇳', region: '🌍 アフリカ', lat: 33.8869, lon: 9.5375, zoom: 6 },
  DZ: { names: { ja: 'アルジェリア', en: 'Algeria', ko: '알제리', zh: '阿尔及利亚' }, flag: '🇩🇿', region: '🌍 アフリカ', lat: 28.0339, lon: 1.6596, zoom: 5 },
  LY: { names: { ja: 'リビア', en: 'Libya', ko: '리비아', zh: '利比亚' }, flag: '🇱🇾', region: '🌍 アフリカ', lat: 26.3351, lon: 17.2283, zoom: 5 },
  ZA: { names: { ja: '南アフリカ', en: 'South Africa', ko: '남아프리카 공화국', zh: '南非' }, flag: '🇿🇦', region: '🌍 アフリカ', lat: -30.5595, lon: 22.9375, zoom: 5 },
  KE: { names: { ja: 'ケニア', en: 'Kenya', ko: '케냐', zh: '肯尼亚' }, flag: '🇰🇪', region: '🌍 アフリカ', lat: -0.0236, lon: 37.9062, zoom: 6 },
  TZ: { names: { ja: 'タンザニア', en: 'Tanzania', ko: '탄자니아', zh: '坦桑尼亚' }, flag: '🇹🇿', region: '🌍 アフリカ', lat: -6.3690, lon: 34.8888, zoom: 6 },
  ET: { names: { ja: 'エチオピア', en: 'Ethiopia', ko: '에티오피아', zh: '埃塞俄比亚' }, flag: '🇪🇹', region: '🌍 アフリカ', lat: 9.1450, lon: 40.4897, zoom: 6 },
  NG: { names: { ja: 'ナイジェリア', en: 'Nigeria', ko: '나이지리아', zh: '尼日利亚' }, flag: '🇳🇬', region: '🌍 アフリカ', lat: 9.0820, lon: 8.6753, zoom: 6 },
  GH: { names: { ja: 'ガーナ', en: 'Ghana', ko: '가나', zh: '加纳' }, flag: '🇬🇭', region: '🌍 アフリカ', lat: 7.9465, lon: -1.0232, zoom: 6 },
  CI: { names: { ja: 'コートジボワール', en: "Cote d'Ivoire", ko: '코트디부아르', zh: '科特迪瓦' }, flag: '🇨🇮', region: '🌍 アフリカ', lat: 7.5400, lon: -5.5471, zoom: 6 },
  SN: { names: { ja: 'セネガル', en: 'Senegal', ko: '세네갈', zh: '塞内加尔' }, flag: '🇸🇳', region: '🌍 アフリカ', lat: 14.4974, lon: -14.4524, zoom: 7 },
  NA: { names: { ja: 'ナミビア', en: 'Namibia', ko: '나미비아', zh: '纳米比亚' }, flag: '🇳🇦', region: '🌍 アフリカ', lat: -22.9576, lon: 18.4904, zoom: 5 },
  BW: { names: { ja: 'ボツワナ', en: 'Botswana', ko: '보츠와나', zh: '博茨瓦纳' }, flag: '🇧🇼', region: '🌍 アフリカ', lat: -22.3285, lon: 24.6849, zoom: 6 },
  ZW: { names: { ja: 'ジンバブエ', en: 'Zimbabwe', ko: '짐바브웨', zh: '津巴布韦' }, flag: '🇿🇼', region: '🌍 アフリカ', lat: -19.0154, lon: 29.1549, zoom: 6 },
  ZM: { names: { ja: 'ザンビア', en: 'Zambia', ko: '잠비아', zh: '赞比亚' }, flag: '🇿🇲', region: '🌍 アフリカ', lat: -13.1339, lon: 27.8493, zoom: 6 },
  UG: { names: { ja: 'ウガンダ', en: 'Uganda', ko: '우간다', zh: '乌干达' }, flag: '🇺🇬', region: '🌍 アフリカ', lat: 1.3733, lon: 32.2903, zoom: 7 },
  RW: { names: { ja: 'ルワンダ', en: 'Rwanda', ko: '르완다', zh: '卢旺达' }, flag: '🇷🇼', region: '🌍 アフリカ', lat: -1.9403, lon: 29.8739, zoom: 8 },
  MG: { names: { ja: 'マダガスカル', en: 'Madagascar', ko: '마다가스카르', zh: '马达加斯加' }, flag: '🇲🇬', region: '🌍 アフリカ', lat: -18.7669, lon: 46.8691, zoom: 5 },
  MU: { names: { ja: 'モーリシャス', en: 'Mauritius', ko: '모리셔스', zh: '毛里求斯' }, flag: '🇲🇺', region: '🌍 アフリカ', lat: -20.3484, lon: 57.5522, zoom: 9 },
  SC: { names: { ja: 'セーシェル', en: 'Seychelles', ko: '세이셸', zh: '塞舌尔' }, flag: '🇸🇨', region: '🌍 アフリカ', lat: -4.6796, lon: 55.4920, zoom: 9 },
  AO: { names: { ja: 'アンゴラ', en: 'Angola', ko: '앙골라', zh: '安哥拉' }, flag: '🇦🇴', region: '🌍 アフリカ', lat: -11.2027, lon: 17.8739, zoom: 5 },
  BJ: { names: { ja: 'ベナン', en: 'Benin', ko: '베냉', zh: '贝宁' }, flag: '🇧🇯', region: '🌍 アフリカ', lat: 9.3077, lon: 2.3158, zoom: 7 },
  BF: { names: { ja: 'ブルキナファソ', en: 'Burkina Faso', ko: '부르키나파소', zh: '布基纳法索' }, flag: '🇧🇫', region: '🌍 アフリカ', lat: 12.2383, lon: -1.5616, zoom: 6 },
  BI: { names: { ja: 'ブルンジ', en: 'Burundi', ko: '부룬디', zh: '布隆迪' }, flag: '🇧🇮', region: '🌍 アフリカ', lat: -3.3731, lon: 29.9189, zoom: 8 },
  CV: { names: { ja: 'カーボベルデ', en: 'Cabo Verde', ko: '카보베르데', zh: '佛得角' }, flag: '🇨🇻', region: '🌍 アフリカ', lat: 16.5388, lon: -23.0418, zoom: 8 },
  CM: { names: { ja: 'カメルーン', en: 'Cameroon', ko: '카메룬', zh: '喀麦隆' }, flag: '🇨🇲', region: '🌍 アフリカ', lat: 7.3697, lon: 12.3547, zoom: 6 },
  CF: { names: { ja: '中央アフリカ', en: 'Central African Republic', ko: '중앙아프리카 공화국', zh: '中非' }, flag: '🇨🇫', region: '🌍 アフリカ', lat: 6.6111, lon: 20.9394, zoom: 6 },
  TD: { names: { ja: 'チャド', en: 'Chad', ko: '차드', zh: '乍得' }, flag: '🇹🇩', region: '🌍 アフリカ', lat: 15.4542, lon: 18.7322, zoom: 5 },
  KM: { names: { ja: 'コモロ', en: 'Comoros', ko: '코모로', zh: '科摩罗' }, flag: '🇰🇲', region: '🌍 アフリカ', lat: -11.6455, lon: 43.3333, zoom: 9 },
  CG: { names: { ja: 'コンゴ共和国', en: 'Republic of the Congo', ko: '콩고 공화국', zh: '刚果（布）' }, flag: '🇨🇬', region: '🌍 アフリカ', lat: -0.2280, lon: 15.8277, zoom: 6 },
  CD: { names: { ja: 'コンゴ民主共和国', en: 'DR Congo', ko: '콩고 민주 공화국', zh: '刚果（金）' }, flag: '🇨🇩', region: '🌍 アフリカ', lat: -4.0383, lon: 21.7587, zoom: 5 },
  DJ: { names: { ja: 'ジブチ', en: 'Djibouti', ko: '지부티', zh: '吉布提' }, flag: '🇩🇯', region: '🌍 アフリカ', lat: 11.8251, lon: 42.5903, zoom: 8 },
  GQ: { names: { ja: '赤道ギニア', en: 'Equatorial Guinea', ko: '적도 기니', zh: '赤道几内亚' }, flag: '🇬🇶', region: '🌍 アフリカ', lat: 1.6508, lon: 10.2679, zoom: 8 },
  ER: { names: { ja: 'エリトリア', en: 'Eritrea', ko: '에리트레아', zh: '厄立特里亚' }, flag: '🇪🇷', region: '🌍 アフリカ', lat: 15.1794, lon: 39.7823, zoom: 6 },
  SZ: { names: { ja: 'エスワティニ', en: 'Eswatini', ko: '에스와티니', zh: '斯威士兰' }, flag: '🇸🇿', region: '🌍 アフリカ', lat: -26.5225, lon: 31.4659, zoom: 8 },
  GA: { names: { ja: 'ガボン', en: 'Gabon', ko: '가봉', zh: '加蓬' }, flag: '🇬🇦', region: '🌍 アフリカ', lat: -0.8037, lon: 11.6094, zoom: 7 },
  GM: { names: { ja: 'ガンビア', en: 'Gambia', ko: '감비아', zh: '冈比亚' }, flag: '🇬🇲', region: '🌍 アフリカ', lat: 13.4432, lon: -15.3101, zoom: 8 },
  GN: { names: { ja: 'ギニア', en: 'Guinea', ko: '기니', zh: '几内亚' }, flag: '🇬🇳', region: '🌍 アフリカ', lat: 9.9456, lon: -9.6966, zoom: 6 },
  GW: { names: { ja: 'ギニアビサウ', en: 'Guinea-Bissau', ko: '기니비사우', zh: '几内亚比绍' }, flag: '🇬🇼', region: '🌍 アフリカ', lat: 11.8037, lon: -15.1804, zoom: 8 },
  LS: { names: { ja: 'レソト', en: 'Lesotho', ko: '레소토', zh: '莱索托' }, flag: '🇱🇸', region: '🌍 アフリカ', lat: -29.6100, lon: 28.2336, zoom: 8 },
  LR: { names: { ja: 'リベリア', en: 'Liberia', ko: '라이베리아', zh: '利比里亚' }, flag: '🇱🇷', region: '🌍 アフリカ', lat: 6.4281, lon: -9.4295, zoom: 7 },
  MW: { names: { ja: 'マラウイ', en: 'Malawi', ko: '말라위', zh: '马拉维' }, flag: '🇲🇼', region: '🌍 アフリカ', lat: -13.2543, lon: 34.3015, zoom: 6 },
  ML: { names: { ja: 'マリ', en: 'Mali', ko: '말리', zh: '马里' }, flag: '🇲🇱', region: '🌍 アフリカ', lat: 17.5707, lon: -3.9962, zoom: 5 },
  MR: { names: { ja: 'モーリタニア', en: 'Mauritania', ko: '모리타니', zh: '毛里塔尼亚' }, flag: '🇲🇷', region: '🌍 アフリカ', lat: 21.0079, lon: -10.9408, zoom: 5 },
  MZ: { names: { ja: 'モザンビーク', en: 'Mozambique', ko: '모잠비크', zh: '莫桑比克' }, flag: '🇲🇿', region: '🌍 アフリカ', lat: -18.6657, lon: 35.5296, zoom: 5 },
  NE: { names: { ja: 'ニジェール', en: 'Niger', ko: '니제르', zh: '尼日尔' }, flag: '🇳🇪', region: '🌍 アフリカ', lat: 17.6078, lon: 8.0817, zoom: 5 },
  ST: { names: { ja: 'サントメ・プリンシペ', en: 'Sao Tome and Principe', ko: '상투메 프린시페', zh: '圣多美和普林西比' }, flag: '🇸🇹', region: '🌍 アフリカ', lat: 0.1864, lon: 6.6131, zoom: 9 },
  SL: { names: { ja: 'シエラレオネ', en: 'Sierra Leone', ko: '시에라리온', zh: '塞拉利昂' }, flag: '🇸🇱', region: '🌍 アフリカ', lat: 8.4606, lon: -11.7799, zoom: 7 },
  SO: { names: { ja: 'ソマリア', en: 'Somalia', ko: '소말리아', zh: '索马里' }, flag: '🇸🇴', region: '🌍 アフリカ', lat: 5.1521, lon: 46.1996, zoom: 5 },
  SS: { names: { ja: '南スーダン', en: 'South Sudan', ko: '남수단', zh: '南苏丹' }, flag: '🇸🇸', region: '🌍 アフリカ', lat: 6.8770, lon: 31.3070, zoom: 6 },
  SD: { names: { ja: 'スーダン', en: 'Sudan', ko: '수단', zh: '苏丹' }, flag: '🇸🇩', region: '🌍 アフリカ', lat: 12.8628, lon: 30.2176, zoom: 5 },
  TG: { names: { ja: 'トーゴ', en: 'Togo', ko: '토고', zh: '多哥' }, flag: '🇹🇬', region: '🌍 アフリカ', lat: 8.6195, lon: 0.8248, zoom: 7 },
};

const INITIAL_SPOTS: Spot[] = [
  {
    id: 'spot-tokyo-1',
    userId: 'user-official',
    userName: 'wap 公式',
    userHandle: 'wap_official',
    userBadge: '👑 公式ガイド',
    userAvatar: '',
    isOfficial: true,
    isFeatured: true,
    viewsCount: 1250,
    savedCount: 430,
    title: '渋谷スクランブル交差点＆SHIBUYA SKY',
    description: 'wap公式がおすすめする東京の代表的スポット✨ #東京 #公式スポット #イルミネーション',
    fileName: 'shibuya.jpg',
    fileUrl: OFFICIAL_SHIBUYA_IMAGE_URL,
    thumbUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=300&h=300&auto=format&fit=crop',
    fileType: 'image',
    mediaList: [
      { fileUrl: OFFICIAL_SHIBUYA_IMAGE_URL, thumbUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=300&h=300&auto=format&fit=crop', fileType: 'image', fileName: 'shibuya.jpg', createdAt: '2026/08/12' }
    ],
    lat: 35.6595,
    lon: 139.7005,
    countryCode: 'JP',
    cityName: '東京',
    category: 'view',
    scopes: ['world', 'friends', 'my'],
    hasParking: false,
    isPetFriendly: false,
    tags: ['東京', '公式スポット', 'イルミネーション'],
    seasonalTags: ['イルミネーション'],
    season: 'winter',
    comments: [],
    reportCount: 0,
    createdAt: '2026/08/12',
  },
];

const ALL_MODES: { cat: ViewCategory; emoji: string; labelKey: string }[] = [
  { cat: 'view', emoji: '🏔️', labelKey: 'view' },
  { cat: 'gourmet', emoji: '🍔', labelKey: 'gourmet' },
  { cat: 'rain', emoji: '🌧️', labelKey: 'rain' },
  { cat: 'cafe', emoji: '☕', labelKey: 'cafe' },
  { cat: 'onsen', emoji: '♨️', labelKey: 'onsen' },
  { cat: 'shopping', emoji: '🛍️', labelKey: 'shopping' },
  { cat: 'cottage_villa', emoji: '🏡', labelKey: 'cottage_villa' },
  { cat: 'sauna', emoji: '🧖', labelKey: 'sauna' },
  { cat: 'inn', emoji: '🏠', labelKey: 'inn' },
];

function getLeafletTileConfig(theme: MapThemeType): { url: string; filterCss: string } {
  const osmUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  if (theme === 'dark') {
    return {
      url: osmUrl,
      filterCss: 'invert(0.92) hue-rotate(180deg) brightness(0.92) contrast(1.04) saturate(0.75)',
    };
  }
  if (theme === 'pastel') {
    return {
      url: osmUrl,
      filterCss: 'sepia(0.22) saturate(1.15) brightness(1.01) contrast(0.96)',
    };
  }
  return {
    url: osmUrl,
    filterCss: 'saturate(0.95) brightness(1.01) contrast(0.95)',
  };
}

function getLocalizedLabelText(names: Record<string, string>, langCode: string): string {
  return names[langCode] || names.en || names.ja || Object.values(names)[0] || '';
}

function getMapContainerBgColor(theme: MapThemeType): string {
  if (theme === 'dark') return '#0f172a';
  if (theme === 'pastel') return '#fef9c3';
  return '#ffffff';
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#([^\s#]+)/g);
  return matches ? matches.map((tag) => tag.replace('#', '')) : [];
}

function convertDMSToDD(dms: number[], ref: string): number {
  if (!dms || dms.length < 3) return 0;
  let dd = dms[0] + dms[1] / 60 + dms[2] / 3600;
  if (ref === 'S' || ref === 'W') dd *= -1;
  return dd;
}

function generateVideoThumbnail(file: File, fallbackTitle = 'VIDEO'): Promise<string> {
  return new Promise((resolve) => {
    const placeholder = createCustomSpotPlaceholder(fallbackTitle, true);
    try {
      const video = document.createElement('video');
      video.preload = 'auto';
      const objectUrl = URL.createObjectURL(file);
      video.src = objectUrl;
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      const finish = (resultUrl: string) => {
        if (settled) return;
        settled = true;
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
          URL.revokeObjectURL(objectUrl);
        } catch {}
        resolve(resultUrl || placeholder);
      };

      const captureFrame = () => {
        try {
          const vw = video.videoWidth || 320;
          const vh = video.videoHeight || 240;
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = Math.max(180, Math.round((320 * vh) / vw));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUri = canvas.toDataURL('image/jpeg', 0.85);
            if (dataUri && dataUri.length > 200) {
              finish(dataUri);
              return;
            }
          }
        } catch {}
      };

      video.onloadedmetadata = () => {
        const targetTime = video.duration && isFinite(video.duration)
          ? Math.min(0.8, Math.max(0.1, video.duration * 0.15))
          : 0.3;
        try {
          video.currentTime = targetTime;
        } catch {
          captureFrame();
        }
      };

      video.onseeked = () => {
        setTimeout(() => {
          captureFrame();
          if (!settled) finish(placeholder);
        }, 120);
      };

      video.onloadeddata = () => {
        setTimeout(() => {
          if (!settled) captureFrame();
        }, 250);
      };

      video.onerror = () => finish(placeholder);
      setTimeout(() => finish(placeholder), 3500);
    } catch {
      resolve(placeholder);
    }
  });
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function spotToSupabaseRow(spot: Spot) {
  return {
    id: spot.id,
    user_id: spot.userId,
    user_name: spot.userName,
    user_avatar: spot.userAvatar || '',
    is_official: Boolean(spot.isOfficial),
    is_featured: Boolean(spot.isFeatured),
    is_first_explorer: Boolean(spot.isFirstExplorer),
    views_count: Number(spot.viewsCount || 1),
    saved_count: Number(spot.savedCount || 0),
    title: spot.title,
    description: spot.description || '',
    file_name: spot.fileName || '',
    file_url: spot.fileUrl,
    thumb_url: spot.thumbUrl || spot.fileUrl,
    file_type: spot.fileType,
    media_list: spot.mediaList || [],
    lat: Number(spot.lat),
    lon: Number(spot.lon),
    country_code: spot.countryCode || 'JP',
    city_name: spot.cityName || '',
    category: spot.category || 'view',
    scopes: spot.scopes || ['world', 'friends', 'my'],
    has_parking: Boolean(spot.hasParking),
    is_pet_friendly: Boolean(spot.isPetFriendly),
    tags: spot.tags || [],
    seasonal_tags: spot.seasonalTags || [],
    season: spot.season || null,
    comments: spot.comments || [],
    report_count: Number(spot.reportCount || 0),
  };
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
        preload="auto"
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
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMute();
        }}
        title={isMuted ? '音声をオンにする' : 'ミュートにする'}
        style={{
          position: 'absolute',
          top: '14px',
          right: '64px',
          zIndex: 20,
          background: 'rgba(15,23,42,0.72)',
          color: '#ffffff',
          border: '1px solid rgba(255,255,255,0.3)',
          borderRadius: '20px',
          padding: '6px 12px',
          fontSize: '12px',
          fontWeight: 'bold',
          cursor: 'pointer',
          backdropFilter: 'blur(6px)',
          touchAction: 'manipulation',
        }}
      >
        {isMuted ? '🔇 消音中' : '🔊 音声ON'}
      </button>
    </div>
  );
};

// ==========================================
// 3. Leaflet コンポーネント
// ==========================================
const LeafletMapComponent = ({
  spots,
  center,
  zoom,
  targetCenter,
  targetZoom,
  theme,
  userLang = 'ja',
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
  const onMapReadyRef = useRef(onMapReady);
  const onMoveEndRef = useRef(onMoveEnd);
  const onSelectSpotRef = useRef(onSelectSpot);
  const onSelectClusterRef = useRef(onSelectCluster);
  const onDoubleTapRef = useRef(onDoubleTap);

  onMapReadyRef.current = onMapReady;
  onMoveEndRef.current = onMoveEnd;
  onSelectSpotRef.current = onSelectSpot;
  onSelectClusterRef.current = onSelectCluster;
  onDoubleTapRef.current = onDoubleTap;

  const [thumbCache, setThumbCache] = useState<Record<string, string>>({});
  const [currentZoomForCluster, setCurrentZoomForCluster] = useState<number>(zoom);
  const bgColor = getMapContainerBgColor(theme);
  const tileConfig = useMemo(() => getLeafletTileConfig(theme), [theme]);

  thumbCacheRef.current = thumbCache;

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
    spots.forEach((spot) => {
      const fallbackSvg = createCustomSpotPlaceholder(spot.title || 'WAP', spot.fileType === 'video');
      const url = resolveSpotThumbnailSrc(spot);
      if (!url || thumbCacheRef.current[url]) return;

      const img = new Image();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 64;
          canvas.height = 64;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = PIN_BLUE_COLOR;
            ctx.fillRect(0, 0, 64, 64);
            ctx.drawImage(img, 0, 0, 64, 64);
            const dataUri = canvas.toDataURL('image/jpeg', 0.9);
            setThumbCache((prev) => (prev[url] ? prev : { ...prev, [url]: dataUri }));
          }
        } catch {
          setThumbCache((prev) => (prev[url] ? prev : { ...prev, [url]: url }));
        }
      };
      img.onerror = () => {
        setThumbCache((prev) => (prev[url] ? prev : { ...prev, [url]: fallbackSvg }));
      };
      img.src = url;
    });
  }, [spots]);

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

    const setupMap = async () => {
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
        keepBuffer: 6,
        updateWhenZooming: false,
        updateWhenIdle: false,
        updateInterval: 80,
      }).addTo(map);
      layer.once('load', () => {
        notifyReadyOnce();
      });
      tileLayerRef.current = layer;

      const labelGroup = L.layerGroup().addTo(map);
      labelLayerRef.current = labelGroup;

      const markerGroup = L.layerGroup().addTo(map);
      markerLayerRef.current = markerGroup;

      const syncViewportState = () => {
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (!mapInstanceRef.current || isCancelled) return;
          const c = mapInstanceRef.current.getCenter();
          const z = mapInstanceRef.current.getZoom();
          setCurrentZoomForCluster(z);
          onMoveEndRef.current([c.lat, c.lng], z);
        });
      };

      map.on('zoomend', syncViewportState);
      map.on('moveend', syncViewportState);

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
          notifyReadyOnce();
        }
      }, 300);
    };

    setupMap();

    return () => {
      isCancelled = true;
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
        keepBuffer: 6,
        updateWhenZooming: false,
        updateWhenIdle: false,
        updateInterval: 80,
      }).addTo(map);
    }
  }, [tileConfig.url]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setTimeout(() => {
      map.invalidateSize();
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
  }, [userLang, currentZoomForCluster, theme]);

  useEffect(() => {
    const L = leafletLibRef.current;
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

    const clusters: { lat: number; lon: number; spots: Spot[] }[] = [];

    spots.forEach((spot) => {
      let matchedCluster: { lat: number; lon: number; spots: Spot[] } | null = null;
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
      } else {
        clusters.push({ lat: spot.lat, lon: spot.lon, spots: [spot] });
      }
    });

    clusters.forEach((cl) => {
      const groupSpots = cl.spots;
      const spot = groupSpots[0];
      const count = groupSpots.length;
      const rawUrl = resolveSpotThumbnailSrc(spot);
      const imgUrl = escapeHtmlAttr(thumbCache[rawUrl] || rawUrl);
      const safeTitle = escapeHtmlAttr(
        count > 1 ? `${spot.title}（他${count - 1}件）` : (spot.title || '')
      );

      const badgeSvg =
        count > 1
          ? `
<circle cx="36" cy="10" r="10.5" fill="#ef4444" stroke="#ffffff" stroke-width="2" />
<text x="36" y="14" fill="#ffffff" font-size="10.5" font-weight="900" text-anchor="middle">+${Math.min(99, count - 1)}</text>
`
          : '';

      const html = `
<div title="${safeTitle}" style="width:44px;height:48px;position:relative;cursor:pointer;">
  <svg xmlns="http://www.w3.org/2000/svg" width="44" height="48" viewBox="0 0 44 48">
    <defs>
      <clipPath id="wapPinClip-${spot.id}">
        <circle cx="22" cy="18" r="14.2" />
      </clipPath>
    </defs>
    <path d="M22 46 C22 46 38.5 29.5 38.5 18 C38.5 8.8 31.1 1.5 22 1.5 C12.9 1.5 5.5 8.8 5.5 18 C5.5 29.5 22 46 22 46 Z" fill="${PIN_BLUE_COLOR}" stroke="#ffffff" stroke-width="2.5" />
    <circle cx="22" cy="18" r="14.2" fill="${PIN_BLUE_COLOR}" />
    <image href="${imgUrl}" xlink:href="${imgUrl}" x="7.8" y="3.8" width="28.4" height="28.4" clip-path="url(#wapPinClip-${spot.id})" preserveAspectRatio="xMidYMid slice" />
    ${badgeSvg}
  </svg>
</div>
`;

      const icon = L.divIcon({
        html,
        className: 'wap-leaflet-pin-icon',
        iconSize: [44, 48],
        iconAnchor: [22, 46],
      });

      const marker = L.marker([cl.lat, cl.lon], { icon });
      marker.on('click', () => {
        if (count > 1) {
          onSelectClusterRef.current(groupSpots);
        } else {
          onSelectSpotRef.current(spot);
        }
      });
      marker.addTo(markerGroup);
    });
  }, [spots, thumbCache, currentZoomForCluster]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'absolute', inset: 0, background: bgColor, touchAction: 'auto' }}>
      <style>{`
        .wap-leaflet-pin-icon {
          background: transparent !important;
          border: none !important;
          z-index: 450 !important;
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
```tsx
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
  const [nickname, setNickname] = useState<string>('');
  const [remoteTakenUserNames, setRemoteTakenUserNames] = useState<Set<string>>(() => new Set());
  const [userBio, setUserBio] = useState<string>('世界中を旅して記録中 🌏✈️');
  const [userAvatar, setUserAvatar] = useState<string>('');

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
  const fullscreenSwipeStartXRef = useRef<number | null>(null);
  const detailSwipeStartXRef = useRef<number | null>(null);

  const [eulaChecked, setEulaChecked] = useState<boolean>(false);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState<boolean>(false);

  const [currentTab, setCurrentTab] = useState<TabType>('map');
  const [selectedCategories, setSelectedCategories] = useState<ViewCategory[]>([
    'view', 'gourmet', 'rain', 'cafe', 'onsen', 'shopping', 'cottage_villa', 'sauna', 'inn',
  ]);
  const [filterPetOk, setFilterPetOk] = useState<boolean>(false);
  const [filterParkingOk, setFilterParkingOk] = useState<boolean>(false);
  const [isModeSelectScreenOpen, setIsModeSelectScreenOpen] = useState<boolean>(false);
  const [mapTheme, setMapTheme] = useState<MapThemeType>('light');
  const [displayScope, setDisplayScope] = useState<DisplayScope>('world');
  const [mapSearchKeyword, setMapSearchKeyword] = useState<string>('');
  const [timelineSearchKeyword, setTimelineSearchKeyword] = useState<string>('');
  const [isSearchingLocation, setIsSearchingLocation] = useState<boolean>(false);
  const [mapSearchSuggestions, setMapSearchSuggestions] = useState<PlaceSuggestion[]>([]);

  const [isTimelineMuted, setIsTimelineMuted] = useState<boolean>(true);
  const [isDeletingAccount, setIsDeletingAccount] = useState<boolean>(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState<boolean>(false);
  const [isRefreshingLatest, setIsRefreshingLatest] = useState<boolean>(false);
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
  const [inlineCommentDrafts, setInlineCommentDrafts] = useState<Record<string, string>>({});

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
  const appendMoreMediaInputRef = useRef<HTMLInputElement>(null);

  const isBusyLoading =
    isSubmitting ||
    isDeletingAccount ||
    isExportingMap;

  const showStartupSplash =
    !isClient || (!isOnboarding && currentTab === 'map' && !isMapReady);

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
    return spots.filter((s) => {
      if (!hasRealMediaOrValidSpot(s)) return false;
      if (deletedSpotIds.includes(s.id)) return false;
      if (deletedUserIds.includes(s.userId)) return false;
      if (blockedUsers.includes(s.userId) || blockedUsers.includes(s.userName) || (s.userHandle && blockedUsers.includes(s.userHandle))) return false;
      if (reportedSpotIds.includes(s.id)) return false;
      if ((s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD) return false;
      if (!selectedCategories.includes(s.category)) return false;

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

      const isMyPost =
        myOwnerIds.has(s.userId) ||
        (Boolean(userName) && (s.userHandle === userName || s.userName === userName)) ||
        (Boolean(nickname) && s.userName === nickname);

      if (displayScope === 'friends') {
        const isFriendPost = acceptedFriends.some(
          (f) => (f.userId && f.userId === s.userId) || f.name === s.userName || (f.userName && f.userName === s.userName) || f.id === s.userId
        );
        if (!isMyPost && !isFriendPost) return false;
      } else if (displayScope === 'my') {
        if (!isMyPost) return false;
      }

      if (mapSearchKeyword.trim()) {
        const kw = mapSearchKeyword.toLowerCase();
        if (kw.startsWith('#')) {
          const rawTag = kw.replace('#', '');
          return s.tags?.some((t) => t.toLowerCase().includes(rawTag)) || s.description.toLowerCase().includes(kw);
        }
        return s.title.toLowerCase().includes(kw) || s.description.toLowerCase().includes(kw) || s.cityName.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, selectedCategories, filterPetOk, filterParkingOk, selectedSeasonalTagLabels, displayScope, acceptedFriends, mapSearchKeyword, myOwnerIds, userName, nickname]);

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
    const baseCountrySpots = validSpots.filter(s => s.countryCode === userCountry);
    const otherCountrySpots = validSpots.filter(s => s.countryCode !== userCountry);
    const sortedSpots = [...baseCountrySpots, ...otherCountrySpots];

    if (!timelineSearchKeyword.trim()) return sortedSpots;
    const kw = timelineSearchKeyword.toLowerCase();
    return sortedSpots.filter(s => {
      if (kw.startsWith('#')) {
        const rawTag = kw.replace('#', '');
        return s.tags?.some(t => t.toLowerCase().includes(rawTag)) || s.description.toLowerCase().includes(kw);
      }
      return s.title.toLowerCase().includes(kw) || s.description.toLowerCase().includes(kw) || s.cityName.toLowerCase().includes(kw);
    });
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, timelineSearchKeyword, userCountry]);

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
      .sort((a, b) => ((b.savedCount || 0) * 3 + (b.viewsCount || 0)) - ((a.savedCount || 0) * 3 + (a.viewsCount || 0)));
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds]);

  const mySpots = useMemo(
    () =>
      spots.filter((s) => {
        if (!hasRealMediaOrValidSpot(s)) return false;
        if (deletedSpotIds.includes(s.id) || deletedUserIds.includes(s.userId)) return false;
        return (
          myOwnerIds.has(s.userId) ||
          (Boolean(userName) && (s.userHandle === userName || s.userName === userName)) ||
          (Boolean(nickname) && s.userName === nickname)
        );
      }),
    [spots, myOwnerIds, userName, nickname, deletedSpotIds, deletedUserIds]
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
  }, [mySpots, savedSpots]);
  const totalMyViewsCount = useMemo(() => mySpots.reduce((acc, cur) => acc + (cur.viewsCount || 0), 0), [mySpots]);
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
        return b.id.localeCompare(a.id);
      });

    if (!kw) return baseSorted;

    const isMatch = (s: Spot) => {
      const titleHit = (s.title || '').toLowerCase().includes(kw);
      const descHit = (s.description || '').toLowerCase().includes(kw);
      const userHit = (s.userName || '').toLowerCase().includes(kw);
      const tagHit = (s.tags || []).some((tag) => tag.toLowerCase().includes(kw.replace(/^#/, '')));
      const seasonalHit = inferSpotSeasonalTags(s).some((st) => st.toLowerCase().includes(kw));
      return titleHit || descHit || userHit || tagHit || seasonalHit;
    };

    const matched = baseSorted.filter(isMatch);
    const unmatched = baseSorted.filter((s) => !isMatch(s));
    return [...matched, ...unmatched];
  }, [multiPostsList, multiPostSearchKeyword, multiPostSortType, blockedUsers, reportedSpotIds, deletedSpotIds, deletedUserIds]);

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

  // --- 関数定義 ---
  const t = (key: string) => dict[key] || buildDictionaryForLang('ja')[key] || key;

  const isMyOwnedSpot = (s: Spot) => {
    return (
      myOwnerIds.has(s.userId) ||
      (Boolean(userName) && (s.userHandle === userName || s.userName === userName)) ||
      (Boolean(nickname) && s.userName === nickname)
    );
  };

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
    if (isMyOwnedSpot(spot) && userName.trim()) return `@${userName.trim()}`;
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
    }, 2200);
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
    }, 2500);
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
      showWarning('⚠️ 通知バナー非対応');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPermission(perm);
      if (perm === 'granted') {
        showToast('✅ 通知バナー ON');
        triggerDeviceBannerNotification(
          'wap',
          'いいね・コメント・申請の通知バナーが有効になりました',
          'wap-test'
        );
      } else {
        showWarning('⚠️ 通知を許可してください');
      }
    } catch {
      showWarning('⚠️ 通知設定エラー');
    }
  };

  const pushAppNotification = (
    kind: NotificationKind,
    title: string,
    body: string,
    actorName: string,
    targetSpotId?: string,
    customId?: string
  ) => {
    if (!notificationsEnabled) return;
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
    triggerDeviceBannerNotification(`wap: ${title}`, body, item.id);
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
      },
    ];
  };

  const openFullscreenMedia = (items: MediaItem[], startIndex: number, title: string) => {
    if (!items || items.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(items.length - 1, startIndex));
    setFullscreenMediaInfo({ items, index: clampedIdx, title });
  };

  const handleSelectLanguageWithNotice = (nextLangCode: string) => {
    setUserLangCode(nextLangCode);
    const langInfo = LANGUAGES[nextLangCode];
    if (langInfo) {
      showToast(`🌐 ${langInfo.nativeName}`);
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
        un: userName,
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
      showToast('💾');
    } catch {
      showWarning('⚠️');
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
    uAvatar: string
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
      const timeoutPromise = new Promise<{ error: any }>((resolve) =>
        setTimeout(() => resolve({ error: { message: 'timeout' } }), 4000)
      );
      const res: any = await Promise.race([
        supabase.from('friends').upsert(fullPayload, { onConflict: 'id' }),
        timeoutPromise,
      ]);
      if (!res?.error) return true;

      const retryRes: any = await Promise.race([
        supabase.from('friends').upsert(basicPayload, { onConflict: 'id' }),
        timeoutPromise,
      ]);
      if (!retryRes?.error) return true;
      return false;
    } catch {
      return false;
    }
  };

  const fetchFriendsFromSupabase = async (uid: string, fCode: string) => {
    if (!supabase || !uid) return;
    const normMyCode = normalizeFriendCode(fCode);
    try {
      const timeoutPromise = new Promise<{ data: any; error: any }>((resolve) =>
        setTimeout(() => resolve({ data: null, error: { message: 'timeout' } }), 4500)
      );
      const res: any = await Promise.race([
        supabase.from('friends').select('*').limit(400),
        timeoutPromise,
      ]);
      const allRows = res?.data;
      const allErr = res?.error;
      if (allErr) {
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
    } catch {}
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
      showWarning('⚠️ WAP1-...');
      return;
    }
    try {
      const parsed = decodeCompactTransferCode(trimmed);
      if (!parsed || typeof parsed !== 'object') {
        showWarning('⚠️ WAP1-...');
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
          restoredUserName = String(nextName);
          setUserName(restoredUserName);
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
        void registerSelfFriendDirectory(restoredUid, restoredFc, restoredUserName.trim(), effectiveNick, restoredBio, restoredAvatar);
        void fetchFriendsFromSupabase(restoredUid, restoredFc);
      }

      setIsRestoredAccountSession(true);
      localStorage.setItem('wap_onboarded_v1', 'true');
      setIsOnboarding(false);
      setIsTransferModalOpen(false);
      setRestoreCodeInput('');
      showToast('✅');
    } catch {
      showWarning('⚠️ WAP1-...');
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
      showWarning('⚠️ WAP-XXXX-XXXX');
      return;
    }

    if (normalizedCode === normalizeFriendCode(myFriendCode)) {
      showWarning('⚠️');
      return;
    }

    const existingRelation = friendsList.find(
      (f) => normalizeFriendCode(f.friendCode) === normalizedCode
    );
    if (existingRelation) {
      showToast(`ℹ️ ${normalizedCode}`);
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
          showWarning(`⚠️ ${lookupErr.message}`);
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
          owner_user_name: userName.trim() || effectiveNick,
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
          showWarning(`⚠️ ${sentRes.errorMsg}`);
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
          friend_user_name: userName.trim() || effectiveNick,
          friend_nickname: effectiveNick,
        };

        const receivedRes = await upsertFriendRowWithFallback(receivedFull, receivedBasic);
        if (!receivedRes.ok) {
          showWarning(`⚠️ ${receivedRes.errorMsg}`);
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
      showToast(`📨 ${normalizedCode}`);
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
          showWarning(`⚠️ ${error.message}`);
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

    showToast(`🎉 ${target.name}`);
  };

  const handleCancelOrDeclineFriendRequest = async (target: FriendUser, isSentByMe: boolean) => {
    const confirmMsg = isSentByMe
      ? `${target.name} (${target.friendCode})?`
      : `${target.name} (${target.friendCode})?`;
    if (!window.confirm(confirmMsg)) return;

    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').delete().eq('id', id);
        if (error) {
          showWarning(`⚠️ ${error.message}`);
          return;
        }
      }
    }

    setFriendsList((prev) =>
      prev.filter(
        (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
      )
    );

    showToast('✓');
  };

  const handleRemoveFriendWithConfirm = async (target: FriendUser) => {
    const confirmed = window.confirm(`${target.name} (${target.friendCode})?`);
    if (!confirmed) return;

    const normalizedCode = normalizeFriendCode(target.friendCode);
    const rowIds = await findBothSidesFriendRowIds(target);

    if (supabase && rowIds.length > 0) {
      for (const id of rowIds) {
        const { error } = await supabase.from('friends').delete().eq('id', id);
        if (error) {
          showWarning(`⚠️ ${error.message}`);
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

    showToast('🗑️');
  };

  const handleSaveProfileWithValidation = async (closeModalOnSuccess: boolean): Promise<boolean> => {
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

    setUserName(nameValidation.normalizedName);
    setNickname(trimmedNick);

    void registerSelfFriendDirectory(
      currentUserId,
      myFriendCode,
      nameValidation.normalizedName,
      trimmedNick,
      userBio,
      userAvatar
    ).then(() => {
      void fetchFriendsFromSupabase(currentUserId, myFriendCode);
    });

    if (closeModalOnSuccess) {
      setIsEditProfileOpen(false);
      showToast('✨');
    }
    return true;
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
      setNetworkErrorNotice('Offline');
      return false;
    }
    try {
      await flushPendingSpotsQueue();
      await flushPendingReportsQueue();
      const fetchPromise = supabase.from('spots').select('*').order('created_at', { ascending: false });
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000));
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
          .map((d: any) => ({
            id: d.id,
            userId: d.user_id,
            userName: d.user_name,
            userAvatar: d.user_avatar,
            isOfficial: d.is_official,
            isFeatured: d.is_featured,
            isFirstExplorer: d.is_first_explorer,
            viewsCount: d.views_count || 1,
            savedCount: d.saved_count || 0,
            title: d.title,
            description: d.description || '',
            fileName: d.file_name || 'image.jpg',
            fileUrl: d.file_url,
            thumbUrl: d.thumb_url || d.file_url,
            fileType: d.file_type || 'image',
            mediaList: d.media_list || [{ fileUrl: d.file_url, thumbUrl: d.thumb_url || d.file_url, fileType: d.file_type || 'image', fileName: d.file_name || 'image.jpg', createdAt: d.created_at ? formatZeroPaddedDate(new Date(d.created_at)) : formatZeroPaddedDate(new Date()) }],
            lat: Number(d.lat),
            lon: Number(d.lon),
            countryCode: d.country_code || 'JP',
            cityName: d.city_name || 'Japan',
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
          }))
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
            map.set(s.id, s);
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
        setNetworkErrorNotice('Offline');
      } else {
        setNetworkErrorNotice('Network');
      }
      return false;
    }
  };

  const handleHeaderLatestReload = async () => {
    if (isRefreshingLatest) return;
    setIsRefreshingLatest(true);
    try {
      const synced = await fetchSpots(true);
      await fetchFriendsFromSupabase(currentUserId, myFriendCode);
      if (synced) {
        showToast('🔄');
      } else {
        showWarning('⚠️');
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
      setNetworkErrorNotice('Offline');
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

  const handleRetryNetwork = async () => {
    setIsRetryingNetwork(true);
    try {
      const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
      setIsOffline(!onlineNow);
      await fetchSpots(true);
      await fetchFriendsFromSupabase(currentUserId, myFriendCode);
      if (mapSearchKeyword.trim() && !mapSearchKeyword.startsWith('#')) {
        try {
          const data = await searchPlacesByQuery(mapSearchKeyword);
          setMapSearchSuggestions(data);
          setNetworkErrorNotice(null);
        } catch {
          setNetworkErrorNotice('Network');
        }
      } else if (onlineNow) {
        setNetworkErrorNotice(null);
        showToast('✅');
      } else {
        setNetworkErrorNotice('Offline');
      }
    } finally {
      setIsRetryingNetwork(false);
    }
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
          showToast('⚠️ 1');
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
    setSelectedSeasonalTagLabels([]);
    setShowOtherSeasons(false);
    setActiveFilterSeason(currentCountrySeason);
    showToast('✓');
  };

  const handleSelectMapSuggestion = (item: PlaceSuggestion) => {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);
    setTargetCenter([lat, lon]);
    setTargetZoom(14);
    setMapSearchKeyword(item.display_name.split(',')[0]);
    setMapSearchSuggestions([]);
    showToast(`📍 ${item.display_name.split(',')[0]}`);
  };

  const handleJumpLocationSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!mapSearchKeyword.trim()) return;

    if (mapSearchKeyword.startsWith('#')) {
      showToast(`🏷️ ${mapSearchKeyword}`);
      setMapSearchSuggestions([]);
      return;
    }

    if (mapSearchSuggestions.length > 0) {
      handleSelectMapSuggestion(mapSearchSuggestions[0]);
    } else {
      setIsSearchingLocation(true);
      try {
        const data = await searchPlacesByQuery(mapSearchKeyword);
        if (data && data[0]) {
          handleSelectMapSuggestion(data[0]);
        } else {
          showToast('⚠️');
        }
      } catch {
        setNetworkErrorNotice('Network');
        showToast('⚠️');
      } finally {
        setIsSearchingLocation(false);
      }
    }
  };

  const handleSelectAddressSuggestion = (item: PlaceSuggestion) => {
    const placeLabel = item.display_name.split(',')[0];
    setManualLat(item.lat);
    setManualLon(item.lon);
    setAddressSearchQuery(`📍 ${placeLabel}`);
    setAddressSuggestions([]);
    showToast(`📍 ${placeLabel}`);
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

    localStorage.setItem('wap_onboarded_v1', 'true');
    setIsOnboarding(false);
    setIsRestoredAccountSession(false);
    const target = COUNTRIES[userCountry] || COUNTRIES.JP;
    setTargetCenter([target.lat, target.lon]);
    setTargetZoom(target.zoom);
    showToast(`🌍 ${getLocalizedLabelText(target.names, userLangCode)}`);

    setTimeout(() => {
      setIsMapReady(true);
    }, 1200);
  };

  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const compressed = await compressImageToDataUrl(file, 320, 0.85);
      const dataUrl = compressed || (await readFileAsPersistentDataUrl(file));
      if (dataUrl) {
        setUserAvatar(dataUrl);
        if (userName.trim() || nickname.trim()) {
          void registerSelfFriendDirectory(
            currentUserId,
            myFriendCode,
            userName.trim(),
            nickname.trim() || userName.trim(),
            userBio,
            dataUrl
          );
        }
        showToast('🖼️');
      }
    }
  };

  const handleOpenSpot = (spot: Spot) => {
    if (!isSpotVisibleForUser(spot)) return;
    const nextSpot = { ...spot, viewsCount: spot.viewsCount + 1 };
    setSpots(prev => prev.map(s => s.id === spot.id ? nextSpot : s));
    setSelectedSpot(nextSpot);
    setActiveMediaIndex(0);
    void syncSpotToSupabase(nextSpot);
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
    if (!trimmedTitle) {
      showWarning('⚠️');
      return;
    }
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
    showToast('✏️');
  };

  const handleDeleteMySpot = async (spotId: string) => {
    if (!window.confirm('🗑️?')) return;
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
    showToast('🗑️');
  };

  const handleDeleteAccountAndPosts = async () => {
    if (isDeletingAccount) return;
    if (!window.confirm('⚠️?')) {
      return;
    }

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
          if (userName) {
            await supabase.from('spots').delete().eq('user_name', userName);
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

      const nextDeviceId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const nextFriendCode = generateFriendCode();
      localStorage.setItem('wap_device_user_id_v1', nextDeviceId);
      localStorage.setItem('wap_my_friend_code_v1', nextFriendCode);
      setCurrentUserId(nextDeviceId);
      setMyFriendCode(nextFriendCode);
      setUserName('');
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

      showToast('🗑️');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleToggleLike = (spotId: string) => {
    if (!spotId || likingSpotIdsRef.current.has(spotId)) return;
    likingSpotIdsRef.current.add(spotId);

    try {
      const isCurrentlyLiked = likedSpotIds.includes(spotId);
      const targetSpotObj = spots.find((s) => s.id === spotId);

      setLikedSpotIds((prev) => {
        const exists = prev.includes(spotId);
        if (!isCurrentlyLiked && exists) return prev;
        if (isCurrentlyLiked && !exists) return prev;
        return exists ? prev.filter((id) => id !== spotId) : [...prev, spotId];
      });

      const nextSavedCount = targetSpotObj
        ? (isCurrentlyLiked
            ? Math.max(0, (targetSpotObj.savedCount || 0) - 1)
            : (targetSpotObj.savedCount || 0) + 1)
        : 0;

      const updatedTarget: Spot | null = targetSpotObj
        ? { ...targetSpotObj, savedCount: nextSavedCount }
        : null;

      setSpots((prev) =>
        prev.map((s) => (s.id === spotId ? { ...s, savedCount: nextSavedCount } : s))
      );

      if (updatedTarget) {
        setSelectedSpot((prev) => (prev && prev.id === spotId ? updatedTarget : prev));
        void syncSpotToSupabase(updatedTarget);
      }

      if (!isCurrentlyLiked && targetSpotObj && isMyOwnedSpot(targetSpotObj)) {
        pushAppNotification(
          'like',
          'いいねされました',
          `「${targetSpotObj.title}」にいいねされました！`,
          displayName,
          spotId
        );
      }

      showToast(isCurrentlyLiked ? '🤍' : '❤️');
    } finally {
      setTimeout(() => {
        likingSpotIdsRef.current.delete(spotId);
      }, 120);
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
    const { spotId, commentId } = reportTargetInfo;
    const reasonLabel = REPORT_REASONS.find((r) => r.id === selectedReportReason)?.label || selectedReportReason;

    if (reportDetailNote.trim()) {
      const noteCheck = checkSpamAndInappropriateContent(reportDetailNote);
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
      reporter_id: userName || nickname || 'anonymous',
      spot_id: spotId,
      comment_id: commentId || null,
      reason: selectedReportReason,
      reason_label: reasonLabel,
      detail_note: reportDetailNote.trim(),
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

    showToast('🚨 ✓');
  };

  const startTwoStageBlockUser = (targetIdentifier: string, targetDisplayName?: string) => {
    if (
      !targetIdentifier ||
      targetIdentifier === 'user-official' ||
      targetIdentifier === 'wap 公式' ||
      myOwnerIds.has(targetIdentifier) ||
      targetIdentifier === userName ||
      targetIdentifier === nickname
    ) {
      showWarning('⚠️');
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
    showToast(`🚫 ${targetDisplayName}`);
  };

  const handleTranslateDescription = async (spotId: string, originalText: string) => {
    if (translatedDescriptions[spotId]) {
      setTranslatedDescriptions((prev) => {
        const next = { ...prev };
        delete next[spotId];
        return next;
      });
      showToast('🌐');
      return;
    }

    if (translatingSpotIds[spotId]) return;
    setTranslatingSpotIds((prev) => ({ ...prev, [spotId]: true }));

    try {
      const baseText = (originalText || '').trim();
      const translated = await translateSpotTextWithFreeApi(baseText || 'WAP', userLangCode);
      setTranslatedDescriptions((prev) => ({ ...prev, [spotId]: translated }));
      showToast(`🌐 ${LANGUAGES[userLangCode]?.nativeName || userLangCode}`);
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
      showWarning(`⏳ ${waitSec}s`);
      return;
    }

    if (lastCommentTextRef.current === trimmedText && elapsedSinceLastComment < 60000) {
      showWarning('⚠️');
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
        `${displayName}さんが「${targetSpotObj.title}」にコメント: ${commentTextFinal}`,
        displayName,
        spotId
      );
    }

    if (isInlineTimeline) {
      setInlineCommentDrafts((prev) => ({ ...prev, [spotId]: '' }));
    } else {
      setNewCommentText('');
    }
    setReplyTargetUser(null);
    showToast('💬');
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
        setAddressSearchQuery('📍 EXIF');
      } else {
        setManualLat('');
        setManualLon('');
        setAddressSearchQuery('');
      }
    }
  };

  const handleAppendMoreMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const files = Array.from(e.target.files);
    const addedList = await parseFilesToPendingList(files);
    e.target.value = '';

    if (addedList.length > 0) {
      setPendingUploads(prev => [...prev, ...addedList]);
      showToast(`📸 +${addedList.length}`);
    }
  };

  const toggleScopeSelection = (scope: DisplayScope) => {
    if (selectedScopes.includes(scope)) {
      if (selectedScopes.length === 1) {
        showToast('⚠️ 1');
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
        showWarning(`⏳ ${waitSec}s`);
        return;
      }
    }

    const hasValidManualLocation = manualLat !== '' && manualLon !== '' && !isNaN(parseFloat(manualLat)) && !isNaN(parseFloat(manualLon));

    if (!hasValidManualLocation) {
      showWarning('⚠️ 📍');
      return;
    }

    const firstItem = pendingUploads[0];
    const placeLabel = addressSearchQuery.replace(/^📍\s*/, '').trim() || getLocalizedLabelText(currentConfig.names, userLangCode);
    const rawTitle = separateCaptionsMode
      ? (current.title || '').trim()
      : ((firstItem?.title || '').trim() || (current.title || '').trim());
    if (!rawTitle) {
      showWarning('⚠️');
      return;
    }
    const effectiveTitle = rawTitle;
    const rawDesc = separateCaptionsMode
      ? (current.description || '').trim()
      : ((firstItem?.description || '').trim() || (current.description || '').trim());
    const effectiveDescription = rawDesc;

    const titleCheck = checkSpamAndInappropriateContent(effectiveTitle);
    const descCheck = checkSpamAndInappropriateContent(effectiveDescription);
    if (titleCheck.isViolating || descCheck.isViolating) {
      showWarning(titleCheck.reason || descCheck.reason);
      return;
    }

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    setIsSubmitting(true);

    try {
      const finalLat = parseFloat(manualLat);
      const finalLon = parseFloat(manualLon);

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
      const newMediaItem: MediaItem = {
        fileUrl: uploadedUrl,
        thumbUrl: finalThumbUrl,
        fileType: current.fileType,
        fileName: current.file.name,
        title: effectiveTitle,
        description: effectiveDescription,
        createdAt: photoDateStr,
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
          userHandle: userName.trim() || undefined,
          userBadge: userRank.title,
          userAvatar,
          isFirstExplorer,
          viewsCount: 1,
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
        showToast(`📍 ${photoDateStr}`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveMyMap = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!exportRef.current || isExportingMap) return;
    setIsExportingMap(true);
    showToast('📸');

    const forceUnlockTimer = setTimeout(() => {
      setIsExportingMap(false);
    }, 6000);

    try {
      const html2canvasModule = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      const canvas = await Promise.race([
        html2canvas(exportRef.current, {
          useCORS: true,
          allowTaint: true,
          scale: 2,
          logging: false,
          ignoreElements: (element) => {
            return (
              element.classList?.contains('ws-no-export') ||
              element.tagName === 'BUTTON' ||
              element.tagName === 'INPUT' ||
              element.tagName === 'SELECT'
            );
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('capture timeout')), 4500)
        ),
      ]);

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const brandText = '🗺️ wap';
        ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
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

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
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

      if (!blob) {
        showToast('❌');
        return;
      }

      setIsExportingMap(false);
      clearTimeout(forceUnlockTimer);

      const fileName = `wap-${userCountry}-${Date.now()}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: 'wap',
            text: 'My wap Map',
            files: [file],
          });
          showToast('✅');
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
      showToast('💾');
    } catch (err) {
      console.error('Export error:', err);
      showToast('❌');
    } finally {
      clearTimeout(forceUnlockTimer);
      setIsExportingMap(false);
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
    if (typeof document === 'undefined') return;
    const handleVisibilityOrPageShow = () => {
      setIsExportingMap(false);
      setIsRefreshingLatest(false);
      setIsRetryingNetwork(false);
      setIsSearchingLocation(false);
      setIsAddingFriend(false);
      if (document.visibilityState === 'visible') {
        setIsMapReady(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrPageShow);
    window.addEventListener('pageshow', handleVisibilityOrPageShow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrPageShow);
      window.removeEventListener('pageshow', handleVisibilityOrPageShow);
    };
  }, []);

  useEffect(() => {
    if (!isClient || isOnboarding || currentTab !== 'map' || isMapReady) return;
    const timer = setTimeout(() => {
      setIsMapReady(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, [isClient, isOnboarding, currentTab, isMapReady]);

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
        const body = `${req.name}（${req.friendCode}）からフレンド申請が届いています`;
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
  }, [spots, receivedFriendRequests, isClient, notificationsEnabled, myOwnerIds, userName, nickname]);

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
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.closest('button') || target.closest('nav') || target.closest('form') || target.closest('.scrollable-content'))) {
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

    void fetchFriendsFromSupabase(storedDeviceUserId, storedFriendCode);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('Offline');
    }

    const handleOnline = () => {
      setIsOffline(false);
      setNetworkErrorNotice(null);
      void flushPendingSpotsQueue();
      void flushPendingReportsQueue();
      if (storedDeviceUserId && storedFriendCode) {
        if (userName.trim() || nickname.trim()) {
          void registerSelfFriendDirectory(
            storedDeviceUserId,
            storedFriendCode,
            userName.trim(),
            nickname.trim() || userName.trim(),
            userBio,
            userAvatar
          );
        }
        void fetchFriendsFromSupabase(storedDeviceUserId, storedFriendCode);
      }
    };

    const handleOffline = () => {
      setIsOffline(true);
      setNetworkErrorNotice('Offline');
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
      if (userName.trim() || nickname.trim()) {
        void registerSelfFriendDirectory(
          currentUserId,
          myFriendCode,
          userName.trim(),
          nickname.trim() || userName.trim(),
          userBio,
          userAvatar
        );
      }
      void fetchFriendsFromSupabase(currentUserId, myFriendCode);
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
    void fetchSpots();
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
        setNetworkErrorNotice('Network');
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
        setNetworkErrorNotice('Network');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [addressSearchQuery, userLangCode]);

  const themeAccent = mapTheme === 'dark' ? '#38bdf8' : mapTheme === 'pastel' ? '#d97706' : PIN_BLUE_COLOR;
  const currentBackgroundColor = '#ffffff';
  const headerBgColor = '#ffffff';
  const headerTextColor = '#0f172a';

  const isAnyTimelineCommentOpen = Object.values(openCommentsForSpot).some(Boolean);
  const isAllModesSelected =
    ALL_MODES.every((m) => selectedCategories.includes(m.cat)) &&
    !filterPetOk &&
    !filterParkingOk &&
    selectedSeasonalTagLabels.length === 0;
  const selectedModeLabels = [
    ...ALL_MODES.filter((m) => selectedCategories.includes(m.cat)).map((m) => `${m.emoji}${t(m.labelKey)}`),
    ...(filterPetOk ? [`🐕${t('petOk')}`] : []),
    ...(filterParkingOk ? [`🅿️${t('parkingOk')}`] : []),
    ...selectedSeasonalTagLabels.map((st) => `🌿${st}`),
  ];

  const filterButtonDisplayText = isAllModesSelected
    ? `🎛️ ${t('filterBtn')}`
    : `${t('selectedModesLabel')}: ${selectedModeLabels.join(', ')}`;

  if (showStartupSplash) {
    return (
      <div
        onContextMenu={(e) => e.preventDefault()}
        onCopy={(e) => e.preventDefault()}
        onCut={(e) => e.preventDefault()}
        onSelectStart={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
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
          gap: '22px',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      >
        <div
          style={{
            fontSize: '58px',
            fontWeight: 900,
            fontFamily: FORMAL_WAP_FONT_FAMILY,
            letterSpacing: '0.18em',
            color: PIN_BLUE_COLOR,
            lineHeight: 1,
            textShadow: '0 2px 10px rgba(2, 132, 199, 0.14)',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
          }}
        >
          WAP
        </div>
        <div
          aria-label="Loading"
          style={{
            width: '38px',
            height: '38px',
            borderRadius: '50%',
            border: '4px solid #dbeafe',
            borderTopColor: PIN_BLUE_COLOR,
            animation: 'wapStartupSpin 0.85s linear infinite',
            userSelect: 'none',
            WebkitUserSelect: 'none',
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
        {isBusyLoading && (
          <div
            onContextMenu={(e) => e.preventDefault()}
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onSelectStart={(e) => e.preventDefault()}
            onClick={() => {
              if (isExportingMap) setIsExportingMap(false);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(255,255,255,0.72)',
              backdropFilter: 'blur(4px)',
              zIndex: 100030,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              pointerEvents: 'auto',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitTouchCallout: 'none',
            }}
          >
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '50%',
                border: '4px solid #e2e8f0',
                borderTopColor: PIN_BLUE_COLOR,
                animation: 'wapSpin 0.8s linear infinite',
              }}
            />
            <style>{`@keyframes wapSpin { to { transform: rotate(360deg); } }`}</style>
            <div style={{ fontSize: '13px', fontWeight: 900, fontFamily: FORMAL_WAP_FONT_FAMILY, letterSpacing: '0.12em', color: PIN_BLUE_COLOR, userSelect: 'none', WebkitUserSelect: 'none' }}>
              WAP
            </div>
          </div>
        )}

        {warningMessage && (
          <div
            onClick={() => {
              if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
              setWarningMessage(null);
            }}
            style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 54px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 32px)', background: '#ef4444', color: '#fff', padding: '8px 16px', borderRadius: '20px', zIndex: 999999, fontSize: '12px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 6px 20px rgba(239,68,68,0.35)', cursor: 'pointer' }}
          >
            {warningMessage}
          </div>
        )}

        {(isOffline || networkErrorNotice) && (
          <div style={{ position: 'fixed', top: warningMessage ? 'calc(env(safe-area-inset-top, 0px) + 96px)' : 'calc(env(safe-area-inset-top, 0px) + 54px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 24px)', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '7px 12px', borderRadius: '16px', zIndex: 99998, fontSize: '11px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)' }}>
            <span>📡 {networkErrorNotice}</span>
            <button
              type="button"
              disabled={isRetryingNetwork}
              onClick={handleRetryNetwork}
              style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '4px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
            >
              {isRetryingNetwork ? '...' : t('retryBtn')}
            </button>
          </div>
        )}

        {toastMessage && (
          <div
            onClick={() => {
              if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
              setToastMessage(null);
            }}
            style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 54px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 32px)', background: 'rgba(15,23,42,0.92)', color: '#fff', padding: '7px 16px', borderRadius: '20px', zIndex: 99999, fontSize: '12px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 6px 20px rgba(0,0,0,0.22)', backdropFilter: 'blur(6px)', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {toastMessage}
          </div>
        )}

        {fullscreenMediaInfo && (() => {
          const curItem = fullscreenMediaInfo.items[fullscreenMediaInfo.index] || fullscreenMediaInfo.items[0];
          const totalItems = fullscreenMediaInfo.items.length;
          return (
            <div
              onTouchStart={(e) => {
                if (e.touches.length === 1) {
                  fullscreenSwipeStartXRef.current = e.touches[0].clientX;
                }
              }}
              onTouchEnd={(e) => {
                if (fullscreenSwipeStartXRef.current === null || totalItems <= 1) return;
                const endX = e.changedTouches[0]?.clientX ?? fullscreenSwipeStartXRef.current;
                const deltaX = endX - fullscreenSwipeStartXRef.current;
                fullscreenSwipeStartXRef.current = null;
                if (deltaX > 45) {
                  setFullscreenMediaInfo((prev) =>
                    prev
                      ? { ...prev, index: (prev.index - 1 + totalItems) % totalItems }
                      : null
                  );
                } else if (deltaX < -45) {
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
                  zIndex: 10,
                }}
              >
                <span style={{ color: '#ffffff', fontSize: '12px', fontWeight: 'bold', background: 'rgba(15,23,42,0.75)', padding: '6px 12px', borderRadius: '16px' }}>
                  {fullscreenMediaInfo.title} {totalItems > 1 ? `(${fullscreenMediaInfo.index + 1}/${totalItems})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setFullscreenMediaInfo(null)}
                  style={{
                    background: 'rgba(255,255,255,0.2)',
                    color: '#ffffff',
                    border: '1px solid rgba(255,255,255,0.35)',
                    borderRadius: '20px',
                    padding: '7px 14px',
                    fontSize: '12px',
                    fontWeight: '900',
                    cursor: 'pointer',
                  }}
                >
                  ✕ {t('close')}
                </button>
              </div>

              {curItem.fileType === 'video' ? (
                <video
                  src={curItem.fileUrl}
                  poster={resolveMediaSrc(curItem.thumbUrl, '', fullscreenMediaInfo.title, true)}
                  controls
                  autoPlay
                  loop
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <img
                  src={resolveMediaSrc(curItem.fileUrl, curItem.thumbUrl, fullscreenMediaInfo.title, false)}
                  alt={fullscreenMediaInfo.title}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(fullscreenMediaInfo.title, false);
                  }}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              )}

              {totalItems > 1 && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: 'calc(env(safe-area-inset-bottom, 0px) + 22px)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    background: 'rgba(15,23,42,0.8)',
                    padding: '8px 16px',
                    borderRadius: '24px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setFullscreenMediaInfo((prev) =>
                        prev ? { ...prev, index: (prev.index - 1 + totalItems) % totalItems } : null
                      )
                    }
                    style={{ background: 'transparent', color: '#fff', border: 'none', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    ◀
                  </button>
                  <span style={{ color: '#e2e8f0', fontSize: '11px', fontWeight: 'bold' }}>
                    {fullscreenMediaInfo.index + 1} / {totalItems}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFullscreenMediaInfo((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % totalItems } : null
                      )
                    }
                    style={{ background: 'transparent', color: '#fff', border: 'none', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    ▶
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {isNotificationsOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 100015, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '82vh', overflowY: 'auto', padding: '20px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✉️</h3>
                <button
                  type="button"
                  onClick={() => setIsNotificationsOpen(false)}
                  style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}
                >
                  ✕
                </button>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '10px 12px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '900' }}>{t('notifSettingLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>{t('notifSettingDesc')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNotificationsEnabled((prev) => !prev);
                    showToast(!notificationsEnabled ? '✉️ ON' : '🔕 OFF');
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '16px',
                    border: 'none',
                    background: notificationsEnabled ? PIN_BLUE_COLOR : '#cbd5e1',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: '900',
                    cursor: 'pointer',
                  }}
                >
                  {notificationsEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '12px', padding: '10px 12px', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('deviceBannerLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#475569' }}>{t('deviceBannerDesc')}</div>
                </div>
                <button
                  type="button"
                  onClick={handleRequestDeviceNotificationPermission}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '14px',
                    border: 'none',
                    background: browserNotifPermission === 'granted' ? '#10b981' : PIN_BLUE_COLOR,
                    color: '#ffffff',
                    fontSize: '10px',
                    fontWeight: '900',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {browserNotifPermission === 'granted' ? '✓' : t('next')}
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {notificationsList.map((n) => {
                  const iconMap: Record<NotificationKind, string> = {
                    like: '❤️',
                    comment: '💬',
                    friend_request: '🤝',
                    mention: '📢',
                    action: '✨',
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
                        <span style={{ fontSize: '12px', fontWeight: '900', color: PIN_BLUE_COLOR }}>
                          {iconMap[n.kind]} {n.title}
                        </span>
                        <span style={{ fontSize: '10px', color: '#94a3b8' }}>{n.createdAt}</span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#0f172a', lineHeight: '1.4' }}>{n.body}</div>
                    </div>
                  );
                })}
                {notificationsList.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '28px', color: '#64748b', fontSize: '12px' }}>
                    📭
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <input type="file" ref={profileAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={onboardingAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={appendMoreMediaInputRef} accept="image/*,video/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />

        {isTransferModalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100025, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR }}>🔄 引き継ぎコード入力・復元</h3>
                <button type="button" onClick={() => setIsTransferModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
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
                        showToast('📋 WAP1');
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
                      💾 {t('exportMap')}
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
        ```tsx
        {blockStageInfo && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100008, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
                  {t('blockUser')} ({blockStageInfo.stage}/2)
                </h3>
                <button
                  type="button"
                  onClick={() => setBlockStageInfo(null)}
                  style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}
                >
                  ✕
                </button>
              </div>

              {blockStageInfo.stage === 1 ? (
                <>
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

                  <input
                    type="text"
                    maxLength={100}
                    placeholder={t('bioLabel')}
                    value={blockStageInfo.note}
                    onChange={(e) => setBlockStageInfo((prev) => (prev ? { ...prev, note: e.target.value } : null))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', marginBottom: '14px', boxSizing: 'border-box' }}
                  />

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
                    <b>{blockStageInfo.targetDisplayName}</b>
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

        {editingSpot && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100006, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '20px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✏️ {t('editProfileBtn')}</h3>
                <button type="button" onClick={() => setEditingSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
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
                        padding: '8px 4px',
                        borderRadius: '10px',
                        border: `2px solid ${active ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                        background: active ? '#f0f9ff' : '#ffffff',
                        color: active ? PIN_BLUE_COLOR : '#64748b',
                        fontWeight: 'bold',
                        fontSize: '11px',
                        cursor: 'pointer',
                      }}
                    >
                      {emoji} {t(labelKey)}
                    </button>
                  );
                })}
              </div>

              <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', display: 'flex', gap: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editHasParking} onChange={(e) => setEditHasParking(e.target.checked)} />
                  <span>🅿️ {t('parkingOk')}</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editIsPetFriendly} onChange={(e) => setEditIsPetFriendly(e.target.checked)} />
                  <span>🐕 {t('petOk')}</span>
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
                  style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}
                >
                  ✕
                </button>
              </div>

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

              <input
                type="text"
                maxLength={120}
                placeholder={t('bioLabel')}
                value={reportDetailNote}
                onChange={(e) => setReportDetailNote(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', marginBottom: '14px', boxSizing: 'border-box' }}
              />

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
                  {t('reportSpot')}
                </button>
              </div>
            </div>
          </div>
        )}

        {isModeSelectScreenOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100002, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <button
                type="button"
                aria-label={t('back')}
                onClick={() => setIsModeSelectScreenOpen(false)}
                style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '7px 12px', fontSize: '15px', fontWeight: '900', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                ←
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
                        padding: '14px 12px',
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
                        <span style={{ fontSize: '18px' }}>{emoji}</span>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(labelKey)}</span>
                      </span>
                      <span>{isSelected ? '✓' : ''}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setFilterPetOk((prev) => !prev)}
                  style={{
                    padding: '14px 12px',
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
                    <span style={{ fontSize: '18px' }}>🐕</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('petOk')}</span>
                  </span>
                  <span>{filterPetOk ? '✓' : ''}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterParkingOk((prev) => !prev)}
                  style={{
                    padding: '14px 12px',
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
                    <span style={{ fontSize: '18px' }}>🅿️</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('parkingOk')}</span>
                  </span>
                  <span>{filterParkingOk ? '✓' : ''}</span>
                </button>
              </div>

              <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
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
                    {showOtherSeasons ? '✓' : '🔄'}
                  </button>
                </div>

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
                  <button onClick={() => setOnboardingStep(2)} style={{ width: '100%', padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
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
                    <button onClick={() => setOnboardingStep(1)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('back')}
                    </button>
                    <button onClick={() => setOnboardingStep(3)} style={{ flex: 2, padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('next')}
                    </button>
                  </div>
                </div>
              )}

              {onboardingStep === 3 && (() => {
                const isUserNameValid = currentUserNameCheck.ok;
                const isNicknameValid = nickname.trim().length >= 1 && nickname.trim().length <= 20;
                const canProceedStep3 = isUserNameValid && isNicknameValid;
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
                        🔄 引き継ぎコードをお持ちの方
                      </button>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
                      <div
                        onClick={() => onboardingAvatarInputRef.current?.click()}
                        style={{
                          width: '68px', height: '68px', borderRadius: '50%',
                          background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                          color: '#fff', fontSize: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          boxShadow: '0 6px 16px rgba(2,132,199,0.3)', cursor: 'pointer', position: 'relative', overflow: 'hidden'
                        }}
                      >
                        {!userAvatar && <span>👤</span>}
                      </div>
                    </div>

                    <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('userNameLabel')}</label>
                    <input
                      type="text"
                      maxLength={20}
                      placeholder="wap_travel"
                      value={userName}
                      onChange={(e) => setUserName(e.target.value)}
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
                      placeholder={t('nicknameLabel')}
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
                      <button onClick={() => setOnboardingStep(2)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                        {t('back')}
                      </button>
                      <button
                        disabled={!canProceedStep3}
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
                          cursor: canProceedStep3 ? 'pointer' : 'not-allowed',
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
                    <button onClick={() => setOnboardingStep(3)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('back')}
                    </button>
                    <button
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

        {isLocationGuideOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 99990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '20px', maxWidth: '380px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', textAlign: 'center' }}>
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

        {isEditProfileOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '20px', maxWidth: '380px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>{t('editProfileBtn')}</h3>
                <button onClick={() => setIsEditProfileOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                <div
                  onClick={() => profileAvatarInputRef.current?.click()}
                  style={{
                    width: '64px', height: '64px', borderRadius: '50%',
                    background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                    color: '#fff', fontSize: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', position: 'relative', overflow: 'hidden', boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
                  }}
                >
                  {!userAvatar && <span>👤</span>}
                </div>
              </div>

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>{t('userNameLabel')}</label>
              <input
                type="text"
                maxLength={20}
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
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
                disabled={!currentUserNameCheck.ok || nickname.trim().length < 1}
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

        {isMyQrOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '340px', width: '100%', padding: '26px 20px', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '18px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('myQrCode')}</h3>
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
                    showToast(`📋 ${myFriendCode}`);
                  }}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  📋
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
              <h3 style={{ margin: '0 0 12px 0', fontSize: '18px', fontWeight: '900', color: '#38bdf8' }}>{t('scanQrCode')}</h3>

              {scannerError && (
                <div style={{ fontSize: '11px', color: '#f43f5e', background: 'rgba(244,63,94,0.15)', padding: '8px', borderRadius: '8px', marginBottom: '10px', lineHeight: '1.4' }}>
                  {scannerError}
                </div>
              )}

              <div style={{ width: '210px', height: '210px', margin: '0 auto 12px auto', border: '2px solid #38bdf8', borderRadius: '20px', overflow: 'hidden', background: '#000', position: 'relative' }}>
                <div ref={scannerRef} style={{ width: '100%', height: '100%' }}></div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'inline-block', padding: '7px 14px', background: PIN_BLUE_COLOR, color: '#fff', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                  📁 QR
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
                          showWarning('⚠️ QR');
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
                    {isAddingFriend ? '...' : t('next')}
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
                  🗑️ {t('deleteAccountBtn')}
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

        {isMultiPostsModalOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100001, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '52px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setIsMultiPostsModalOpen(false);
                  setMultiPostSearchKeyword('');
                }}
                style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '6px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                ← {t('back')}
              </button>

              <div style={{ fontSize: '14px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                📍 ({sortedAndFilteredMultiPosts.length})
              </div>

              <select
                value={multiPostSortType}
                onChange={(e) => setMultiPostSortType(e.target.value as MultiPostSortType)}
                style={{ padding: '6px 8px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                <option value="newest">🕒</option>
                <option value="likes">❤️ {t('savesLabel')}</option>
                <option value="views">👀 Views</option>
              </select>
            </div>

            <div style={{ padding: '8px 12px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
              <input
                type="text"
                placeholder={t('searchPlaceholder')}
                value={multiPostSearchKeyword}
                onChange={(e) => setMultiPostSearchKeyword(e.target.value)}
                style={{ width: '100%', padding: '7px 12px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '14px', outline: 'none', boxSizing: 'border-box', touchAction: 'manipulation' }}
              />
            </div>

            <div className="scrollable-content" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 12px', paddingBottom: 'calc(44px + env(safe-area-inset-bottom, 0px))', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gridAutoRows: 'calc((100dvh - 156px) / 2)', gap: '10px', alignContent: 'start', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>
              {sortedAndFilteredMultiPosts.map(spot => {
                const thumbSrc = resolveSpotThumbnailSrc(spot);
                const spotAvSrc = getSpotAvatarSrc(spot);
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
                          (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || spot.cityName || 'WAP', spot.fileType === 'video');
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
                      <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>❤️ {spot.savedCount} ・ 👀 {spot.viewsCount}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {selectedCalendarDate && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '380px', width: '100%', maxHeight: '80vh', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>📅 {selectedCalendarDate}</h3>
                <button onClick={() => setSelectedCalendarDate(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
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
                    return <div style={{ textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>📭</div>;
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
                        <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {s.cityName} ・ {getSpotPhotoDateKey(s)}</div>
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

        <header style={{ height: '48px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: headerBgColor, color: headerTextColor, borderBottom: '1px solid #e2e8f0', flexShrink: 0, zIndex: 100, touchAction: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
            <button onClick={() => setIsSettingsOpen(true)} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', padding: '4px', flexShrink: 0, color: headerTextColor }}>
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
              style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '3px 4px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', maxWidth: '140px', textOverflow: 'ellipsis' }}
            >
              {Object.entries(COUNTRIES).map(([code, c]) => (
                <option key={code} value={code}>
                  {c.flag} {getLocalizedLabelText(c.names, userLangCode)} ({c.region})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              aria-label="Notifications"
              title="Notifications"
              onClick={handleOpenNotificationsModal}
              style={{
                width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', borderRadius: '50%',
                background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
                fontSize: '14px', fontWeight: 'bold', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative', touchAction: 'manipulation'
              }}
            >
              <span>✉️</span>
              {notificationsEnabled && unreadNotificationCount > 0 && (
                <span style={{ position: 'absolute', top: '-3px', right: '-3px', background: '#ef4444', color: '#fff', borderRadius: '999px', padding: '1px 4px', fontSize: '9px', fontWeight: '900', lineHeight: '1.1' }}>
                  {Math.min(99, unreadNotificationCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label={t('retryBtn')}
              title={t('retryBtn')}
              disabled={isRefreshingLatest}
              onClick={handleHeaderLatestReload}
              style={{
                width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', borderRadius: '50%',
                background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
                fontSize: '14px', fontWeight: 'bold', cursor: isRefreshingLatest ? 'default' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, touchAction: 'manipulation'
              }}
            >
              <span style={{ display: 'inline-block', transform: isRefreshingLatest ? 'rotate(180deg)' : 'none', transition: 'transform 0.35s ease' }}>
                🔄
              </span>
            </button>

            <button
              onClick={() => setCurrentTab('profile')}
              style={{
                width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', borderRadius: '50%',
                background: userAvatar ? `url(${userAvatar}) center/cover` : PIN_BLUE_COLOR,
                color: '#fff', border: 'none', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', position: 'relative'
              }}
            >
              {!userAvatar && '👤'}
              {receivedFriendRequests.length > 0 && (
                <span style={{ position: 'absolute', top: '-2px', right: '-2px', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444', border: '1.5px solid #fff' }} />
              )}
            </button>
          </div>
        </header>
        ```tsx
        <div style={{ flex: 1, minHeight: 0, height: 'calc(100dvh - 48px - env(safe-area-inset-top, 0px))', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', padding: 0, margin: 0, boxSizing: 'border-box' }}>

          {/* マップタブ */}
          <div style={{ display: currentTab === 'map' ? 'flex' : 'none', flexDirection: 'column', height: '100%', width: '100%', flex: 1, minHeight: 0, position: 'relative', background: getMapContainerBgColor(mapTheme), border: 'none', boxSizing: 'border-box' }}>
            <div style={{ position: 'absolute', top: '10px', left: '12px', right: '12px', zIndex: 500, display: 'flex', flexDirection: 'column', gap: '6px', pointerEvents: 'none', boxSizing: 'border-box' }}>
              <div style={{ position: 'relative', pointerEvents: 'auto', boxSizing: 'border-box', touchAction: 'auto' }}>
                <form onSubmit={handleJumpLocationSearch} style={{ display: 'flex', gap: '8px', background: 'rgba(255,255,255,0.95)', color: '#000', backdropFilter: 'blur(10px)', padding: '5px 12px', borderRadius: '30px', boxShadow: '0 4px 18px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
                  <input
                    type="text"
                    placeholder={t('searchPlaceholder')}
                    value={mapSearchKeyword}
                    onChange={(e) => setMapSearchKeyword(e.target.value)}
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
                  <div style={{ position: 'absolute', top: '40px', insetInline: 0, background: '#ffffff', color: '#000', borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', overflow: 'hidden', zIndex: 600, border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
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
                    padding: '6px 12px',
                    borderRadius: '20px',
                    border: '1px solid #e2e8f0',
                    background: !isAllModesSelected ? PIN_BLUE_COLOR : 'rgba(255,255,255,0.96)',
                    color: !isAllModesSelected ? '#ffffff' : '#0f172a',
                    fontWeight: 'bold',
                    fontSize: '11px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 'calc(100% - 92px)',
                    pointerEvents: 'auto',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.1)',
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
                isVisibleTab={currentTab === 'map'}
                onMapReady={() => setIsMapReady(true)}
                onMoveEnd={handleMapMoveEnd}
                onSelectSpot={(spot) => {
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
                  setMultiPostsList(groupSpots);
                  setMultiPostSearchKeyword('');
                  setMultiPostSortType('newest');
                  setIsMultiPostsModalOpen(true);
                }}
                onDoubleTap={handleMapDoubleTap}
              />

              <div style={{ position: 'absolute', bottom: '95px', right: '16px', zIndex: 400, display: 'flex', flexDirection: 'column', gap: '8px', boxSizing: 'border-box' }}>
                <button
                  title="GPS"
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
                            setAddressSearchQuery('📍 GPS');
                          }
                          showToast('🎯');
                        },
                        (err) => {
                          console.error(err);
                          setIsLocationGuideOpen(true);
                        },
                        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                      );
                    } else {
                      showWarning('⚠️ GPS');
                    }
                  }}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  🎯
                </button>
                <button
                  title="Zoom"
                  onClick={handleStepZoomOut}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  🪟
                </button>
                <button
                  title={t('exportMap')}
                  disabled={isExportingMap}
                  onClick={handleSaveMyMap}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0f172a', color: '#fff', border: 'none', boxShadow: '0 4px 16px rgba(0,0,0,0.3)', fontSize: '16px', cursor: isExportingMap ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  💾
                </button>
              </div>
            </div>

            <div style={{ position: 'absolute', bottom: '95px', left: '16px', zIndex: 450, boxSizing: 'border-box' }}>
              <label
                style={{
                  padding: '10px 18px',
                  background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#fff',
                  borderRadius: '30px',
                  fontWeight: '900',
                  fontSize: '13px',
                  boxShadow: '0 4px 20px rgba(2,132,199,0.4)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  textAlign: 'center',
                  boxSizing: 'border-box',
                }}
              >
                <span>📷＋</span>
                <span>{t('addPhoto')}</span>
                <input type="file" accept="image/*,video/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} />
              </label>
            </div>
          </div>

          {/* タイムラインタブ */}
          {currentTab === 'timeline' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: isAnyTimelineCommentOpen ? 'hidden' : 'auto', background: '#0f172a', display: 'flex', flexDirection: 'column', scrollSnapType: isAnyTimelineCommentOpen ? 'none' : 'y mandatory', height: '100%', WebkitOverflowScrolling: 'touch', touchAction: isAnyTimelineCommentOpen ? 'none' : 'pan-y', paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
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
                  const inlineDraft = inlineCommentDrafts[spot.id] || '';
                  const latestComments = visibleComments.slice(-2);
                  const authorBadgeText = getSpotAuthorBadgeLabel(spot);
                  const authorHandleText = getSpotAuthorHandleLabel(spot);
                  const spotAvSrc = getSpotAvatarSrc(spot);
                  const mediaItems = getSpotMediaItems(spot);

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
                            spotTitle={spot.title || spot.cityName}
                            isMuted={isTimelineMuted}
                            onToggleMute={() => setIsTimelineMuted((prev) => !prev)}
                          />
                        ) : (
                          <img
                            src={resolveMediaSrc(spot.fileUrl, spot.thumbUrl, spot.title || spot.cityName || 'WAP', false)}
                            alt={spot.title}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || spot.cityName || 'WAP', false);
                            }}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            loading="lazy"
                          />
                        )}
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 55%, rgba(0,0,0,0.2) 100%)', pointerEvents: 'none' }}></div>
                      </div>

                      <div style={{ position: 'absolute', bottom: '92px', left: '14px', right: '76px', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontSize: '10px', color: '#cbd5e1' }}>
                              📍 {spot.cityName} ・ {getSpotPhotoDateKey(spot)}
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
                                🚨
                              </button>
                              {spot.userId !== 'user-official' && (
                                <button
                                  type="button"
                                  onClick={() => startTwoStageBlockUser(spot.userId, spot.userName)}
                                  style={{ background: 'rgba(15,23,42,0.75)', color: '#e2e8f0', border: '1px solid rgba(148,163,184,0.45)', borderRadius: '8px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                >
                                  🚫
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <h3 style={{ margin: '0 0 3px 0', fontSize: '15px', fontWeight: 'bold' }}>{spot.title}</h3>
                        {spot.description && (
                          <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#e2e8f0', lineHeight: '1.35' }}>{spot.description}</p>
                        )}

                        <div style={{ background: 'rgba(255,255,255,0.95)', color: '#0f172a', borderRadius: '14px', padding: '8px 10px', boxShadow: '0 6px 20px rgba(0,0,0,0.35)' }}>
                          {latestComments.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '6px' }}>
                              {latestComments.map((c) => {
                                const cNick = getCommentDisplayName(c, spot);
                                const isAuthor = isAuthorOfSpot(c, spot);
                                const cAvSrc = getCommentAvatarSrc(c);
                                return (
                                  <div key={c.id} style={{ fontSize: '11px', color: '#1e293b' }}>
                                    {isAuthor && (
                                      <div style={{ fontSize: '9px', fontWeight: '900', color: PIN_BLUE_COLOR, lineHeight: '1.1' }}>
                                        ✓
                                      </div>
                                    )}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: cAvSrc ? `url(${cAvSrc}) center/cover` : PIN_BLUE_COLOR, color: '#fff', fontSize: '9px', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                                        {!cAvSrc && cNick.charAt(0)}
                                      </span>
                                      <b>{cNick}:</b> {c.text}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleAddComment(spot.id, inlineDraft, true);
                            }}
                            style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
                          >
                            <input
                              type="text"
                              placeholder={t('inlineCommentPlaceholder')}
                              value={inlineDraft}
                              onFocus={() => setIsKeyboardOpen(true)}
                              onBlur={() => setTimeout(() => setIsKeyboardOpen(false), 120)}
                              onChange={(e) =>
                                setInlineCommentDrafts((prev) => ({ ...prev, [spot.id]: e.target.value }))
                              }
                              style={{ flex: 1, padding: '7px 11px', borderRadius: '18px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '13px', outline: 'none' }}
                            />
                            <button
                              type="submit"
                              style={{ padding: '7px 12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '18px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                            >
                              {t('commentSend')}
                            </button>
                          </form>
                        </div>
                      </div>

                      <div style={{ position: 'absolute', right: '14px', bottom: '175px', display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleToggleLike(spot.id)}
                          style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '26px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                        >
                          <span>{likedSpotIds.includes(spot.id) ? '❤️' : '🤍'}</span>
                          <span style={{ fontSize: '11px', fontWeight: 'bold' }}>{spot.savedCount}</span>
                        </button>

                        <button
                          onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: !prev[spot.id] }))}
                          style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '24px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                        >
                          <span>💬</span>
                          <span style={{ fontSize: '11px', fontWeight: 'bold' }}>{visibleComments.length}</span>
                        </button>
                      </div>

                      {isCommentsOpen && (
                        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 99990, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', touchAction: 'none' }} onClick={(e) => { e.stopPropagation(); setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false })); }}>
                          <div style={{ background: '#ffffff', color: '#0f172a', width: '100%', maxHeight: '72vh', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', display: 'flex', flexDirection: 'column', boxShadow: '0 -10px 40px rgba(0,0,0,0.3)', padding: '16px', paddingBottom: isKeyboardOpen ? '16px' : 'calc(92px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', touchAction: 'pan-y' }} onClick={(e) => e.stopPropagation()}>
                            <div style={{ width: '40px', height: '4px', background: '#cbd5e1', borderRadius: '2px', alignSelf: 'center', marginBottom: '12px' }}></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: '#0f172a' }}>💬 ({visibleComments.length})</h3>
                              <button onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false }))} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748b', touchAction: 'manipulation' }}>✕</button>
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
                                            ✓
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
                                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: '12px' }}>💬</div>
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
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <h2 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px' }}>🏆 {t('ranking')}</h2>
              {rankingSpots.map((s, i) => {
                const distBadge = getSpotDistanceBadgeText(s);
                return (
                  <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ padding: '12px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '12px', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontSize: '16px', fontWeight: 'bold', width: '24px' }}>#{i + 1}</span>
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
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{s.title}</div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>
                        📍 {s.cityName}
                        {distBadge ? ` (${distBadge})` : ''}
                        {s.hasParking ? ` | 🅿️ ${t('parkingOk')}` : ''}
                        {s.isPetFriendly ? ` | 🐕 ${t('petOk')}` : ''}
                        {' | 👀 '}{s.viewsCount}{' | ❤️ '}{s.savedCount}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* マイページタブ */}
          {currentTab === 'profile' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <div style={{ background: '#f8fafc', borderRadius: '20px', padding: '20px', border: '1px solid #e2e8f0', textAlign: 'center', boxSizing: 'border-box', marginBottom: '12px' }}>
                <div
                  onClick={() => profileAvatarInputRef.current?.click()}
                  style={{ width: '70px', height: '70px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px auto', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}
                >
                  {!userAvatar && <span>👤</span>}
                </div>
                <h2 style={{ margin: '0 0 2px 0', fontSize: '18px' }}>{displayName}</h2>
                {userName && (
                  <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', marginBottom: '6px' }}>@{userName}</div>
                )}
                <span style={{ fontSize: '11px', background: userRank.color, color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold', display: 'inline-block', marginBottom: '6px' }}>{userRank.title}</span>
                <p style={{ margin: '0 0 10px 0', fontSize: '12px', color: '#64748b' }}>{userBio}</p>

                <div
                  onClick={() => {
                    navigator.clipboard?.writeText(myFriendCode);
                    showToast(`📋 ${myFriendCode}`);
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
                            handleDeleteMySpot(s.id);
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
                      {isAddingFriend ? '...' : t('next')}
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
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelOrDeclineFriendRequest(req, false)}
                        style={{ padding: '6px 8px', background: '#f1f5f9', color: '#64748b', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}

                  {sentFriendRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', padding: '8px 10px', borderRadius: '10px', border: '1px solid #e2e8f0' }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 'bold' }}>{req.name}</div>
                        <div style={{ fontSize: '10px', color: '#64748b' }}>{req.friendCode}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCancelOrDeclineFriendRequest(req, true)}
                        style={{ padding: '5px 9px', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        ✕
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

        {/* ボトムナビゲーション */}
        {!isMultiPostsModalOpen && !isModeSelectScreenOpen && !isKeyboardOpen && pendingUploads.length === 0 && !selectedSpot && (
          <nav style={{ position: 'fixed', bottom: '12px', left: '16px', right: '16px', maxWidth: '420px', margin: '0 auto', height: '60px', background: 'rgba(255, 255, 255, 0.98)', backdropFilter: 'blur(12px)', border: '1px solid #cbd5e1', borderRadius: '30px', boxShadow: '0 8px 30px rgba(0, 0, 0, 0.2)', display: 'flex', justifyContent: 'space-around', alignItems: 'center', zIndex: 99999, boxSizing: 'border-box', padding: '0 8px', touchAction: 'manipulation' }}>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('map'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'map' ? 'bold' : 'normal', color: currentTab === 'map' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>🗺️</span><span>{t('map')}</span>
            </button>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('timeline'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'timeline' ? 'bold' : 'normal', color: currentTab === 'timeline' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>🗓️</span><span>{t('feed')}</span>
            </button>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('ranking'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'ranking' ? 'bold' : 'normal', color: currentTab === 'ranking' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>🏆</span><span>{t('ranking')}</span>
            </button>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('profile'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'profile' ? 'bold' : 'normal', color: currentTab === 'profile' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation', position: 'relative' }}>
              <span style={{ fontSize: '20px' }}>👤</span><span>{t('profile')}</span>
              {receivedFriendRequests.length > 0 && (
                <span style={{ position: 'absolute', top: '4px', right: '22%', width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }} />
              )}
            </button>
          </nav>
        )}

      </div>
    </>
  );
}
```tsx
        {isSettingsOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 6000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '400px', width: '100%', maxHeight: '85vh', overflowY: 'auto', touchAction: 'pan-y' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>{t('settings')}</h3>
                <button onClick={() => setIsSettingsOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '8px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 'bold' }}>{t('notifSettingLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>{t('notifSettingDesc')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNotificationsEnabled((prev) => !prev);
                    showToast(!notificationsEnabled ? '✉️ ON' : '🔕 OFF');
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '14px',
                    border: 'none',
                    background: notificationsEnabled ? PIN_BLUE_COLOR : '#cbd5e1',
                    color: '#fff',
                    fontSize: '11px',
                    fontWeight: '900',
                    cursor: 'pointer',
                  }}
                >
                  {notificationsEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f0f9ff', padding: '10px 12px', borderRadius: '10px', border: '1px solid #bae6fd', marginBottom: '12px', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 'bold', color: PIN_BLUE_COLOR }}>{t('deviceBannerLabel')}</div>
                  <div style={{ fontSize: '10px', color: '#475569' }}>{t('deviceBannerDesc')}</div>
                </div>
                <button
                  type="button"
                  onClick={handleRequestDeviceNotificationPermission}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '12px',
                    border: 'none',
                    background: browserNotifPermission === 'granted' ? '#10b981' : PIN_BLUE_COLOR,
                    color: '#fff',
                    fontSize: '10px',
                    fontWeight: '900',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {browserNotifPermission === 'granted' ? '✓' : t('next')}
                </button>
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
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('baseCountrySetting')} ({Object.keys(COUNTRIES).length})</label>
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
                            showToast('✓');
                          }}
                          style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          ✕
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
                  onClick={handleDeleteAccountAndPosts}
                  style={{ padding: '10px', background: '#fef2f2', color: '#ef4444', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: isDeletingAccount ? 'not-allowed' : 'pointer', textAlign: 'center' }}
                >
                  {isDeletingAccount ? '...' : t('deleteAccountBtn')}
                </button>
              </div>

              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  showToast('✓');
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
              <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', fontWeight: 'bold' }}>{t('eulaTitle')}</h3>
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
              {t('guideFullText')}
              <button onClick={() => setIsGuideModalOpen(false)} style={{ width: '100%', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', marginTop: '16px' }}>
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {selectedSpot && (() => {
          const detailMediaItems = getSpotMediaItems(selectedSpot);
          const safeIdx = activeMediaIndex % detailMediaItems.length;
          const currentMedia = detailMediaItems[safeIdx] || detailMediaItems[0];
          const spotAvSrc = getSpotAvatarSrc(selectedSpot);
          const captionSourceText =
            (currentMedia?.description || selectedSpot.description || selectedSpot.title || '').trim();
          const displayedCaptionText =
            translatedDescriptions[selectedSpot.id] || captionSourceText;

          return (
            <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 2000, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box', paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
              <div style={{ height: '48px', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', zIndex: 10, boxSizing: 'border-box', gap: '6px', flexShrink: 0 }}>
                <button onClick={() => setSelectedSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}>
                  ← {t('back')}
                </button>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {isMyOwnedSpot(selectedSpot) ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStartEditMySpot(selectedSpot)}
                        style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMySpot(selectedSpot.id)}
                        style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        🗑️
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => openReportModalForSpot(selectedSpot)}
                        style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fee2e2', borderRadius: '8px', padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        {t('reportSpot')}
                      </button>
                      {selectedSpot.userId !== 'user-official' && (
                        <button
                          onClick={() => startTwoStageBlockUser(selectedSpot.userId, selectedSpot.userName)}
                          style={{ background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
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
                    const labelSeed = selectedSpot.title || selectedSpot.cityName || 'WAP';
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
                    📍 {selectedSpot.cityName} ・ {getSpotPhotoDateKey(selectedSpot)} ・ {selectedSpot.userName}
                  </span>
                  {getSpotDistanceBadgeText(selectedSpot) && (
                    <span style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, padding: '3px 9px', borderRadius: '10px', fontWeight: '900', fontSize: '11px' }}>
                      📏 {getSpotDistanceBadgeText(selectedSpot)}
                    </span>
                  )}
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
                    {translatingSpotIds[selectedSpot.id] ? '...' : t('translate')}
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
                    {selectedSpot.hasParking && (
                      <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                        🅿️ {t('parkingOk')}
                      </div>
                    )}
                    {selectedSpot.isPetFriendly && (
                      <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                        🐕 {t('petOk')}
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
                            💬 ({visibleDetailComments.length})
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
                                      ✓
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
                  📷 ({currentUploadIndex + 1}/{pendingUploads.length})
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px 10px', borderRadius: '20px' }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {!userAvatar && displayName.charAt(0)}
                  </div>
                  <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a' }}>{displayName}</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px', touchAction: 'manipulation' }}>
                <button
                  type="button"
                  onClick={() => appendMoreMediaInputRef.current?.click()}
                  style={{ flex: 1, padding: '7px 10px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  ＋ {t('addPhoto')}
                </button>
                {pendingUploads.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSeparateCaptionsMode(prev => !prev)}
                    style={{
                      flex: 1,
                      padding: '7px 10px',
                      background: separateCaptionsMode ? PIN_BLUE_COLOR : '#f8fafc',
                      color: separateCaptionsMode ? '#ffffff' : '#0f172a',
                      border: `1px solid ${separateCaptionsMode ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                      borderRadius: '8px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      touchAction: 'manipulation'
                    }}
                  >
                    {separateCaptionsMode ? '✓' : '✏️'}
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
                      objectFit: 'cover',
                      transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                      transformOrigin: 'center center',
                      transition: isDraggingRef.current ? 'none' : 'transform 0.2s ease-out'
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
                      objectFit: 'cover',
                      transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                      transformOrigin: 'center center',
                      transition: isDraggingRef.current ? 'none' : 'transform 0.2s ease-out'
                    }}
                  />
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px', background: '#f8fafc', padding: '6px 10px', borderRadius: '8px', border: '1px solid #e2e8f0', touchAction: 'manipulation' }}>
                <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>
                  📸 {pendingUploads[currentUploadIndex].dateTime || formatZeroPaddedDate(nowDateObj)}
                </span>
                <button
                  type="button"
                  onClick={resetPreviewToSafeCenter}
                  style={{ background: '#e2e8f0', border: 'none', borderRadius: '6px', padding: '0 8px', height: '28px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  {t('clearModesBtn')}
                </button>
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
                                padding: '8px 4px',
                                borderRadius: '10px',
                                border: `2px solid ${isSelected ? themeAccent : '#e2e8f0'}`,
                                background: isSelected ? '#f0f9ff' : '#ffffff',
                                color: isSelected ? themeAccent : '#64748b',
                                fontWeight: 'bold',
                                fontSize: '11px',
                                cursor: 'pointer',
                                touchAction: 'manipulation'
                              }}
                            >
                              {emoji} {t(labelKey)}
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
                            {postShowAllSeasons ? '✓' : '🔄'}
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
                          checked={pendingUploads[currentUploadIndex].hasParking}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, hasParking: checked } : item));
                          }}
                        />
                        <span>🅿️ {t('parkingOk')}</span>
                      </label>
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
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder={t('nicknameLabel')}
                    value={pendingUploads[currentUploadIndex].title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, title: val } : item));
                    }}
                    style={{ width: '100%', padding: '8px 10px', marginTop: '3px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />

                  <textarea
                    rows={2}
                    placeholder={t('bioLabel')}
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
                  <input
                    type="text"
                    placeholder={t('searchPlaceholder')}
                    value={addressSearchQuery}
                    onChange={(e) => setAddressSearchQuery(e.target.value)}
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
                    <input type="number" step="any" placeholder="lat" value={manualLat} onChange={(e) => setManualLat(e.target.value)} style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }} />
                    <input type="number" step="any" placeholder="lon" value={manualLon} onChange={(e) => setManualLon(e.target.value)} style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }} />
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
                    ? '...'
                    : currentUploadIndex + 1 < pendingUploads.length
                      ? `${t('next')} ➡️`
                      : `${t('saveProfileBtn')} 🚀`}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </>
  );
}
