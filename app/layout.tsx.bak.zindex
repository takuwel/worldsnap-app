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

function isBase64DataUrl(url?: string): boolean {
  if (!url) return false;
  const u = url.trim().toLowerCase();
  return u.startsWith('data:image/jpeg') || u.startsWith('data:image/png') || u.startsWith('data:image/webp') || u.startsWith('data:image/gif') || u.startsWith('data:video/');
}

function stripBase64FromUrl(url: string | undefined, fallbackLabel: string, isVideo = false): string {
  if (!url || !url.trim()) return createCustomSpotPlaceholder(fallbackLabel, isVideo);
  if (isBase64DataUrl(url) || isBlobUrl(url)) {
    return createCustomSpotPlaceholder(fallbackLabel, isVideo);
  }
  return url;
}

function sanitizeSpotsForLocalStorage(spotList: Spot[]): Spot[] {
  return spotList
    .filter((sp) => hasRealMediaOrValidSpot(sp))
    .slice(0, 400)
    .map((sp) => {
      const label = formatSpotAddressDisplay(sp) || sp.title || 'WAP';
      const isVid = sp.fileType === 'video';
      const cleanFileUrl = stripBase64FromUrl(sp.fileUrl, label, isVid);
      const cleanThumbUrl = stripBase64FromUrl(sp.thumbUrl, label, isVid);
      const cleanMediaList = Array.isArray(sp.mediaList)
        ? sp.mediaList.map((m) => {
            const mVid = m.fileType === 'video';
            return {
              ...m,
              fileUrl: stripBase64FromUrl(m.fileUrl, m.title || label, mVid),
              thumbUrl: stripBase64FromUrl(m.thumbUrl, m.title || label, mVid),
            };
          })
        : undefined;
      return {
        ...sp,
        userAvatar: isBase64DataUrl(sp.userAvatar) ? '' : (sp.userAvatar || ''),
        fileUrl: cleanFileUrl,
        thumbUrl: cleanThumbUrl,
        mediaList: cleanMediaList,
      };
    });
}

function saveSpotsSafelyToLocalStorage(spotList: Spot[]) {
  if (typeof window === 'undefined') return;
  try {
    const sanitized = sanitizeSpotsForLocalStorage(spotList);
    if (sanitized.length === 0) {
      localStorage.removeItem('wap_local_spots_v13');
      return;
    }
    localStorage.setItem('wap_local_spots_v13', JSON.stringify(sanitized));
  } catch {
    try {
      const minimal = sanitizeSpotsForLocalStorage(spotList).slice(0, 120);
      localStorage.setItem('wap_local_spots_v13', JSON.stringify(minimal));
    } catch {}
  }
}

const IOS_INFO_PLIST_DESCRIPTIONS = {
  NSLocationWhenInUseUsageDescription:
    '周辺の旅のスポットを検索・表示し、現在地を中心にマップを表示するために位置情報を利用します',
  NSCameraUsageDescription:
    '旅の写真・動画の撮影やQRコードのスキャンによるフレンド追加のためにカメラを利用します',
  NSPhotoLibraryUsageDescription:
    '旅のスポット投稿やプロフィール設定、QRコード画像読み取りのために写真・動画ライブラリを利用します',
} as const;

const REPORT_REASONS = [
  { id: 'spam_scam', label: 'スパム・詐欺・外部誘導' },
  { id: 'harassment', label: '暴言・誹謗中傷・嫌がらせ' },
  { id: 'sexual_inappropriate', label: '性的・露骨・不適切な表現' },
  { id: 'illegal_danger', label: '違法行為・危険・自傷・暴力' },
  { id: 'privacy_copyright', label: '個人情報・著作権・権利侵害' },
  { id: 'other', label: 'その他' },
] as const;

export type ReportReasonId = (typeof REPORT_REASONS)[number]['id'];

const BLOCK_REASONS = [
  { id: 'spam', label: 'スパム・宣伝・外部誘導が多い' },
  { id: 'harassment', label: '不快なコメント・嫌がらせ・暴言' },
  { id: 'inappropriate_content', label: '不適切な写真・動画・投稿内容' },
  { id: 'other', label: 'その他（関わりたくない）' },
] as const;

export type BlockReasonId = (typeof BLOCK_REASONS)[number]['id'];

export type NotificationKind = 'like' | 'comment' | 'friend_request' | 'mention' | 'action' | 'ranking' | 'report';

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

function formatSpotAddressDisplay(
  spot: Partial<Spot> | null | undefined,
  langCode = 'ja',
  fallbackCountryCode = 'JP'
): string {
  const code = (spot?.countryCode || fallbackCountryCode || 'JP').trim();
  const countryInfo = COUNTRIES[code] || COUNTRIES.JP;
  const countryLabel = countryInfo
    ? getLocalizedLabelText(countryInfo.names, langCode)
    : '日本';

  const rawAddr = (spot?.address || spot?.cityName || '').trim();
  const isCoordOnly = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(rawAddr);
  const isGenericPlaceholder =
    !rawAddr ||
    rawAddr === '登録された住所' ||
    rawAddr === '住所未設定' ||
    rawAddr === '現在地' ||
    isCoordOnly;

  if (!isGenericPlaceholder) {
    if (countryLabel && !rawAddr.includes(countryLabel) && code !== 'JP') {
      return `${countryLabel} ${rawAddr}`;
    }
    return rawAddr;
  }

  return countryLabel || '日本';
}

function isSpotAnonymous(spot: Pick<Spot, 'isAnonymous'> | null | undefined): boolean {
  return Boolean(spot?.isAnonymous);
}

function getLocationAccuracyLabel(spot: { isExifLocation?: boolean; hasGps?: boolean }): string {
  return spot.isExifLocation ? '正確な位置情報' : 'おおよその位置情報';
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
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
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
    if (cand && cand.trim() !== '' && !isBlobUrl(cand)) {
      return cand.trim();
    }
  }
  return createCustomSpotPlaceholder(spot.title || formatSpotAddressDisplay(spot) || 'WAP', spot.fileType === 'video');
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
  const safeScale = Math.max(1, Math.min(4.5, scale));
  const maxX = Math.max(containerWidth * 0.45, ((safeScale - 1) * containerWidth) / 2 + containerWidth * 0.25);
  const maxY = Math.max(containerHeight * 0.45, ((safeScale - 1) * containerHeight) / 2 + containerHeight * 0.25);
  const clampedX = Math.max(-maxX, Math.min(maxX, offset.x));
  const clampedY = Math.max(-maxY, Math.min(maxY, offset.y));
  return { scale: safeScale, offset: { x: clampedX, y: clampedY } };
}

// ==========================================
// 1. 型定義 & 多言語・196カ国・季節・自然現象マスターデータ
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
export type RankingFilterType = 'all' | 'view' | 'gourmet' | 'cafe' | 'onsen' | 'sauna' | 'cottage_villa' | 'inn' | 'shopping' | 'rain' | 'pet' | 'parking' | 'video';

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
  isExifLocation?: boolean;
}

export interface Spot {
  id: string;
  userId: string;
  userName: string;
  userHandle?: string;
  userBadge?: string;
  userAvatar?: string;
  isAnonymous?: boolean;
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
  address?: string;
  isExifLocation?: boolean;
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
  isExifLocation?: boolean;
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
    const region = COUNTRIES[countryCode]?.region || '';
    const isTropicalOrWarm =
      region.includes('東南アジア') ||
      region.includes('南アジア') ||
      region.includes('アフリカ') ||
      SOUTHERN_HEMISPHERE_COUNTRIES.has(countryCode);

    if (isTropicalOrWarm && (season === 'winter' || season === 'spring')) {
      sourceList = SEASONAL_PHENOMENON_MASTER.filter(
        (item) => item.season === season || item.season === 'summer'
      );
    } else {
      sourceList = SEASONAL_PHENOMENON_MASTER.filter((item) => item.season === season);
    }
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

function computePriorityScore(
  spot: Spot,
  currentSeason?: SeasonKey,
  baseCountryCode?: string,
  isViewModeActive = false
): number {
  const likesScore = Number(spot.savedCount || 0) * 100;
  const numericMatch = String(spot.id || '').match(/(\d{10,})/);
  const ts = numericMatch ? Number(numericMatch[1]) : 1760000000000;
  const recencyScore = Math.max(0, (ts - 1700000000000) / 10000000);
  const isSameCountry = Boolean(baseCountryCode && spot.countryCode === baseCountryCode);
  const isSameSeason = Boolean(currentSeason && spot.season === currentSeason && spot.category === 'view');

  let seasonBoost = 0;
  if (isViewModeActive) {
    if (isSameCountry && isSameSeason) seasonBoost = 10000000;
    else if (isSameSeason) seasonBoost = 5000000;
    else if (isSameCountry) seasonBoost = 100000;
  } else {
    if (isSameCountry && isSameSeason) seasonBoost = 2500000;
    else if (isSameSeason) seasonBoost = 800000;
  }

  return seasonBoost + likesScore + recencyScore;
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
  '死ね', 'しね', '死んで', 'しんで', '死にたい', 'しにたい', '死ぬ', 'しぬ', '殺す', 'ころす', '殺して', 'ころして',
  '殺してやる', 'ぶっ殺す', 'ぶっころす', '消えろ', 'きえろ', '消えたい', 'きえたい', '消え失せろ', 'くたばれ',
  '自殺', 'じさつ', '自傷', 'じしょう', '飛び降り', 'とびおり', 'リストカット', 'りすかっと', 'リスカ', '首吊り', 'くびつり',
  '練炭', 'れんたん', 'オーバードーズ', 'おーばーどーず', 'OD', '薬物乱用', '自死', '遺書', 'いしょ', '殺意',
  'バカ', 'ばか', '馬鹿', 'アホ', 'あほ', '阿呆', 'クズ', 'くず', 'カス', 'かす', 'ゴミ', 'ごみ', 'クソ', 'くそ',
  'うざい', 'きもい', 'きしょい', 'きもちわるい', 'ブス', 'ぶす', 'デブ', 'でぶ', 'ブサイク', 'チビ', 'ハゲ',
  '池沼', '知的障害', 'ガイジ', 'きちがい', '気狂い', '障害者', 'かたわ', 'めくら', 'つんぼ', 'おし', '精神異常',
  '殴る', 'なぐる', '蹴る', 'ける', '刺す', 'さす', '暴力', '暴行', '脅迫', 'ゆすり', 'たかり', 'いじめ', 'いじめる',
  '嫌がらせ', 'いやがらせ', 'ストーカー', '晒す', 'さらす', '炎上させ', '殺害予告', '爆破予告', 'テロ', '放火',
  '差別', 'さべつ', 'ヘイト', 'ホモ', 'ほも', 'オカマ', 'おかま', 'レズ', 'ゲイ', 'トランス', '人種差別',
  '中国人差別', '韓国人差別', '外国人差別', '黒人差別', '白人差別', '在日', 'チョン', 'チャンコロ', 'シナ人', 'アメ公',
  'セックス', 'せっくす', 'エロ', 'えろ', 'ポルノ', 'ぽるの', 'ちんこ', 'まんこ', 'おっぱい', 'オナニー', 'おなにー',
  'フェラ', 'クンニ', '中出し', '無修正', 'ハメ撮り', 'レイプ', 'れいぷ', '強姦', '痴漢', '盗撮', '売春', 'ばいしゅん',
  '買春', '援交', 'えんこう', 'パパ活', 'ママ活', '児童ポルノ', 'ロリコン', 'ショタコン', '未成年淫行', 'わいせつ',
  'ヌード', '裸体', '性器', '勃起', '射精', '潮吹き', '風俗', 'ソープ', 'デリヘル', 'キャバクラ', 'ガールズバー',
  'ドラッグ', 'どらっぐ', '覚醒剤', '覚せい剤', 'シャブ', 'しゃぶ', '大麻', 'たいま', 'マリファナ', 'コカイン',
  'ヘロイン', 'MDMA', 'LSD', '違法薬物', '麻薬', '銃器', '拳銃', '爆弾', '火薬', '毒物', '猛毒', '違法',
  '詐欺', 'さぎ', 'フィッシング', 'マネーロンダリング', 'マルチ', 'ねずみ講', '情報商材', '副業紹介', '稼げる',
  '月収100万', '現金配布', 'ギャンブル', 'オンラインカジノ', '裏垢', 'DMください', 'DM下さい', 'LINE追加', 'ライン追加',
  'カカオ', 'telegram', 'テレグラム', 'discord', 'ディスコード', '招待コード', '勧誘', '投資案件', '儲かる',
  'fuck', 'shit', 'bitch', 'asshole', 'idiot', 'stupid', 'moron', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'cock',
  'porn', 'xxx', 'nigger', 'nigga', 'faggot', 'retard', 'suicide', 'selfharm', 'self-harm', 'kill yourself', 'kys',
  'rape', 'cocaine', 'heroin', 'meth', 'nazi', 'hitler', 'bastard', 'suck', 'scam', 'dm me', 'onlyfans', 'escort',
  'terror', 'bomb', 'murder', 'pedo', 'paedo', 'molest',
  '시발', '씨발', '새끼', '개새끼', '병신', '지랄', '미친', '죽여', '죽어', '꺼져', '창녀', '호구', '쓰레기', '자살', '마약', '성매매',
  '操', '傻逼', '去死', '混蛋', '废物', '滚', '贱人', '妓女', '白痴', '毒品', '自杀', '约炮', '色情', '赌博', '诈骗',
];

const RESERVED_USERNAMES = [
  'admin', 'administrator', 'support', 'moderator', 'mod', 'official', 'wap', 'wap公式', '運営', '公式', 'system', 'root', 'null', 'undefined'
];

const URL_SPAM_REGEX = /(https?:\/\/|www\.|t\.me\/|bit\.ly\/|tinyurl\.com\/|line\.me\/|instagram\.com\/|x\.com\/|twitter\.com\/|tiktok\.com\/@|\b\d{1,3}(?:\.\d{1,3}){3}\b|[a-z0-9-]+\.(com|net|org|jp|co|xyz|top|info|biz|ru|cn|tk|link|click|gg|io|me|tv|app|ly)\b)/i;
const PHONE_OR_EMAIL_REGEX = /(\b0\d{1,3}[-ー\s]?\d{2,4}[-ー\s]?\d{3,4}\b|\b\+\d{1,3}[-ー\s]?\d{2,4}[-ー\s]?\d{3,4}\b|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;
const REPEATED_CHAR_SPAM_REGEX = /(.)\1{4,}/;

const POST_COOLDOWN_MS = 15000;
const COMMENT_COOLDOWN_MS = 5000;
const AUTO_HIDE_REPORT_THRESHOLD = 3;

function normalizeForStrictFilter(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\u3000\-_・.。、,!！?？/\\|+*~^"'`@#$%^&()[\]{}<>:;＝｜／＼＊・。、]/g, '')
    .replace(/(.)\1{1,}/g, '$1');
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
    const normalizedTarget = normalizeForStrictFilter(word);
    if (
      rawLower.includes(target) ||
      normalized.includes(target) ||
      (normalizedTarget.length >= 2 && normalized.includes(normalizedTarget))
    ) {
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
  const formatCheck = validateUsernameFormat(trimmed);
  if (!formatCheck.ok) {
    return {
      ok: false,
      reason: formatCheck.reason,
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
    if (!(typeof myOwnerIds?.has === 'function' && myOwnerIds.has(s.userId)) && s.userName) {
      takenNames.add(s.userName.trim().normalize('NFKC').toLowerCase());
    }
  });
  existingFriends.forEach((f) => {
    const isSelfRow =
      (f.userId && Boolean(typeof myOwnerIds?.has === 'function' && myOwnerIds.has(f.userId))) ||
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

const LANGUAGES: Record<string, { name: string; nativeName: string; flag: string }> = {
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
    addMedia: '写真 / 動画を追加',
    addPhoto: '写真を追加',
    addVideo: '動画を追加',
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
    savedOnlyFilter: '保存済み',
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
    notifSettingLabel: '✉️ 通知設定（いいね・コメント・ランクイン・申請・メンション・通報）',
    notifSettingDesc: 'フリックボタンで通知のオン/オフを切り替え',
    deviceBannerLabel: '📲 携帯・端末バナー通知',
    deviceBannerDesc: 'アプリを開いていない時も携帯に通知を表示',
    transferMenuBtn: '🔄 データ引き継ぎ（機種変更・削除時のバックアップ/復元）',
    editProfileBtn: '✏️ プロフィール編集',
    userNameLabel: 'ユーザー名（アルファベット・._のみ・2〜30文字・14日間で2回まで変更可）',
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
    reportSpot: '🚨 通報する',
    blockUser: '🚫 ブロックする',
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
    anonymousPostLabel: '投稿者名を隠す（匿名でピンを立てる）',
    anonymousPostDesc: 'オンにすると投稿者名・ユーザー名・アイコンが非表示になります',
    homeSafetyGuide: '自宅やよく行く生活圏の特定を防ぐため、住所がわかる写り込みや自宅すぐそばの投稿はお控えください。',
    eulaFullText: `【wap 利用規約および位置情報ポリシー（Apple審査対応・ゼロトレランス版）】

第1条（目的および同意・ゼロトレランス方針）
本規約は、マップ共有アプリ「wap」の利用条件を定めるものです。当サービスは暴言、ハラスメント、差別、性的・露骨な表現、自傷・暴力、違法薬物、詐欺、外部URL/SNS誘導スパム、個人情報晒しなどの不適切コンテンツに対してゼロトレランス（一切容認しない）方針を採用しています。違反が確認された場合、事前の通知なく投稿削除、機能制限、またはアカウント停止措置を行います。

第2条（位置情報の取得・利用について・パーミッション目的・生活圏保護）
1. 当サービスは、ユーザーがマップ画面の「現在地ボタン（🎯）」をタップした際、または写真EXIF/地名検索・距離表示を利用する際に、位置情報を一時的に取得します。
2. 取得した位置情報（iOS: NSLocationWhenInUseUsageDescription）は、「${IOS_INFO_PLIST_DESCRIPTIONS.NSLocationWhenInUseUsageDescription}」にのみ使用されます。
3. 自宅やよく行く生活圏の特定を防ぐため、住所がわかる写り込みや自宅すぐそばの投稿はお控えください。
4. カメラ・写真ライブラリ（iOS: NSCameraUsageDescription / NSPhotoLibraryUsageDescription）は、写真・動画の撮影や選択、QRコード読み取り・フレンド追加のために利用され、ユーザーの明示的な許可なしにバックグラウンドでの位置情報追跡や第三者への販売・提供を行うことはありません。

第3条（コンテンツの安全性・通報・ブロック・アカウント削除）
1. ユーザー名の一意性およびNGワード・URL/連絡先・連続投稿制限により安全なコミュニティを維持します。
2. 各投稿や個別コメント、タイムライン・詳細画面には理由選択式の「通報」機能および悪質ユーザーの「ブロック（🚫）」機能、設定画面からの「アカウント削除（退会）」機能、ならびにお問い合わせ窓口（wap.support.official@gmail.com）を完備しています。`,
    guideFullText: `📖【wap（ワップ）操作ガイド】

■ アプリの概要
地図上に写真や動画のピンを配置し、世界中の旅行記録やおすすめスポットを共有できるマップ型SNSアプリです。

━━━━━━━━━━━━━━━━━━━━
1. 🗺️ マップ画面の基本操作
━━━━━━━━━━━━━━━━━━━━
・指でドラッグして地図を移動し、二本指のピンチ操作やダブルタップで拡大・縮小できます。
・一画面につき、いいね数や新着度・現在の季節で評価の高い上位20件が写真ピンで表示され、それ以外は小さなドットで表示されます。
・ピン（単体・複数集約ピンどちらも）を一回タップすると最前面に大きく拡大表示され、周囲のピンは半透明になります。拡大状態でもう一回タップすると詳細画面または投稿一覧が開きます。
・右下の操作ボタン：
  🎯：現在地へ移動
  🪟：広域表示へ段階ズームアウト
  💾：現在表示中の地図を画像として保存

━━━━━━━━━━━━━━━━━━━━
2. 🔎 ピンの絞り込み・検索方法
━━━━━━━━━━━━━━━━━━━━
・上部検索バーに地域名・駅名や「#絶景」などのハッシュタグを入力して検索できます。
・「ピンを絞り込む」ボタンから、9種類のジャンル・「ペットOK」「駐車場あり」「保存済み」「いいね数で絞り込む」で細かく絞り込めます。
・ベースの国が日本のときは、「景色」ジャンル選択時に日本の四季に合わせた自然現象タグでも絞り込み可能です。

━━━━━━━━━━━━━━━━━━━━
3. 📷＋ 写真・動画の投稿手順とプライバシー注意
━━━━━━━━━━━━━━━━━━━━
・左下の「📷＋ 写真 / 動画を追加」ボタンから写真や動画を選択できます。
・プレビュー画面では指での移動や「＋」「－」ボタンで位置・拡大率を調整でき、場所検索または写真の位置情報（EXIF）から住所を設定して投稿します。
・「投稿者名を隠す（匿名でピンを立てる）」をオンにすると、投稿者名やアイコンを隠してピンを立てられます。
・自宅やよく行く生活圏の特定を防ぐため、住所がわかる写り込みや自宅すぐそばの投稿はお控えください。

━━━━━━━━━━━━━━━━━━━━
4. 🗓️ タイムライン＆🏆 ランキング
━━━━━━━━━━━━━━━━━━━━
・タイムラインでは縦スワイプで投稿を連続閲覧でき、投稿をタップすると詳細画面から全画面メディア拡大も利用できます。
・ランキングでは「総合」に加えて「景色」「グルメ」「カフェ」「温泉」「サウナ」「コテージ・ヴィラ」「宿」「ショッピング」「雨の日」「ペットOK」「駐車場あり」「動画」など部門別に上位100位まで閲覧できます。自分の投稿がランクインまたはいいねされると通知が届きます。

━━━━━━━━━━━━━━━━━━━━
5. 👤 マイページ・フレンド・設定
━━━━━━━━━━━━━━━━━━━━
・マイページでは自分の投稿一覧・📅 ログカレンダー・❤️ 保存済み・🏅 バッジ・👥 フレンド管理を確認できます。
・ユーザー名は半角英字・ドット（.）・アンダースコア（_）のみ30文字以内で、14日間に2回まで変更可能です。
・左上「☰」の設定メニューから、表示言語・マップ配色・通知設定・データ引き継ぎ・アカウント削除が行えます。`
  };

  if (langCode === 'ja') return jaDict;

  const enBase: Record<string, string> = {
    ...jaDict,
    step1Title: 'Step 1: Choose Display Language',
    step1Desc: 'Select your preferred language for wap.',
    step2Title: 'Step 2: Choose Base Country (Initial Map)',
    step2Desc: 'Choose your default country for the initial map (196 countries supported).',
    step3Title: 'Step 3: Profile Setup',
    step3TitleEula: 'Step 4: Terms of Use & Location Policy',
    next: 'Next',
    back: 'Back',
    startApp: '🚀 Start wap',
    eulaAgree: 'I agree to the Terms of Use and Location Policy (Required)',
    map: 'Map',
    feed: 'Timeline',
    ranking: 'Ranking',
    profile: 'Profile',
    addMedia: 'Add Photo / Video',
    addPhoto: 'Add Photo',
    addVideo: 'Add Video',
    exportMap: 'Save Map',
    filterBtn: 'Filter Pins',
    selectedModesLabel: 'Selected Modes',
    clearModesBtn: 'Clear',
    view: 'Scenery',
    gourmet: 'Food',
    rain: 'Rainy Day',
    cafe: 'Cafe',
    onsen: 'Hot Spring',
    shopping: 'Shopping',
    cottage_villa: 'Cottage & Villa',
    sauna: 'Sauna',
    inn: 'Stay',
    petOk: 'Pet Friendly',
    parkingOk: 'Parking',
    savedOnlyFilter: 'Saved',
    myMap: 'My Map',
    friends: 'Friends',
    world: 'World',
    openGoogleMaps: '🧭 Directions in Google Maps',
    visited: 'Countries',
    posts: 'Posts',
    savesLabel: 'Saves',
    searchPlaceholder: '🔍 Search place, city, or #tag',
    timelineSearchPlaceholder: '🔍 Search #tag or keyword',
    countrySearchPlaceholder: '🔍 Search country',
    settings: '⚙️ Settings',
    notifSettingLabel: '✉️ Notifications',
    notifSettingDesc: 'Toggle in-app notifications',
    deviceBannerLabel: '📲 Device Banner Notifications',
    deviceBannerDesc: 'Show alerts outside the app',
    transferMenuBtn: '🔄 Data Transfer (Backup / Restore)',
    editProfileBtn: '✏️ Edit Profile',
    userNameLabel: 'Username (A-Z, a-z, ., _, 2-30 chars, up to 2 changes / 14 days)',
    nicknameLabel: 'Nickname (Display name, 1-20 chars)',
    bioLabel: 'Bio',
    saveProfileBtn: 'Save',
    langSetting: '🌐 Language',
    mapColorSetting: '🎨 Map Theme',
    mapColorWhite: '⬜ Light',
    mapColorDark: '⬛ Dark',
    mapColorBase: '🌿 Natural',
    baseCountrySetting: '📍 Base Country',
    blockListTitle: '🚫 Blocked Users',
    eulaTitle: '📜 Terms of Use (EULA)',
    guideTitle: '📖 User Guide',
    translate: '🌐 Translate',
    close: 'Close',
    tabPosts: '📸 Posts',
    tabTimeline: '📅 Log',
    tabSaved: '❤️ Saved',
    tabBadges: '🏅 Badges',
    tabFriends: '👥 Friends',
    reportSpot: '🚨 Report',
    blockUser: '🚫 Block',
    supportContactBtn: '✉️ Contact Support',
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
    anonymousPostLabel: 'Hide author name (Post pin anonymously)',
    anonymousPostDesc: 'Hides your display name, username, and avatar on this pin',
    homeSafetyGuide: '自宅やよく行く生活圏の特定を防ぐため、住所がわかる写り込みや自宅すぐそばの投稿はお控えください。',
  };

  const localizedMap: Record<string, Partial<Record<string, string>>> = {
    en: enBase,
    ko: {
      step1Title: '1단계: 표시 언어 선택',
      step2Title: '2단계: 기본 국가(초기 지도) 선택',
      step3Title: '3단계: 프로필 설정',
      step3TitleEula: '4단계: 이용약관 및 위치정보 정책',
      next: '다음',
      back: '이전',
      startApp: '🚀 wap 시작하기',
      map: '지도',
      feed: '타임라인',
      ranking: '랭킹',
      profile: '마이페이지',
      addMedia: '사진 / 동영상 추가',
      filterBtn: '핀 필터',
      clearModesBtn: '초기화',
      view: '풍경',
      gourmet: '맛집',
      rain: '비 오는 날',
      cafe: '카페',
      onsen: '온천',
      shopping: '쇼핑',
      cottage_villa: '코티지·빌라',
      sauna: '사우나',
      inn: '숙소',
      petOk: '반려동물 동반',
      parkingOk: '주차 가능',
      savedOnlyFilter: '저장됨',
      settings: '⚙️ 설정',
      editProfileBtn: '✏️ 프로필 수정',
      saveProfileBtn: '저장',
      close: '닫기',
      anonymousPostLabel: '작성자 이름 숨기기 (익명으로 핀 등록)',
    },
    zh: {
      step1Title: '步骤 1：选择显示语言',
      step2Title: '步骤 2：选择基准国家（初始地图）',
      step3Title: '步骤 3：个人资料设置',
      step3TitleEula: '步骤 4：使用条款与位置政策',
      next: '下一步',
      back: '返回',
      startApp: '🚀 开始使用 wap',
      map: '地图',
      feed: '时间线',
      ranking: '排行榜',
      profile: '我的',
      addMedia: '添加照片 / 视频',
      filterBtn: '筛选图钉',
      clearModesBtn: '清除',
      view: '风景',
      gourmet: '美食',
      rain: '雨天',
      cafe: '咖啡',
      onsen: '温泉',
      shopping: '购物',
      cottage_villa: '别墅·小屋',
      sauna: '桑拿',
      inn: '住宿',
      petOk: '可带宠物',
      parkingOk: '有停车场',
      savedOnlyFilter: '已收藏',
      settings: '⚙️ 设置',
      editProfileBtn: '✏️ 编辑资料',
      saveProfileBtn: '保存',
      close: '关闭',
      anonymousPostLabel: '隐藏发布者名称（匿名标记图钉）',
    },
    zh_tw: {
      step1Title: '步驟 1：選擇顯示語言',
      step2Title: '步驟 2：選擇基準國家（初始地圖）',
      step3Title: '步驟 3：個人資料設定',
      step3TitleEula: '步驟 4：使用條款與定位政策',
      next: '下一步',
      back: '返回',
      startApp: '🚀 開始使用 wap',
      map: '地圖',
      feed: '動態牆',
      ranking: '排行榜',
      profile: '個人主頁',
      addMedia: '新增照片 / 影片',
      filterBtn: '篩選地標',
      clearModesBtn: '清除',
      view: '風景',
      gourmet: '美食',
      rain: '雨天',
      cafe: '咖啡',
      onsen: '溫泉',
      shopping: '購物',
      cottage_villa: '別墅·小屋',
      sauna: '三溫暖',
      inn: '住宿',
      petOk: '寵物友善',
      parkingOk: '附停車場',
      savedOnlyFilter: '已儲存',
      settings: '⚙️ 設定',
      editProfileBtn: '✏️ 編輯個人資料',
      saveProfileBtn: '儲存',
      close: '關閉',
      anonymousPostLabel: '隱藏發文者名稱（匿名建立地標）',
    },
    es: { map: 'Mapa', feed: 'Cronología', ranking: 'Ranking', profile: 'Perfil', addMedia: 'Añadir foto / vídeo', settings: '⚙️ Ajustes', close: 'Cerrar' },
    fr: { map: 'Carte', feed: 'Fil', ranking: 'Classement', profile: 'Profil', addMedia: 'Ajouter photo / vidéo', settings: '⚙️ Paramètres', close: 'Fermer' },
    de: { map: 'Karte', feed: 'Timeline', ranking: 'Ranking', profile: 'Profil', addMedia: 'Foto / Video hinzufügen', settings: '⚙️ Einstellungen', close: 'Schließen' },
    pt: { map: 'Mapa', feed: 'Linha do tempo', ranking: 'Ranking', profile: 'Perfil', addMedia: 'Adicionar foto / vídeo', settings: '⚙️ Configurações', close: 'Fechar' },
    it: { map: 'Mappa', feed: 'Cronologia', ranking: 'Classifica', profile: 'Profilo', addMedia: 'Aggiungi foto / video', settings: '⚙️ Impostazioni', close: 'Chiudi' },
    ru: { map: 'Карта', feed: 'Лента', ranking: 'Рейтинг', profile: 'Профиль', addMedia: 'Добавить фото / видео', settings: '⚙️ Настройки', close: 'Закрыть' },
    ar: { map: 'الخريطة', feed: 'الخط الزمني', ranking: 'الترتيب', profile: 'الملف الشخصي', addMedia: 'إضافة صورة / فيديو', settings: '⚙️ الإعدادات', close: 'إغلاق' },
    hi: { map: 'मानचित्र', feed: 'टाइमलाइन', ranking: 'रैंकिंग', profile: 'प्रोफ़ाइल', addMedia: 'फ़ोटो / वीडियो जोड़ें', settings: '⚙️ सेटिंग्स', close: 'बंद करें' },
    th: { map: 'แผนที่', feed: 'ไทม์ไลน์', ranking: 'อันดับ', profile: 'โปรไฟล์', addMedia: 'เพิ่มรูป / วิดีโอ', settings: '⚙️ ตั้งค่า', close: 'ปิด' },
    vi: { map: 'Bản đồ', feed: 'Dòng thời gian', ranking: 'Xếp hạng', profile: 'Hồ sơ', addMedia: 'Thêm ảnh / video', settings: '⚙️ Cài đặt', close: 'Đóng' },
    id: { map: 'Peta', feed: 'Linimasa', ranking: 'Peringkat', profile: 'Profil', addMedia: 'Tambah Foto / Video', settings: '⚙️ Pengaturan', close: 'Tutup' },
    ms: { map: 'Peta', feed: 'Garis Masa', ranking: 'Kedudukan', profile: 'Profil', addMedia: 'Tambah Foto / Video', settings: '⚙️ Tetapan', close: 'Tutup' },
    tl: { map: 'Mapa', feed: 'Timeline', ranking: 'Ranking', profile: 'Profile', addMedia: 'Magdagdag ng Foto / Video', settings: '⚙️ Mga Setting', close: 'Isara' },
    tr: { map: 'Harita', feed: 'Zaman Tüneli', ranking: 'Sıralama', profile: 'Profil', addMedia: 'Fotoğraf / Video Ekle', settings: '⚙️ Ayarlar', close: 'Kapat' },
    nl: { map: 'Kaart', feed: 'Tijdlijn', ranking: 'Ranglijst', profile: 'Profiel', addMedia: 'Foto / video toevoegen', settings: '⚙️ Instellingen', close: 'Sluiten' },
    pl: { map: 'Mapa', feed: 'Oś czasu', ranking: 'Ranking', profile: 'Profil', addMedia: 'Dodaj zdjęcie / wideo', settings: '⚙️ Ustawienia', close: 'Zamknij' },
    sv: { map: 'Karta', feed: 'Tidslinje', ranking: 'Rankning', profile: 'Profil', addMedia: 'Lägg till foto / video', settings: '⚙️ Inställningar', close: 'Stäng' },
    uk: { map: 'Карта', feed: 'Стрічка', ranking: 'Рейтинг', profile: 'Профіль', addMedia: 'Додати фото / відео', settings: '⚙️ Налаштування', close: 'Закрити' },
  };

  return ({
    ...enBase,
    ...(localizedMap[langCode] || {}),
  }) as Record<string, string>;
}

const RAW_WORLD_COUNTRIES: [string, string, string, string, number, number, number][] = [
  ['JP', '日本', 'Japan', '🌏 東アジア', 36.2048, 138.2529, 5],
  ['KR', '韓国', 'South Korea', '🌏 東アジア', 35.9078, 127.7669, 7],
  ['KP', '北朝鮮', 'North Korea', '🌏 東アジア', 40.3399, 127.5101, 6],
  ['CN', '中国', 'China', '🌏 東アジア', 35.8617, 104.1954, 4],
  ['TW', '台湾', 'Taiwan', '🌏 東アジア', 23.6978, 120.9605, 7],
  ['MN', 'モンゴル', 'Mongolia', '🌏 東アジア', 46.8625, 103.8467, 5],
  ['HK', '香港', 'Hong Kong', '🌏 東アジア', 22.3193, 114.1694, 11],
  ['MO', 'マカオ', 'Macao', '🌏 東アジア', 22.1987, 113.5439, 12],
  ['TH', 'タイ', 'Thailand', '🌴 東南アジア', 15.8700, 100.9925, 6],
  ['VN', 'ベトナム', 'Vietnam', '🌴 東南アジア', 14.0583, 108.2772, 6],
  ['SG', 'シンガポール', 'Singapore', '🌴 東南アジア', 1.3521, 103.8198, 11],
  ['MY', 'マレーシア', 'Malaysia', '🌴 東南アジア', 4.2105, 101.9758, 6],
  ['ID', 'インドネシア', 'Indonesia', '🌴 東南アジア', -0.7893, 113.9213, 5],
  ['PH', 'フィリピン', 'Philippines', '🌴 東南アジア', 12.8797, 121.7740, 6],
  ['KH', 'カンボジア', 'Cambodia', '🌴 東南アジア', 12.5657, 104.9910, 7],
  ['LA', 'ラオス', 'Laos', '🌴 東南アジア', 19.8563, 102.4955, 6],
  ['MM', 'ミャンマー', 'Myanmar', '🌴 東南アジア', 21.9162, 95.9560, 6],
  ['BN', 'ブルネイ', 'Brunei', '🌴 東南アジア', 4.5353, 114.7277, 9],
  ['TL', '東ティモール', 'Timor-Leste', '🌴 東南アジア', -8.8742, 125.7275, 8],
  ['IN', 'インド', 'India', '🕌 南アジア・中東', 20.5937, 78.9629, 5],
  ['NP', 'ネパール', 'Nepal', '🕌 南アジア・中東', 28.3949, 84.1240, 7],
  ['LK', 'スリランカ', 'Sri Lanka', '🕌 南アジア・中東', 7.8731, 80.7718, 7],
  ['MV', 'モルディブ', 'Maldives', '🕌 南アジア・中東', 3.2028, 73.2207, 7],
  ['BT', 'ブータン', 'Bhutan', '🕌 南アジア・中東', 27.5142, 90.4336, 8],
  ['BD', 'バングラデシュ', 'Bangladesh', '🕌 南アジア・中東', 23.6850, 90.3563, 7],
  ['PK', 'パキスタン', 'Pakistan', '🕌 南アジア・中東', 30.3753, 69.3451, 5],
  ['AF', 'アフガニスタン', 'Afghanistan', '🕌 南アジア・中東', 33.9391, 67.7100, 6],
  ['KZ', 'カザフスタン', 'Kazakhstan', '🕌 南アジア・中東', 48.0196, 66.9237, 4],
  ['UZ', 'ウズベキスタン', 'Uzbekistan', '🕌 南アジア・中東', 41.3775, 64.5853, 6],
  ['KG', 'キルギス', 'Kyrgyzstan', '🕌 南アジア・中東', 41.2044, 74.7661, 7],
  ['TJ', 'タジキスタン', 'Tajikistan', '🕌 南アジア・中東', 38.8610, 71.2761, 7],
  ['TM', 'トルクメニスタン', 'Turkmenistan', '🕌 南アジア・中東', 38.9697, 59.5563, 6],
  ['AE', 'UAE（アラブ首長国連邦）', 'United Arab Emirates', '🕌 南アジア・中東', 23.4241, 53.8478, 7],
  ['SA', 'サウジアラビア', 'Saudi Arabia', '🕌 南アジア・中東', 23.8859, 45.0792, 5],
  ['QA', 'カタール', 'Qatar', '🕌 南アジア・中東', 25.3548, 51.1839, 9],
  ['TR', 'トルコ', 'Turkey', '🕌 南アジア・中東', 38.9637, 35.2433, 6],
  ['IL', 'イスラエル', 'Israel', '🕌 南アジア・中東', 31.0461, 34.8516, 7],
  ['JO', 'ヨルダン', 'Jordan', '🕌 南アジア・中東', 30.5852, 36.2384, 7],
  ['OM', 'オマーン', 'Oman', '🕌 南アジア・中東', 21.4735, 55.9754, 6],
  ['KW', 'クウェート', 'Kuwait', '🕌 南アジア・中東', 29.3117, 47.4818, 8],
  ['BH', 'バーレーン', 'Bahrain', '🕌 南アジア・中東', 26.0667, 50.5577, 10],
  ['LB', 'レバノン', 'Lebanon', '🕌 南アジア・中東', 33.8547, 35.8623, 8],
  ['IQ', 'イラク', 'Iraq', '🕌 南アジア・中東', 33.2232, 43.6793, 6],
  ['IR', 'イラン', 'Iran', '🕌 南アジア・中東', 32.4279, 53.6880, 5],
  ['SY', 'シリア', 'Syria', '🕌 南アジア・中東', 34.8021, 38.9968, 7],
  ['YE', 'イエメン', 'Yemen', '🕌 南アジア・中東', 15.5527, 48.5164, 6],
  ['PS', 'パレスチナ', 'Palestine', '🕌 南アジア・中東', 31.9522, 35.2332, 9],
  ['FR', 'フランス', 'France', '🇪🇺 ヨーロッパ', 46.6034, 1.8883, 5],
  ['IT', 'イタリア', 'Italy', '🇪🇺 ヨーロッパ', 41.8719, 12.5674, 6],
  ['GB', 'イギリス', 'United Kingdom', '🇪🇺 ヨーロッパ', 55.3781, -3.4360, 5],
  ['DE', 'ドイツ', 'Germany', '🇪🇺 ヨーロッパ', 51.1657, 10.4515, 5],
  ['ES', 'スペイン', 'Spain', '🇪🇺 ヨーロッパ', 40.4637, -3.7492, 6],
  ['PT', 'ポルトガル', 'Portugal', '🇪🇺 ヨーロッパ', 39.3999, -8.2245, 6],
  ['CH', 'スイス', 'Switzerland', '🇪🇺 ヨーロッパ', 46.8182, 8.2275, 7],
  ['AT', 'オーストリア', 'Austria', '🇪🇺 ヨーロッパ', 47.5162, 14.5501, 7],
  ['NL', 'オランダ', 'Netherlands', '🇪🇺 ヨーロッパ', 52.1326, 5.2913, 7],
  ['BE', 'ベルギー', 'Belgium', '🇪🇺 ヨーロッパ', 50.5039, 4.4699, 7],
  ['GR', 'ギリシャ', 'Greece', '🇪🇺 ヨーロッパ', 39.0742, 21.8243, 6],
  ['SE', 'スウェーデン', 'Sweden', '🇪🇺 ヨーロッパ', 60.1282, 18.6435, 5],
  ['NO', 'ノルウェー', 'Norway', '🇪🇺 ヨーロッパ', 60.4720, 8.4689, 5],
  ['FI', 'フィンランド', 'Finland', '🇪🇺 ヨーロッパ', 61.9241, 25.7482, 5],
  ['DK', 'デンマーク', 'Denmark', '🇪🇺 ヨーロッパ', 56.2639, 9.5018, 6],
  ['IS', 'アイスランド', 'Iceland', '🇪🇺 ヨーロッパ', 64.9631, -19.0208, 6],
  ['IE', 'アイルランド', 'Ireland', '🇪🇺 ヨーロッパ', 53.1424, -7.6921, 7],
  ['PL', 'ポーランド', 'Poland', '🇪🇺 ヨーロッパ', 51.9194, 19.1451, 6],
  ['CZ', 'チェコ', 'Czechia', '🇪🇺 ヨーロッパ', 49.8175, 15.4730, 7],
  ['HU', 'ハンガリー', 'Hungary', '🇪🇺 ヨーロッパ', 47.1625, 19.5033, 7],
  ['RO', 'ルーマニア', 'Romania', '🇪🇺 ヨーロッパ', 45.9432, 24.9668, 6],
  ['BG', 'ブルガリア', 'Bulgaria', '🇪🇺 ヨーロッパ', 42.7339, 25.4858, 7],
  ['HR', 'クロアチア', 'Croatia', '🇪🇺 ヨーロッパ', 45.1000, 15.2000, 7],
  ['SI', 'スロベニア', 'Slovenia', '🇪🇺 ヨーロッパ', 46.1512, 14.9955, 8],
  ['SK', 'スロバキア', 'Slovakia', '🇪🇺 ヨーロッパ', 48.6690, 19.6990, 7],
  ['EE', 'エストニア', 'Estonia', '🇪🇺 ヨーロッパ', 58.5953, 25.0136, 7],
  ['LV', 'ラトビア', 'Latvia', '🇪🇺 ヨーロッパ', 56.8796, 24.6032, 7],
  ['LT', 'リトアニア', 'Lithuania', '🇪🇺 ヨーロッパ', 55.1694, 23.8813, 7],
  ['UA', 'ウクライナ', 'Ukraine', '🇪🇺 ヨーロッパ', 48.3794, 31.1656, 5],
  ['BY', 'ベラルーシ', 'Belarus', '🇪🇺 ヨーロッパ', 53.7098, 27.9534, 6],
  ['MD', 'モルドバ', 'Moldova', '🇪🇺 ヨーロッパ', 47.4116, 28.3699, 7],
  ['RS', 'セルビア', 'Serbia', '🇪🇺 ヨーロッパ', 44.0165, 21.0059, 7],
  ['BA', 'ボスニア・ヘルツェゴビナ', 'Bosnia and Herzegovina', '🇪🇺 ヨーロッパ', 43.9159, 17.6791, 7],
  ['ME', 'モンテネグロ', 'Montenegro', '🇪🇺 ヨーロッパ', 42.7087, 19.3744, 8],
  ['AL', 'アルバニア', 'Albania', '🇪🇺 ヨーロッパ', 41.1533, 20.1683, 7],
  ['MK', '北マケドニア', 'North Macedonia', '🇪🇺 ヨーロッパ', 41.6086, 21.7453, 8],
  ['LU', 'ルクセンブルク', 'Luxembourg', '🇪🇺 ヨーロッパ', 49.8153, 6.1296, 9],
  ['MC', 'モナコ', 'Monaco', '🇪🇺 ヨーロッパ', 43.7384, 7.4246, 12],
  ['AD', 'アンドラ', 'Andorra', '🇪🇺 ヨーロッパ', 42.5063, 1.5218, 10],
  ['SM', 'サンマリノ', 'San Marino', '🇪🇺 ヨーロッパ', 43.9424, 12.4578, 11],
  ['VA', 'バチカン', 'Vatican City', '🇪🇺 ヨーロッパ', 41.9029, 12.4534, 14],
  ['MT', 'マルタ', 'Malta', '🇪🇺 ヨーロッパ', 35.9375, 14.3754, 10],
  ['CY', 'キプロス', 'Cyprus', '🇪🇺 ヨーロッパ', 35.1264, 33.4299, 8],
  ['RU', 'ロシア', 'Russia', '🇪🇺 ヨーロッパ', 61.5240, 105.3188, 3],
  ['AM', 'アルメニア', 'Armenia', '🇪🇺 ヨーロッパ', 40.0691, 45.0382, 8],
  ['AZ', 'アゼルバイジャン', 'Azerbaijan', '🇪🇺 ヨーロッパ', 40.1431, 47.5769, 7],
  ['GE', 'ジョージア', 'Georgia', '🇪🇺 ヨーロッパ', 42.3154, 43.3569, 7],
  ['XK', 'コソボ', 'Kosovo', '🇪🇺 ヨーロッパ', 42.6026, 20.9030, 8],
  ['LI', 'リヒテンシュタイン', 'Liechtenstein', '🇪🇺 ヨーロッパ', 47.1660, 9.5554, 11],
  ['FO', 'フェロー諸島', 'Faroe Islands', '🇪🇺 ヨーロッパ', 61.8926, -6.9118, 9],
  ['GI', 'ジブラルタル', 'Gibraltar', '🇪🇺 ヨーロッパ', 36.1408, -5.3536, 13],
  ['GG', 'ガーンジー', 'Guernsey', '🇪🇺 ヨーロッパ', 49.4657, -2.5853, 11],
  ['IM', 'マン島', 'Isle of Man', '🇪🇺 ヨーロッパ', 54.2361, -4.5481, 10],
  ['JE', 'ジャージー', 'Jersey', '🇪🇺 ヨーロッパ', 49.2144, -2.1313, 11],
  ['US', 'アメリカ', 'United States', '🗽 北米・中米', 37.0902, -95.7129, 4],
  ['CA', 'カナダ', 'Canada', '🗽 北米・中米', 56.1304, -106.3468, 3],
  ['MX', 'メキシコ', 'Mexico', '🗽 北米・中米', 23.6345, -102.5528, 5],
  ['GT', 'グアテマラ', 'Guatemala', '🗽 北米・中米', 15.7835, -90.2308, 7],
  ['BZ', 'ベリーズ', 'Belize', '🗽 北米・中米', 17.1899, -88.4976, 8],
  ['SV', 'エルサルバドル', 'El Salvador', '🗽 北米・中米', 13.7942, -88.8965, 8],
  ['HN', 'ホンジュラス', 'Honduras', '🗽 北米・中米', 15.2000, -86.2419, 7],
  ['NI', 'ニカラグア', 'Nicaragua', '🗽 北米・中米', 12.8654, -85.2072, 7],
  ['CR', 'コスタリカ', 'Costa Rica', '🗽 北米・中米', 9.7489, -83.7534, 7],
  ['PA', 'パナマ', 'Panama', '🗽 北米・中米', 8.5380, -80.7821, 7],
  ['CU', 'キューバ', 'Cuba', '🗽 北米・中米', 21.5218, -77.7812, 6],
  ['JM', 'ジャマイカ', 'Jamaica', '🗽 北米・中米', 18.1096, -77.2975, 8],
  ['HT', 'ハイチ', 'Haiti', '🗽 北米・中米', 18.9712, -72.2852, 8],
  ['DO', 'ドミニカ共和国', 'Dominican Republic', '🗽 北米・中米', 18.7357, -70.1627, 8],
  ['BS', 'バハマ', 'Bahamas', '🗽 北米・中米', 25.0343, -77.3963, 7],
  ['BB', 'バルバドス', 'Barbados', '🗽 北米・中米', 13.1939, -59.5432, 10],
  ['TT', 'トリニダード・トバゴ', 'Trinidad and Tobago', '🗽 北米・中米', 10.6918, -61.2225, 9],
  ['AG', 'アンティグア・バーブーダ', 'Antigua and Barbuda', '🗽 北米・中米', 17.0608, -61.7964, 10],
  ['DM', 'ドミニカ国', 'Dominica', '🗽 北米・中米', 15.4150, -61.3710, 10],
  ['GD', 'グレナダ', 'Grenada', '🗽 北米・中米', 12.1165, -61.6790, 10],
  ['KN', 'セントクリストファー・ネイビス', 'Saint Kitts and Nevis', '🗽 北米・中米', 17.3578, -62.7830, 11],
  ['LC', 'セントルシア', 'Saint Lucia', '🗽 北米・中米', 13.9094, -60.9789, 10],
  ['VC', 'セントビンセント・グレナディーン', 'Saint Vincent and the Grenadines', '🗽 北米・中米', 12.9843, -61.2872, 10],
  ['AI', 'アンギラ', 'Anguilla', '🗽 北米・中米', 18.2206, -63.0686, 11],
  ['AW', 'アルバ', 'Aruba', '🗽 北米・中米', 12.5211, -69.9683, 11],
  ['BM', 'バミューダ', 'Bermuda', '🗽 北米・中米', 32.3078, -64.7505, 11],
  ['BQ', 'ボネール・シントユースタティウス・サバ', 'Caribbean Netherlands', '🗽 北米・中米', 12.1784, -68.2385, 10],
  ['CW', 'キュラソー', 'Curacao', '🗽 北米・中米', 12.1696, -68.9900, 11],
  ['GL', 'グリーンランド', 'Greenland', '🗽 北米・中米', 71.7069, -42.6043, 4],
  ['GP', 'グアドループ', 'Guadeloupe', '🗽 北米・中米', 16.2650, -61.5510, 10],
  ['KY', 'ケイマン諸島', 'Cayman Islands', '🗽 北米・中米', 19.3133, -81.2546, 10],
  ['MQ', 'マルティニーク', 'Martinique', '🗽 北米・中米', 14.6415, -61.0242, 10],
  ['MS', 'モントセラト', 'Montserrat', '🗽 北米・中米', 16.7425, -62.1874, 11],
  ['PR', 'プエルトリコ', 'Puerto Rico', '🗽 北米・中米', 18.2208, -66.5901, 9],
  ['SX', 'シント・マールテン', 'Sint Maarten', '🗽 北米・中米', 18.0425, -63.0548, 11],
  ['TC', 'タークス・カイコス諸島', 'Turks and Caicos Islands', '🗽 北米・中米', 21.6940, -71.7979, 10],
  ['VG', 'イギリス領ヴァージン諸島', 'British Virgin Islands', '🗽 北米・中米', 18.4207, -64.6400, 11],
  ['VI', 'アメリカ領ヴァージン諸島', 'US Virgin Islands', '🗽 北米・中米', 18.3358, -64.8963, 10],
  ['PM', 'サンピエール島・ミクロン島', 'Saint Pierre and Miquelon', '🗽 北米・中米', 46.8852, -56.3159, 10],
  ['BL', 'サン・バルテルミー', 'Saint Barthelemy', '🗽 北米・中米', 17.9000, -62.8333, 12],
  ['MF', 'サン・マルタン', 'Saint Martin', '🗽 北米・中米', 18.0708, -63.0501, 12],
  ['BR', 'ブラジル', 'Brazil', '🌎 南米', -14.2350, -51.9253, 4],
  ['AR', 'アルゼンチン', 'Argentina', '🌎 南米', -38.4161, -63.6167, 4],
  ['CL', 'チリ', 'Chile', '🌎 南米', -35.6751, -71.5430, 4],
  ['PE', 'ペルー', 'Peru', '🌎 南米', -9.1900, -75.0152, 5],
  ['CO', 'コロンビア', 'Colombia', '🌎 南米', 4.5709, -74.2973, 5],
  ['VE', 'ベネズエラ', 'Venezuela', '🌎 南米', 6.4238, -66.5897, 6],
  ['EC', 'エクアドル', 'Ecuador', '🌎 南米', -1.8312, -78.1834, 7],
  ['BO', 'ボリビア', 'Bolivia', '🌎 南米', -16.2902, -63.5887, 6],
  ['PY', 'パラグアイ', 'Paraguay', '🌎 南米', -23.4425, -58.4438, 6],
  ['UY', 'ウルグアイ', 'Uruguay', '🌎 南米', -32.5228, -55.7658, 7],
  ['GY', 'ガイアナ', 'Guyana', '🌎 南米', 4.8604, -58.9302, 7],
  ['SR', 'スリナム', 'Suriname', '🌎 南米', 3.9193, -56.0278, 7],
  ['FK', 'フォークランド諸島', 'Falkland Islands', '🌎 南米', -51.7963, -59.5236, 7],
  ['GF', 'フランス領ギアナ', 'French Guiana', '🌎 南米', 3.9339, -53.1258, 7],
  ['EG', 'エジプト', 'Egypt', '🌍 アフリカ', 26.8206, 30.8025, 5],
  ['MA', 'モロッコ', 'Morocco', '🌍 アフリカ', 31.7917, -7.0926, 6],
  ['ZA', '南アフリカ', 'South Africa', '🌍 アフリカ', -30.5595, 22.9375, 5],
  ['KE', 'ケニア', 'Kenya', '🌍 アフリカ', -0.0236, 37.9062, 6],
  ['TZ', 'タンザニア', 'Tanzania', '🌍 アフリカ', -6.3690, 34.8888, 6],
  ['NG', 'ナイジェリア', 'Nigeria', '🌍 アフリカ', 9.0820, 8.6753, 6],
  ['GH', 'ガーナ', 'Ghana', '🌍 アフリカ', 7.9465, -1.0232, 7],
  ['ET', 'エチオピア', 'Ethiopia', '🌍 アフリカ', 9.1450, 40.4897, 6],
  ['TN', 'チュニジア', 'Tunisia', '🌍 アフリカ', 33.8869, 9.5375, 7],
  ['DZ', 'アルジェリア', 'Algeria', '🌍 アフリカ', 28.0339, 1.6596, 5],
  ['LY', 'リビア', 'Libya', '🌍 アフリカ', 26.3351, 17.2283, 5],
  ['SN', 'セネガル', 'Senegal', '🌍 アフリカ', 14.4974, -14.4524, 7],
  ['CI', 'コートジボワール', 'Cote d\'Ivoire', '🌍 アフリカ', 7.5400, -5.5471, 7],
  ['CM', 'カメルーン', 'Cameroon', '🌍 アフリカ', 7.3697, 12.3547, 6],
  ['UG', 'ウガンダ', 'Uganda', '🌍 アフリカ', 1.3733, 32.2903, 7],
  ['RW', 'ルワンダ', 'Rwanda', '🌍 アフリカ', -1.9403, 29.8739, 8],
  ['MG', 'マダガスカル', 'Madagascar', '🌍 アフリカ', -18.7669, 46.8691, 6],
  ['MU', 'モーリシャス', 'Mauritius', '🌍 アフリカ', -20.3484, 57.5522, 9],
  ['SC', 'セーシェル', 'Seychelles', '🌍 アフリカ', -4.6796, 55.4920, 9],
  ['NA', 'ナミビア', 'Namibia', '🌍 アフリカ', -22.9576, 18.4904, 6],
  ['BW', 'ボツワナ', 'Botswana', '🌍 アフリカ', -22.3285, 24.6849, 6],
  ['ZW', 'ジンバブエ', 'Zimbabwe', '🌍 アフリカ', -19.0154, 29.1549, 7],
  ['ZM', 'ザンビア', 'Zambia', '🌍 アフリカ', -13.1339, 27.8493, 6],
  ['MZ', 'モザンビーク', 'Mozambique', '🌍 アフリカ', -18.6657, 35.5296, 6],
  ['AO', 'アンゴラ', 'Angola', '🌍 アフリカ', -11.2027, 17.8739, 6],
  ['CD', 'コンゴ民主共和国', 'DR Congo', '🌍 アフリカ', -4.0383, 21.7587, 5],
  ['CG', 'コンゴ共和国', 'Republic of the Congo', '🌍 アフリカ', -0.2280, 15.8277, 6],
  ['GA', 'ガボン', 'Gabon', '🌍 アフリカ', -0.8037, 11.6094, 7],
  ['GQ', '赤道ギニア', 'Equatorial Guinea', '🌍 アフリカ', 1.6508, 10.2679, 8],
  ['TD', 'チャド', 'Chad', '🌍 アフリカ', 15.4542, 18.7322, 6],
  ['CF', '中央アフリカ', 'Central African Republic', '🌍 アフリカ', 6.6111, 20.9394, 6],
  ['SD', 'スーダン', 'Sudan', '🌍 アフリカ', 12.8628, 30.2176, 5],
  ['SS', '南スーダン', 'South Sudan', '🌍 アフリカ', 6.8770, 31.3070, 6],
  ['ER', 'エリトリア', 'Eritrea', '🌍 アフリカ', 15.1794, 39.7823, 7],
  ['DJ', 'ジブチ', 'Djibouti', '🌍 アフリカ', 11.8251, 42.5903, 9],
  ['SO', 'ソマリア', 'Somalia', '🌍 アフリカ', 5.1521, 46.1996, 6],
  ['ML', 'マリ', 'Mali', '🌍 アフリカ', 17.5707, -3.9962, 6],
  ['BF', 'ブルキナファソ', 'Burkina Faso', '🌍 アフリカ', 12.2383, -1.5616, 7],
  ['NE', 'ニジェール', 'Niger', '🌍 アフリカ', 17.6078, 8.0817, 6],
  ['MR', 'モーリタニア', 'Mauritania', '🌍 アフリカ', 21.0079, -10.9408, 6],
  ['GM', 'ガンビア', 'Gambia', '🌍 アフリカ', 13.4432, -15.3101, 9],
  ['GN', 'ギニア', 'Guinea', '🌍 アフリカ', 9.9456, -9.6966, 7],
  ['GW', 'ギニアビサウ', 'Guinea-Bissau', '🌍 アフリカ', 11.8037, -15.1804, 8],
  ['SL', 'シエラレオネ', 'Sierra Leone', '🌍 アフリカ', 8.4606, -11.7799, 8],
  ['LR', 'リベリア', 'Liberia', '🌍 アフリカ', 6.4281, -9.4295, 8],
  ['TG', 'トーゴ', 'Togo', '🌍 アフリカ', 8.6195, 0.8248, 8],
  ['BJ', 'ベナン', 'Benin', '🌍 アフリカ', 9.3077, 2.3158, 7],
  ['BI', 'ブルンジ', 'Burundi', '🌍 アフリカ', -3.3731, 29.9189, 8],
  ['KM', 'コモロ', 'Comoros', '🌍 アフリカ', -11.8750, 43.8722, 9],
  ['CV', 'カーボベルデ', 'Cabo Verde', '🌍 アフリカ', 16.5388, -23.0418, 8],
  ['ST', 'サントメ・プリンシペ', 'Sao Tome and Principe', '🌍 アフリカ', 0.1864, 6.6131, 9],
  ['SZ', 'エスワティニ', 'Eswatini', '🌍 アフリカ', -26.5225, 31.4659, 8],
  ['LS', 'レソト', 'Lesotho', '🌍 アフリカ', -29.6100, 28.2336, 8],
  ['MW', 'マラウイ', 'Malawi', '🌍 アフリカ', -13.2543, 34.3015, 7],
  ['YT', 'マヨット', 'Mayotte', '🌍 アフリカ', -12.8275, 45.1662, 11],
  ['RE', 'レユニオン', 'Reunion', '🌍 アフリカ', -21.1151, 55.5364, 10],
  ['SH', 'セントヘレナ', 'Saint Helena', '🌍 アフリカ', -15.9650, -5.7089, 10],
  ['EH', '西サハラ', 'Western Sahara', '🌍 アフリカ', 24.2155, -12.8858, 6],
  ['AU', 'オーストラリア', 'Australia', '🦘 オセアニア', -25.2744, 133.7751, 4],
  ['NZ', 'ニュージーランド', 'New Zealand', '🦘 オセアニア', -40.9006, 174.8860, 5],
  ['FJ', 'フィジー', 'Fiji', '🦘 オセアニア', -17.7134, 178.0650, 7],
  ['PG', 'パプアニューギニア', 'Papua New Guinea', '🦘 オセアニア', -6.3150, 143.9555, 6],
  ['SB', 'ソロモン諸島', 'Solomon Islands', '🦘 オセアニア', -9.6457, 160.1562, 7],
  ['VU', 'バヌアツ', 'Vanuatu', '🦘 オセアニア', -15.3767, 166.9592, 7],
  ['WS', 'サモア', 'Samoa', '🦘 オセアニア', -13.7590, -172.1046, 8],
  ['TO', 'トンガ', 'Tonga', '🦘 オセアニア', -21.1789, -175.1982, 8],
  ['KI', 'キリバス', 'Kiribati', '🦘 オセアニア', 1.8709, -157.3629, 7],
  ['TV', 'ツバル', 'Tuvalu', '🦘 オセアニア', -7.1095, 177.6493, 9],
  ['NR', 'ナウル', 'Nauru', '🦘 オセアニア', -0.5228, 166.9315, 11],
  ['PW', 'パラオ', 'Palau', '🦘 オセアニア', 7.5150, 134.5825, 8],
  ['FM', 'ミクロネシア連邦', 'Micronesia', '🦘 オセアニア', 7.4256, 150.5508, 7],
  ['MH', 'マーシャル諸島', 'Marshall Islands', '🦘 オセアニア', 7.1315, 171.1845, 7],
  ['AS', 'アメリカ領サモア', 'American Samoa', '🦘 オセアニア', -14.2710, -170.1322, 10],
  ['CK', 'クック諸島', 'Cook Islands', '🦘 オセアニア', -21.2367, -159.7777, 10],
  ['GU', 'グアム', 'Guam', '🦘 オセアニア', 13.4443, 144.7937, 11],
  ['MP', '北マリアナ諸島', 'Northern Mariana Islands', '🦘 オセアニア', 15.0979, 145.6739, 9],
  ['NC', 'ニューカレドニア', 'New Caledonia', '🦘 オセアニア', -20.9043, 165.6180, 8],
  ['NU', 'ニウエ', 'Niue', '🦘 オセアニア', -19.0544, -169.8672, 10],
  ['PF', 'フランス領ポリネシア', 'French Polynesia', '🦘 オセアニア', -17.6797, -149.4068, 7],
  ['TK', 'トケラウ', 'Tokelau', '🦘 オセアニア', -8.9674, -171.8559, 10],
  ['WF', 'ウォリス・フツナ', 'Wallis and Futuna', '🦘 オセアニア', -13.7687, -177.1561, 10],
  ['AQ', '南極地域', 'Antarctica', '🦘 オセアニア', -75.2509, -0.0713, 3],
];

const COUNTRIES: Record<string, { names: Record<string, string>; flag: string; region: string; lat: number; lon: number; zoom: number }> = (() => {
  const map: Record<string, { names: Record<string, string>; flag: string; region: string; lat: number; lon: number; zoom: number }> = {};
  RAW_WORLD_COUNTRIES.forEach(([code, ja, en, region, lat, lon, zoom]) => {
    const flagChar = code.length === 2
      ? String.fromCodePoint(...code.toUpperCase().split('').map((ch) => 127397 + ch.charCodeAt(0)))
      : '🌍';
    map[code] = {
      names: { ja, en, ko: en, zh: ja, zh_tw: ja },
      flag: flagChar || '🌍',
      region,
      lat,
      lon,
      zoom,
    };
  });
  return map;
})();

const INITIAL_SPOTS: Spot[] = [
  {
    id: 'spot-tokyo-1',
    userId: 'user-official',
    userName: 'wap 公式',
    userHandle: 'wap_official',
    userBadge: '👑 公式ガイド',
    userAvatar: '',
    isAnonymous: false,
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
      { fileUrl: OFFICIAL_SHIBUYA_IMAGE_URL, thumbUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=300&h=300&auto=format&fit=crop', fileType: 'image', fileName: 'shibuya.jpg', createdAt: '2026/08/12', isExifLocation: false }
    ],
    lat: 35.6595,
    lon: 139.7005,
    countryCode: 'JP',
    cityName: '東京都渋谷区道玄坂2丁目',
    address: '東京都渋谷区道玄坂2丁目',
    isExifLocation: false,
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

const RANKING_DIVISIONS: { id: RankingFilterType; emoji: string; label: string }[] = [
  { id: 'all', emoji: '👑', label: '総合' },
  { id: 'view', emoji: '🏔️', label: '景色' },
  { id: 'gourmet', emoji: '🍔', label: 'グルメ' },
  { id: 'cafe', emoji: '☕', label: 'カフェ' },
  { id: 'onsen', emoji: '♨️', label: '温泉' },
  { id: 'sauna', emoji: '🧖', label: 'サウナ' },
  { id: 'cottage_villa', emoji: '🏡', label: 'コテージ' },
  { id: 'inn', emoji: '🏠', label: '宿' },
  { id: 'shopping', emoji: '🛍️', label: '買物' },
  { id: 'rain', emoji: '🌧️', label: '雨の日' },
  { id: 'pet', emoji: '🐕', label: 'ペットOK' },
  { id: 'parking', emoji: '🅿️', label: '駐車場' },
  { id: 'video', emoji: '🎬', label: '動画' },
];

const FlickToggleSwitch = ({
  checked,
  onChange,
  activeColor = '#0284c7',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  activeColor?: string;
}) => {
  const dragStartXRef = useRef<number | null>(null);
  const movedDuringDragRef = useRef<boolean>(false);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onPointerDown={(e) => {
        dragStartXRef.current = e.clientX;
        movedDuringDragRef.current = false;
      }}
      onPointerMove={(e) => {
        if (dragStartXRef.current === null) return;
        const dx = e.clientX - dragStartXRef.current;
        if (dx > 8 && !checked) {
          movedDuringDragRef.current = true;
          dragStartXRef.current = null;
          onChange(true);
        } else if (dx < -8 && checked) {
          movedDuringDragRef.current = true;
          dragStartXRef.current = null;
          onChange(false);
        }
      }}
      onPointerUp={() => {
        const wasSwiped = movedDuringDragRef.current;
        dragStartXRef.current = null;
        movedDuringDragRef.current = false;
        if (!wasSwiped) {
          onChange(!checked);
        }
      }}
      onPointerCancel={() => {
        dragStartXRef.current = null;
        movedDuringDragRef.current = false;
      }}
      style={{
        width: '52px',
        height: '30px',
        minWidth: '52px',
        borderRadius: '999px',
        border: 'none',
        padding: '3px',
        background: checked ? activeColor : '#cbd5e1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        cursor: 'pointer',
        transition: 'background 0.2s ease, justify-content 0.2s ease',
        boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.18)',
        touchAction: 'pan-y',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: '24px',
          height: '24px',
          borderRadius: '50%',
          background: '#ffffff',
          boxShadow: '0 2px 5px rgba(0,0,0,0.25)',
          display: 'block',
          transition: 'transform 0.2s ease',
        }}
      />
    </button>
  );
};

function getMapTileConfig(theme: MapThemeType): { url: string; filterCss: string } {
  const osmUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  if (theme === 'dark') {
    return {
      url: osmUrl,
      filterCss: 'invert(1) hue-rotate(180deg) brightness(0.78) contrast(1.15) saturate(0.85)',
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

function getMapContainerBgColor(_theme?: MapThemeType): string {
  return "#050914";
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
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.setAttribute('muted', 'true');
      video.style.position = 'fixed';
      video.style.left = '-9999px';
      video.style.top = '-9999px';
      video.style.width = '4px';
      video.style.height = '4px';
      video.style.opacity = '0.01';
      video.style.pointerEvents = 'none';

      if (typeof document !== 'undefined' && document.body) {
        document.body.appendChild(video);
      }

      let settled = false;
      let triedFallbackSeek = false;

      const finish = (resultUrl: string) => {
        if (settled) return;
        settled = true;
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
          if (video.parentNode) {
            video.parentNode.removeChild(video);
          }
          URL.revokeObjectURL(objectUrl);
        } catch {}
        resolve(resultUrl || placeholder);
      };

      const captureFrame = (): string | null => {
        try {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          if (!vw || !vh || vw < 2 || vh < 2) return null;
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = Math.max(270, Math.round((480 * vh) / vw));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUri = canvas.toDataURL('image/jpeg', 0.9);
            if (dataUri && dataUri.length > 1000 && !dataUri.startsWith('data:,')) {
              return dataUri;
            }
          }
        } catch {}
        return null;
      };

      const handleReadyToCapture = () => {
        setTimeout(() => {
          if (settled) return;
          const captured = captureFrame();
          if (captured) {
            finish(captured);
          } else if (!triedFallbackSeek) {
            triedFallbackSeek = true;
            try {
              video.currentTime = 0.02;
            } catch {}
          }
        }, 120);
      };

      video.onloadedmetadata = () => {
        const dur = video.duration && isFinite(video.duration) ? video.duration : 1;
        const targetTime = Math.min(Math.max(0.08, dur * 0.1), 1.2);
        try {
          video.currentTime = targetTime;
        } catch {
          handleReadyToCapture();
        }
      };

      video.onseeked = handleReadyToCapture;
      video.onloadeddata = handleReadyToCapture;
      video.oncanplay = handleReadyToCapture;

      try {
        video.load();
      } catch {}

      video.onerror = () => finish(placeholder);
      setTimeout(() => {
        if (!settled) {
          const captured = captureFrame();
          finish(captured || placeholder);
        }
      }, 4800);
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
    user_name: spot.isAnonymous ? '匿名ユーザー' : spot.userName,
    user_avatar: spot.isAnonymous ? '' : (spot.userAvatar || ''),
    is_official: Boolean(spot.isOfficial),
    is_featured: Boolean(spot.isFeatured),
    is_first_explorer: Boolean(spot.isFirstExplorer),
    views_count: Number(spot.viewsCount || 0),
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
      <div
        onContextMenu={(e) => e.preventDefault()}
        style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', WebkitTouchCallout: 'none', userSelect: 'none' }}
      >
        <img
          src={safePoster}
          alt={spotTitle || 'video thumbnail'}
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spotTitle || 'VIDEO', true);
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none', WebkitTouchCallout: 'none' }}
        />
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', WebkitTouchCallout: 'none', userSelect: 'none' }}
    >
      <video
        ref={videoRef}
        src={src}
        poster={safePoster}
        autoPlay
        loop
        muted={isMuted}
        playsInline
        controls={false}
        disablePictureInPicture
        controlsList="nodownload nofullscreen noremoteplayback"
        preload="metadata"
        onContextMenu={(e) => e.preventDefault()}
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
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none', WebkitTouchCallout: 'none' }}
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
          top: '12px',
          right: '14px',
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

const MapLibreMapComponent = ({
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
  const markersRef = useRef<any[]>([]);
  const placeLabelsRef = useRef<any[]>([]);
  const maplibreLibRef = useRef<any>(null);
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

  const [hqThumbCache, setHqThumbCache] = useState<Record<string, string>>({});
  const [mapTick, setMapTick] = useState<number>(0);
  const [currentZoomForCluster, setCurrentZoomForCluster] = useState<number>(zoom);
  const bgColor = "#050914";
  const tileConfig = useMemo(() => getMapTileConfig(theme), [theme]);

  hqThumbCacheRef.current = hqThumbCache;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const cssId = 'maplibre-gl-css-cdn';
    if (!document.getElementById(cssId)) {
      const link = document.createElement('link');
      link.id = cssId;
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';
      document.head.appendChild(link);
    }
  }, []);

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
    }, 300);

    const setupMap = async () => {
      try {
        const mlModule: any = await import('maplibre-gl');
        const maplibregl = mlModule.default || mlModule;
        if (isCancelled || !mapRef.current || mapInstanceRef.current) return;

        maplibreLibRef.current = maplibregl;
      const ml = maplibregl as unknown as { workerUrl?: string; setWorkerUrl?: (url: string) => void };
      if (typeof ml.setWorkerUrl === "function") {
        ml.setWorkerUrl("/maplibre-gl-worker.mjs");
      } else {
        ml.workerUrl = "/maplibre-gl-worker.mjs";
      }


        const map = new maplibregl.Map({
          container: mapRef.current,
          center: [center[1], center[0]],
          zoom: Math.max(2, Math.min(17, zoom - 1)),
          minZoom: 2,
          maxZoom: 18,
          attributionControl: false,
          doubleClickZoom: false,
          style: "https://tiles.openfreemap.org/styles/liberty",
        });

        mapInstanceRef.current = map; (globalThis as { __wapMapInstance?: unknown }).__wapMapInstance = mapInstanceRef.current;
      const applyGlobe = () => {
        try {
          const m = map as unknown as { setProjection?: (p: { type: string }) => void };
          if (typeof m.setProjection === "function") m.setProjection({ type: "globe" });
        } catch {}
      };
      applyGlobe();
      map.on("style.load", applyGlobe);
      map.once("load", applyGlobe);
        
// === wap Globe Flight Arc & Dark Theme Helper ===
const wapBuildGreatCircleArc = (
  from: [number, number],
  to: [number, number],
  steps = 48
): [number, number][] => {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lon1 = toRad(from[0]);
  const lat1 = toRad(from[1]);
  const lon2 = toRad(to[0]);
  const lat2 = toRad(to[1]);

  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((lat2 - lat1) / 2) ** 2 +
          Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2
      )
    );
  if (d < 0.0001) return [from, to];

  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
    const lon = Math.atan2(y, x);
    coords.push([toDeg(lon), toDeg(lat)]);
  }
  return coords;
};

const wapCalcBearing = (from: [number, number], to: [number, number]): number => {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lon1 = toRad(from[0]);
  const lat1 = toRad(from[1]);
  const lon2 = toRad(to[0]);
  const lat2 = toRad(to[1]);
  const y = Math.sin(lon2 - lon1) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
};

const wapEnsurePlaneIcon = (map: any) => {
  if (!map || typeof map.hasImage !== "function" || map.hasImage("wap-plane-icon")) return;
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = "#e0f2fe";
  ctx.shadowColor = "#38bdf8";
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(4, -4);
  ctx.lineTo(15, 3);
  ctx.lineTo(15, 6);
  ctx.lineTo(4, 2);
  ctx.lineTo(3, 12);
  ctx.lineTo(7, 15);
  ctx.lineTo(7, 17);
  ctx.lineTo(0, 15);
  ctx.lineTo(-7, 17);
  ctx.lineTo(-7, 15);
  ctx.lineTo(-3, 12);
  ctx.lineTo(-4, 2);
  ctx.lineTo(-15, 6);
  ctx.lineTo(-15, 3);
  ctx.lineTo(-4, -4);
  ctx.closePath();
  ctx.fill();
  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage("wap-plane-icon", imgData, { pixelRatio: 2 });
};

const wapApplyGlobeDarkMode = (map: any, enabled: boolean) => {
  try {
    const layers = map.getStyle?.()?.layers || [];
    for (const layer of layers) {
      const id = layer.id || "";
      if (id.startsWith("wap-flight-")) continue;
      if (layer.type === "background") {
        map.setPaintProperty(id, "background-color", "#050914");
      } else if (layer.type === "fill" && /water|ocean/i.test(id)) {
        map.setPaintProperty(id, "fill-color", "#0b192c");
      } else if (layer.type === "fill" && /land|earth|park|wood|grass|residential/i.test(id)) {
        map.setPaintProperty(id, "fill-color", "#16263d");
      } else if (layer.type === "line" && /boundary|border|admin/i.test(id)) {
        map.setPaintProperty(id, "line-color", "#38bdf8");
        map.setPaintProperty(id, "line-opacity", 0.45);
      }
    }
  } catch {}
};
// === end wap Globe Flight Arc Helper ===

const wapSyncGlobeFlightOverlay = (
  map: any,
  opts: {
    enabled: boolean;
    spots: any[];
    myOwnerIds: Set<string>;
    isMyOwnedSpot?: (s: any) => boolean;
  }
) => {
  const ARC_SRC = "wap-flight-arcs-src";
  const ARC_GLOW = "wap-flight-arcs-glow";
  const ARC_CORE = "wap-flight-arcs-core";
  const PLANE_SRC = "wap-flight-planes-src";
  const PLANE_LYR = "wap-flight-planes-layer";
  const PLANE_ICON = "wap-flight-plane-icon-yellow";

  let rafId: number | null = null;
  let cancelled = false;
  let onStyleData: (() => void) | null = null;

  const cleanup = () => {
    cancelled = true;
    if (rafId !== null) {
      try { cancelAnimationFrame(rafId); } catch {}
      rafId = null;
    }
    if (onStyleData && typeof map?.off === "function") {
      try { map.off("styledata", onStyleData); } catch {}
      onStyleData = null;
    }
    try {
      [PLANE_LYR, ARC_CORE, ARC_GLOW].forEach((id) => {
        if (map?.getLayer?.(id)) map.removeLayer(id);
      });
      [PLANE_SRC, ARC_SRC].forEach((id) => {
        if (map?.getSource?.(id)) map.removeSource(id);
      });
    } catch {}
  };

  if (!map || typeof map.addSource !== "function" || !opts.enabled) {
    cleanup();
    return cleanup;
  }

  const pickCoord = (s: any): [number, number] | null => {
    if (!s) return null;
    const lat = Number(s.lat ?? s.latitude ?? s.coords?.[1] ?? s.location?.lat);
    const lng = Number(s.lng ?? s.lon ?? s.longitude ?? s.coords?.[0] ?? s.location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lng, lat];
  };

  const distDeg = (a: [number, number], b: [number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1]);

  // マイマップ（自分の投稿ピン）のみを対象にする。0〜1件なら線も飛行機も出さない
  const rawSpots = Array.isArray(opts.spots) ? opts.spots : [];
  const owned = rawSpots.filter((s) => {
  if (!s) return false;
  if (typeof opts.isMyOwnedSpot === "function") return Boolean(opts.isMyOwnedSpot(s));
  const uid = String(s.userId ?? s.user_id ?? s.ownerId ?? "").trim();
  if (!uid) return false;
  const ids = opts?.myOwnerIds;
  if (!ids) return false;
  if (Array.isArray(ids)) return ids.map(String).includes(uid);
  if (typeof ids.has === "function") return ids.has(uid);
  return false;
});

  const coords: [number, number][] = [];
  for (const s of owned) {
    const c = pickCoord(s);
    if (!c) continue;
    if (coords.every((prev) => distDeg(prev, c) > 1.5)) coords.push(c);
    if (coords.length >= 10) break;
  }

  if (coords.length < 2) {
    cleanup();
    return cleanup;
  }

  const buildArc = (a: [number, number], b: [number, number], steps = 48) => {
    const pts: [number, number][] = [];
    const d = Math.max(1, distDeg(a, b));
    const lift = Math.min(28, d * 0.22);
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const nx = -(b[1] - a[1]) / d;
    const ny = (b[0] - a[0]) / d;
    const cx = mx + nx * lift * 0.25;
    const cy = Math.max(-80, Math.min(80, my + Math.abs(lift) * 0.45 + ny * lift * 0.15));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      pts.push([
        u * u * a[0] + 2 * u * t * cx + t * t * b[0],
        u * u * a[1] + 2 * u * t * cy + t * t * b[1],
      ]);
    }
    return pts;
  };

  const bearingDeg = (a: [number, number], b: [number, number]) => {
    const toRad = (v: number) => (v * Math.PI) / 180;
    const toDeg = (v: number) => (v * 180) / Math.PI;
    const lat1 = toRad(a[1]);
    const lat2 = toRad(b[1]);
    const dLon = toRad(b[0] - a[0]);
    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  };

  const arcs: [number, number][][] = [];
  for (let i = 0; i < coords.length - 1; i++) {
    arcs.push(buildArc(coords[i], coords[i + 1]));
  }
  if (coords.length >= 3) {
    arcs.push(buildArc(coords[coords.length - 1], coords[0]));
  }

  const lineGeoJson = {
    type: "FeatureCollection",
    features: arcs.map((coordsLine, idx) => ({
      type: "Feature",
      properties: { idx },
      geometry: { type: "LineString", coordinates: coordsLine },
    })),
  };

  const ensurePlaneIcon = () => {
    try {
      if (map.hasImage?.(PLANE_ICON)) return;
      const size = 64;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(6, -6);
      ctx.lineTo(24, 6);
      ctx.lineTo(24, 12);
      ctx.lineTo(6, 7);
      ctx.lineTo(5, 19);
      ctx.lineTo(13, 24);
      ctx.lineTo(13, 28);
      ctx.lineTo(0, 24);
      ctx.lineTo(-13, 28);
      ctx.lineTo(-13, 24);
      ctx.lineTo(-5, 19);
      ctx.lineTo(-6, 7);
      ctx.lineTo(-24, 12);
      ctx.lineTo(-24, 6);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      map.addImage(PLANE_ICON, ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
    } catch {}
  };

  const initialPlanes = {
    type: "FeatureCollection",
    features: arcs.map((line, idx) => ({
      type: "Feature",
      properties: { idx, bearing: bearingDeg(line[0], line[1] || line[0]) },
      geometry: { type: "Point", coordinates: line[0] },
    })),
  };

  const applyLayers = () => {
    if (cancelled) return;
    try {
      ensurePlaneIcon();
      if (!map.getSource(ARC_SRC)) map.addSource(ARC_SRC, { type: "geojson", data: lineGeoJson });
      else map.getSource(ARC_SRC).setData(lineGeoJson);

      if (!map.getLayer(ARC_GLOW)) {
        map.addLayer({
          id: ARC_GLOW,
          type: "line",
          source: ARC_SRC,
          paint: { "line-color": "#facc15", "line-width": 7.5, "line-opacity": 0.5, "line-blur": 4 },
        });
      } else {
        map.setPaintProperty(ARC_GLOW, "line-color", "#facc15");
        map.setPaintProperty(ARC_GLOW, "line-opacity", 0.5);
      }

      if (!map.getLayer(ARC_CORE)) {
        map.addLayer({
          id: ARC_CORE,
          type: "line",
          source: ARC_SRC,
          paint: { "line-color": "#fef08a", "line-width": 2.4, "line-opacity": 0.98 },
        });
      } else {
        map.setPaintProperty(ARC_CORE, "line-color", "#fef08a");
        map.setPaintProperty(ARC_CORE, "line-opacity", 0.98);
      }
            try {
              if (map.getLayer(ARC_GLOW)) map.setLayoutProperty(ARC_GLOW, "visibility", "none");
              if (map.getLayer(ARC_CORE)) map.setLayoutProperty(ARC_CORE, "visibility", "none");
            } catch {}

      if (!map.getSource(PLANE_SRC)) map.addSource(PLANE_SRC, { type: "geojson", data: initialPlanes });
      else map.getSource(PLANE_SRC).setData(initialPlanes);

      if (!map.getLayer(PLANE_LYR)) {
        map.addLayer({
          id: PLANE_LYR,
          type: "symbol",
          source: PLANE_SRC,
          layout: {
            "icon-image": PLANE_ICON,
            "icon-size": 0.65,
            "icon-rotate": ["get", "bearing"],
            "icon-rotation-alignment": "map",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
      }
    } catch {}
  };

  applyLayers();
  let lastLockAt = 0;
  onStyleData = () => {
    const now = performance.now();
    if (now - lastLockAt < 250) return;
    lastLockAt = now;
    try {
      const m = map as unknown as {
        setSky?: (s: Record<string, unknown>) => void;
        getLayer?: (id: string) => unknown;
        setPaintProperty?: (id: string, prop: string, val: unknown) => void;
      };
      if (typeof m.setSky === "function") {
        m.setSky({
          "sky-color": "#050914",
          "horizon-color": "#1d3557",
          "fog-color": "#070b18",
          "sky-horizon-blend": 0.65,
          "horizon-fog-blend": 0.5,
          "fog-ground-blend": 0.6,
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.4, 8, 0],
      });
      }
      if (m.getLayer?.("wap-flight-arcs-glow")) {
        m.setPaintProperty?.("wap-flight-arcs-glow", "line-color", "#facc15");
        m.setPaintProperty?.("wap-flight-arcs-glow", "line-opacity", 0.5);
      }
      if (m.getLayer?.("wap-flight-arcs-core")) {
        m.setPaintProperty?.("wap-flight-arcs-core", "line-color", "#fef08a");
        m.setPaintProperty?.("wap-flight-arcs-core", "line-opacity", 0.98);
      }
    } catch {}
  };
  const wapLockFlightArcColors = (targetMap: unknown) => {
  try {
    const m = targetMap as {
      getLayer?: (id: string) => unknown;
      setPaintProperty?: (id: string, prop: string, val: unknown) => void;
    };
    if (!m || typeof m.getLayer !== "function" || typeof m.setPaintProperty !== "function") return;
    if (m.getLayer("wap-flight-arcs-glow")) {
      m.setPaintProperty("wap-flight-arcs-glow", "line-color", "#facc15");
      m.setPaintProperty("wap-flight-arcs-glow", "line-opacity", 0.5);
    }
    if (m.getLayer("wap-flight-arcs-core")) {
      m.setPaintProperty("wap-flight-arcs-core", "line-color", "#fef08a");
      m.setPaintProperty("wap-flight-arcs-core", "line-opacity", 0.98);
    }
  } catch {}
};
if (typeof map.on === "function") {
    map.on("styledata", onStyleData);
        if (typeof map.once === "function") {
          map.once("idle", () => wapLockFlightArcColors(map));
        }
        wapLockFlightArcColors(map);
  }

  const start = performance.now();
  const tick = (now: number) => {
    if (cancelled) return;
    try {
      const planeSrc = map.getSource?.(PLANE_SRC);
      if (planeSrc && typeof planeSrc.setData === "function") {
        const tBase = ((now - start) / 7000) % 1;
        const features = arcs.map((line, idx) => {
          const prog = (tBase + idx * 0.23) % 1;
          const exactIdx = prog * (line.length - 1);
          const i0 = Math.floor(exactIdx);
          const i1 = Math.min(line.length - 1, i0 + 1);
          const frac = exactIdx - i0;
          const p0 = line[i0];
          const p1 = line[i1];
          return {
            type: "Feature",
            properties: { idx, bearing: bearingDeg(p0, p1) },
            geometry: {
              type: "Point",
              coordinates: [p0[0] + (p1[0] - p0[0]) * frac, p0[1] + (p1[1] - p0[1]) * frac],
            },
          };
        });
        planeSrc.setData({ type: "FeatureCollection", features });
      }
    } catch {}
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  return cleanup;
};


(globalThis as { wapSyncGlobeFlightOverlay?: unknown }).wapSyncGlobeFlightOverlay = wapSyncGlobeFlightOverlay;
const applySpaceBackdrop = () => {
          try {
            const container = map.getContainer?.();
            if (container) {
              container.style.background =
                "radial-gradient(circle at 50% 45%, #111b3a 0%, #070b18 58%, #020308 100%)";
              if (container.parentElement instanceof HTMLElement) {
                container.parentElement.style.background = "#03050c";
              }
            }
            const m = map as unknown as {
              setSky?: (sky: Record<string, unknown>) => void;
            };
            if (typeof m.setSky === "function") {
              m.setSky({
                "sky-color": "#050914",
                "horizon-color": "#1d3557",
                "fog-color": "#070b18",
                "sky-horizon-blend": 0.65,
                "horizon-fog-blend": 0.5,
                "fog-ground-blend": 0.6,
                "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.4, 8, 0]
              });
            }
          } catch {}
        };
        applySpaceBackdrop();
        map.on("style.load", applySpaceBackdrop);
        map.once("load", applySpaceBackdrop);

        const applyMapLocaleAndLabels = () => {
          try {
            const rawLang =
              (typeof window !== "undefined" &&
                (window as unknown as { __WAP_LANG__?: string }).__WAP_LANG__) ||
              (typeof navigator !== "undefined" ? navigator.language : "en") ||
              "en";
            const lang = String(rawLang).toLowerCase().split("-")[0] || "en";
            const styleObj = map.getStyle();
            const layers = styleObj?.layers || [];
            const nameExpr =
              lang === "ja"
                ? ["coalesce", ["get", "name:ja"], ["get", "name:latin"], ["get", "name"]]
                : ["coalesce", ["get", "name:" + lang], ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];

            const symbolInfo = [];
            for (const layer of layers) {
              if (layer.type !== "symbol") continue;
              symbolInfo.push({ id: layer.id, sourceLayer: (layer as { "source-layer"?: string })["source-layer"] || "" });
              try {
                map.setLayoutProperty(layer.id, "text-field", nameExpr as unknown as string);
              } catch {}
            }
            if (typeof window !== "undefined") {
              (window as unknown as { __WAP_MAP_SYMBOL_LAYERS__?: unknown }).__WAP_MAP_SYMBOL_LAYERS__ = symbolInfo;
            }
          } catch {}
        };
        map.on("style.load", applyMapLocaleAndLabels);
        map.once("load", applyMapLocaleAndLabels);


      try {
        const m = map as unknown as { setProjection?: (p: { type: string }) => void };
        if (typeof m.setProjection === "function") m.setProjection({ type: "globe" });
      } catch {}


        map.on('load', () => {
          notifyReadyOnce();
          setMapTick((v) => v + 1);
        });

        const syncViewportState = () => {
          if (rafId !== null) return;
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (!mapInstanceRef.current || isCancelled) return;
            const c = mapInstanceRef.current.getCenter();
            const z = mapInstanceRef.current.getZoom() + 1;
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
          if (e?.lngLat) {
            onDoubleTapRef.current(e.lngLat.lat, e.lngLat.lng);
          }
        });

        if (typeof ResizeObserver !== 'undefined' && mapRef.current) {
          resizeObserver = new ResizeObserver(() => {
            if (mapInstanceRef.current) {
              try { mapInstanceRef.current.resize(); } catch {}
            }
          });
          resizeObserver.observe(mapRef.current);
        }

        setTimeout(() => {
          if (!isCancelled && mapInstanceRef.current) {
            try { mapInstanceRef.current.resize(); } catch {}
            setMapTick((v) => v + 1);
            notifyReadyOnce();
          }
        }, 80);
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
      markersRef.current.forEach((m) => {
        try { m.remove(); } catch {}
      });
      markersRef.current = [];
      placeLabelsRef.current.forEach((m) => {
        try { m.remove(); } catch {}
      });
      placeLabelsRef.current = [];
      if (mapInstanceRef.current) {
        try { mapInstanceRef.current.remove(); } catch {}
        mapInstanceRef.current = null; (globalThis as { __wapMapInstance?: unknown }).__wapMapInstance = mapInstanceRef.current;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    try {
      const src = map.getSource('wapTiles');
      if (src && typeof src.setTiles === 'function') {
        src.setTiles([tileConfig.url]);
      }
    } catch {}
  }, [tileConfig.url]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setTimeout(() => {
      try {
        map.resize();
        setMapTick((v) => v + 1);
      } catch {}
    }, 60);
  }, [theme, isVisibleTab]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !targetCenter || targetZoom === null) return;
    try {
      map.flyTo({
        center: [targetCenter[1], targetCenter[0]],
        zoom: Math.max(2, Math.min(17, targetZoom - 1)),
        duration: 280,
      });
      setCurrentZoomForCluster(targetZoom);
    } catch {}
  }, [targetCenter, targetZoom]);

  useEffect(() => {
    const maplibregl = maplibreLibRef.current;
    const map = mapInstanceRef.current;
    if (!maplibregl || !map) return;

    placeLabelsRef.current.forEach((m) => {
      try { m.remove(); } catch {}
    });
    placeLabelsRef.current = [];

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

        const fontSizePx = getCountryFontSizePx(code);
        const el = document.createElement('div');
        el.className = 'wap-lang-country-label';
        el.style.cssText = `font-size:${fontSizePx}px;font-weight:900;letter-spacing:0.03em;color:${textColor};text-shadow:${outlineShadow};white-space:nowrap;pointer-events:none;`;
        el.textContent = label;

        try {
          const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([c.lon, c.lat])
            .addTo(map);
          placeLabelsRef.current.push(marker);
        } catch {}
      });
    }

    if (activeZoom >= 6) {
      LOCALIZED_PLACE_LABELS.forEach((place) => {
        if (activeZoom < place.minZoom) return;
        const label = getLocalizedLabelText(place.names, userLang);
        if (!label || seenLabels.has(label)) return;
        seenLabels.add(label);

        const fontSize = activeZoom >= 9 ? '14px' : '12.5px';
        const el = document.createElement('div');
        el.className = 'wap-lang-city-label';
        el.style.cssText = `font-size:${fontSize};font-weight:900;letter-spacing:0.02em;color:${textColor};background:${haloColor};padding:2px 8px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.14);white-space:nowrap;pointer-events:none;border:1.5px solid rgba(100,116,139,0.35);`;
        el.textContent = label;

        try {
          const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([place.lon, place.lat])
            .addTo(map);
          placeLabelsRef.current.push(marker);
        } catch {}
      });
    }
  }, [userLang, currentZoomForCluster, theme, mapTick]);

  useEffect(() => {
    const maplibregl = maplibreLibRef.current;
    const map = mapInstanceRef.current;
    if (!maplibregl || !map) return;

    markersRef.current.forEach((m) => {
      try { m.remove(); } catch {}
    });
    markersRef.current = [];

    const activeZoom = currentZoomForCluster || 5;
    const clusterRadiusDeg =
      activeZoom <= 3 ? 4.2 :
      activeZoom <= 5 ? 1.8 :
      activeZoom <= 7 ? 0.65 :
      activeZoom <= 9 ? 0.18 :
      activeZoom <= 11 ? 0.035 :
      activeZoom <= 13 ? 0.006 : 0.0008;

    let bounds: any = null;
    try {
      if (typeof map.getBounds === 'function') {
        bounds = map.getBounds();
      }
    } catch {}

    const candidateSpots = bounds
      ? spots.filter((spot) => {
          if (focusedSpotId && spot.id === focusedSpotId) return true;
          if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lon)) return false;
          const sw = bounds.getSouthWest();
          const ne = bounds.getNorthEast();
          const latPad = Math.max(0.25, (ne.lat - sw.lat) * 0.35);
          const lonPad = Math.max(0.25, (ne.lng - sw.lng) * 0.35);
          return (
            spot.lat >= sw.lat - latPad &&
            spot.lat <= ne.lat + latPad &&
            spot.lon >= sw.lng - lonPad &&
            spot.lon <= ne.lng + lonPad
          );
        })
      : spots;

    const clusters: { lat: number; lon: number; spots: Spot[]; score: number }[] = [];

    candidateSpots.forEach((spot) => {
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

    const sortedClusters = [...clusters].sort((a, b) => {
      const aFocused = focusedSpotId && a.spots.some((sp) => sp.id === focusedSpotId) ? 1 : 0;
      const bFocused = focusedSpotId && b.spots.some((sp) => sp.id === focusedSpotId) ? 1 : 0;
      if (aFocused !== bFocused) return bFocused - aFocused;
      return b.score - a.score;
    });

    const top20Clusters = new Set(sortedClusters.slice(0, 20));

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
      const isTopThumbnail = top20Clusters.has(cl) || isFocused;

      const scaleStyle = isFocused
        ? 'transform: scale(1.42); opacity: 1;'
        : hasAnyFocus
        ? 'transform: scale(0.82); opacity: 0.42;'
        : 'transform: scale(1); opacity: 1;';

      const placeNameForTip = formatSpotAddressDisplay(spot, userLang, baseCountryCode);
      const tipLabel = count > 1 ? `${placeNameForTip}（他${count - 1}件）` : `${placeNameForTip}・${spot.title || ''}`;

      const el = document.createElement('div');
      el.style.cursor = 'pointer';
      el.style.zIndex = isFocused ? '1700' : isTopThumbnail ? '500' : '250';
      el.title = tipLabel;

      if (!isTopThumbnail) {
        el.innerHTML = `
<div style="width:18px;height:18px;display:flex;align-items:center;justify-content:center;transition:transform 0.2s ease, opacity 0.2s ease;${scaleStyle}">
  <div style="width:12px;height:12px;border-radius:50%;background:${PIN_BLUE_COLOR};border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.32);"></div>
</div>
`;
      } else {
        const rawUrl = resolveSpotThumbnailSrc(spot);
        const fallbackSvg = escapeHtmlAttr(createCustomSpotPlaceholder(placeNameForTip || 'WAP', spot.fileType === 'video'));
        const resolvedSrc = isFocused ? (hqThumbCache[spot.id] || rawUrl) : rawUrl;
        const imgUrl = escapeHtmlAttr(resolvedSrc);
        const isViewSeasonMatch = Boolean(
          currentSeason &&
          spot.category === 'view' &&
          spot.season === currentSeason &&
          isViewModeActive
        );

        const badgeHtml =
          count > 1
            ? `<div style="position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;padding:0 4px;border-radius:999px;background:#ef4444;color:#ffffff;border:2px solid #ffffff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.3);z-index:3;">+${Math.min(99, count - 1)}</div>`
            : isViewSeasonMatch
            ? `<div style="position:absolute;top:-2px;right:-2px;width:18px;height:18px;border-radius:999px;background:#0ea5e9;color:#ffffff;border:1.5px solid #ffffff;font-size:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 5px rgba(0,0,0,0.28);z-index:3;">${SEASON_META[currentSeason!].emoji}</div>`
            : '';

        const borderHighlight = isFocused
          ? 'border:3px solid #f59e0b;box-shadow:0 8px 22px rgba(245,158,11,0.65);'
          : 'border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.32);';

        el.innerHTML = `
<div style="width:46px;height:52px;position:relative;transition:transform 0.2s ease, opacity 0.2s ease;transform-origin:bottom center;${scaleStyle}">
  <div style="width:38px;height:38px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0f172a;${borderHighlight}position:absolute;top:2px;left:4px;overflow:hidden;">
    <img src="${imgUrl}" alt="" decoding="async" onerror="this.onerror=null;this.src='${fallbackSvg}'" style="width:100%;height:100%;object-fit:cover;transform:rotate(45deg) scale(1.42);display:block;" />
  </div>
  ${badgeHtml}
</div>
`;
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isFocused) {
          onFocusSpotRef.current(spot.id);
          return;
        }
        if (count > 1) {
          onSelectClusterRef.current(groupSpots);
        } else {
          onSelectSpotRef.current(spot);
        }
      });

      try {
        const marker = new maplibregl.Marker({
          element: el,
          anchor: isTopThumbnail ? 'bottom' : 'center',
        })
          .setLngLat([cl.lon, cl.lat])
          .addTo(map);
        markersRef.current.push(marker);
      } catch {}
    });
  }, [spots, hqThumbCache, currentZoomForCluster, mapTick, focusedSpotId, currentSeason, baseCountryCode, isViewModeActive, userLang]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'absolute', inset: 0, background: bgColor, touchAction: 'auto' }}>
      <style>{`
      .wap-maplibre-tile-pane .maplibregl-canvas,
      .wap-maplibre-tile-pane canvas {
        filter: ${tileConfig.filterCss} !important;
      }
`}</style>
      <div
        ref={(el) => {
            (mapRef as { current: HTMLDivElement | null }).current = el;
            const host = el?.parentElement;
            const svg = host?.querySelector('svg[data-wap-arc-overlay="1"]') as SVGSVGElement | null;
            const w = host as (HTMLElement & { __wapArcTimer?: number }) | null;
            if (w && !w.__wapArcTimer) {
              w.__wapArcTimer = window.setInterval(() => {
                const m = (window as unknown as { __wapMapInstance?: { project?: (c: [number, number]) => { x: number; y: number }; getLayer?: (id: string) => unknown; setLayoutProperty?: (id: string, p: string, v: string) => void } }).__wapMapInstance;
                if (!svg || !m || typeof m.project !== "function") return;
                try {
                  if (m.getLayer?.("wap-flight-arcs-glow")) m.setLayoutProperty?.("wap-flight-arcs-glow", "visibility", "none");
                  if (m.getLayer?.("wap-flight-arcs-core")) m.setLayoutProperty?.("wap-flight-arcs-core", "visibility", "none");
                } catch {}
              }, 400);
            }
          }}
        className="wap-maplibre-tile-pane"
        style={{ width: '100%', height: '100%', minHeight: '200px', background: bgColor }}
      />
        <svg
          data-wap-arc-overlay="1"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 5, overflow: "visible" }}
        />
    </div>
  );
};
type CountryEntry = (typeof COUNTRIES)[string];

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
  const filteredCountries = useMemo(() => {
    const q = countrySearchQuery.trim().toLowerCase();
    return Object.entries(COUNTRIES).reduce<Record<string, Array<[string, CountryEntry]>>>((acc, [code, entry]) => {
      const labelText = getLocalizedLabelText(entry.names as Record<string, string>, userLangCode).toLowerCase();
      const matches = !q || code.toLowerCase().includes(q) || labelText.includes(q) || (entry.region || '').toLowerCase().includes(q);
      if (!matches) return acc;
      const reg = entry.region || 'Other';
      (acc[reg] ??= []).push([code, entry]);
      return acc;
    }, {});
  }, [countrySearchQuery, userLangCode]);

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
  const avatarPinchDistRef = useRef<number | null>(null);
  const avatarPinchScaleRef = useRef<number>(1);
  const avatarPointersRef = useRef<Map<number,  { x: number; y: number }>>(new Map());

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
  const timelineLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [eulaChecked, setEulaChecked] = useState<boolean>(false);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState<boolean>(false);

  const [currentTab, setCurrentTab] = useState<TabType>('map');
  const [selectedCategories, setSelectedCategories] = useState<ViewCategory[]>([
    'view', 'gourmet', 'rain', 'cafe', 'onsen', 'shopping', 'cottage_villa', 'sauna', 'inn',
  ]);
  const [filterPetOk, setFilterPetOk] = useState<boolean>(false);
  const [filterParkingOk, setFilterParkingOk] = useState<boolean>(false);
  const [filterSavedOnly, setFilterSavedOnly] = useState<boolean>(false);
  const [filterMinLikes, setFilterMinLikes] = useState<number>(0);
  const [isMinLikesPickerOpen, setIsMinLikesPickerOpen] = useState<boolean>(false);
  const [rankingFilter, setRankingFilter] = useState<RankingFilterType>('all');
  const [focusedSpotId, setFocusedSpotId] = useState<string | null>(null);
  const [isModeSelectScreenOpen, setIsModeSelectScreenOpen] = useState<boolean>(false);
  const [mapTheme, setMapTheme] = useState<MapThemeType>('light');
  const [displayScope, setDisplayScope] = useState<DisplayScope>('world');
  useEffect(() => {
    (globalThis as { __wapMapScope?: unknown }).__wapMapScope = displayScope;
  }, [displayScope]);
  useEffect(() => {
    const m = (globalThis as { __wapMapInstance?: unknown }).__wapMapInstance
      ?? ((globalThis as { __wapMapRef?: { current?: unknown } }).__wapMapRef?.current ?? null);
    if (!m) return;
    try {
      if (typeof (m as { setSky?: unknown }).setSky === "function") {
        (m as { setSky: (s: Record<string, unknown>) => void }).setSky({
          "sky-color": "#050914",
          "horizon-color": "#1d3557",
          "fog-color": "#070b18",
          "sky-horizon-blend": 0.65,
          "horizon-fog-blend": 0.5,
          "fog-ground-blend": 0.6,
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.4, 8, 0],
        });
      }
      const mapTyped = m as {
        getLayer?: (id: string) => unknown;
        setPaintProperty?: (id: string, prop: string, val: unknown) => void;
      };
      if (mapTyped.getLayer?.("wap-flight-arcs-glow")) {
        mapTyped.setPaintProperty?.("wap-flight-arcs-glow", "line-color", "#facc15");
        mapTyped.setPaintProperty?.("wap-flight-arcs-glow", "line-opacity", 0.5);
      }
      if (mapTyped.getLayer?.("wap-flight-arcs-core")) {
        mapTyped.setPaintProperty?.("wap-flight-arcs-core", "line-color", "#fef08a");
        mapTyped.setPaintProperty?.("wap-flight-arcs-core", "line-opacity", 0.98);
      }
    } catch {}
  }, [mapTheme, displayScope]);
 (globalThis as { __wapMapScope?: unknown }).__wapMapScope = displayScope;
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
  const [isPostAnonymous, setIsPostAnonymous] = useState<boolean>(false);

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
  const [currentMapZoom, setCurrentMapZoom] = useState<number>(5); (globalThis as { __wapCurrentZoom?: number }).__wapCurrentZoom = currentMapZoom;

  const [targetCenter, setTargetCenter] = useState<[number, number] | null>(null);
  const [targetZoom, setTargetZoom] = useState<number | null>(null);

  const [likedSpotIds, setLikedSpotIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const hasCompletedOnboarding = Boolean(localStorage.getItem('wap_onboarded_v1'));
        if (!hasCompletedOnboarding) {
          localStorage.removeItem('wap_liked_spot_ids_v1');
          return [];
        }
        const raw = localStorage.getItem('wap_liked_spot_ids_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return [];
  });
  const [animatingLikeSpotId, setAnimatingLikeSpotId] = useState<string | null>(null);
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
        const hasCompletedOnboarding = Boolean(localStorage.getItem('wap_onboarded_v1'));
        if (!hasCompletedOnboarding) {
          saveSpotsSafelyToLocalStorage(INITIAL_SPOTS);
          return INITIAL_SPOTS;
        }
        const saved = localStorage.getItem('wap_local_spots_v13');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleaned = sanitizeSpotsForLocalStorage(parsed);
            if (cleaned.length > 0) return cleaned;
          }
        }
      } catch {}
    }
    return INITIAL_SPOTS;
  });

  const [friendsList, setFriendsList] = useState<FriendUser[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const hasCompletedOnboarding = Boolean(localStorage.getItem('wap_onboarded_v1'));
        if (!hasCompletedOnboarding) {
          localStorage.removeItem('wap_friends_v13');
          return [];
        }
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
  const mediaAllInputRef = useRef<HTMLInputElement>(null);
  const viewportFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFetchedAreaKeyRef = useRef<string>('');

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

  const showJapanSeasonalFilter = useMemo(
    () => isViewModePrioritized && userCountry === 'JP',
    [isViewModePrioritized, userCountry]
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

  const isMyOwnedSpot = useCallback((s: Spot) => {
    const uid = String(
      (s as { userId?: unknown; user_id?: unknown; ownerId?: unknown }).userId
      ?? (s as { user_id?: unknown }).user_id
      ?? (s as { ownerId?: unknown }).ownerId
      ?? ""
    ).trim();
    if (!uid) return false;
    return myOwnerIds.has(uid);
  }, [myOwnerIds]);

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

        if (filterMinLikes > 0) {
          if (Number(s.savedCount || 0) < filterMinLikes) return false;
        }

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

        if (showJapanSeasonalFilter && selectedSeasonalTagLabels.length > 0) {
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
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, selectedCategories, filterMinLikes, filterSavedOnly, likedSpotIds, filterPetOk, filterParkingOk, showJapanSeasonalFilter, selectedSeasonalTagLabels, displayScope, acceptedFriends, activeSearchFilter, isMyOwnedSpot, currentCountrySeason, userCountry, isViewModePrioritized]);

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
    const sameSeasonSameCountry = validSpots
      .filter((s) => s.countryCode === userCountry && s.season === currentCountrySeason)
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, true) -
          computePriorityScore(a, currentCountrySeason, userCountry, true)
      );
    const sameSeasonOtherCountry = validSpots
      .filter((s) => s.countryCode !== userCountry && s.season === currentCountrySeason)
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, true) -
          computePriorityScore(a, currentCountrySeason, userCountry, true)
      );
    const otherSeasonSameCountry = validSpots
      .filter((s) => s.countryCode === userCountry && s.season !== currentCountrySeason)
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, isViewModePrioritized) -
          computePriorityScore(a, currentCountrySeason, userCountry, isViewModePrioritized)
      );
    const otherSeasonOtherCountry = validSpots
      .filter((s) => s.countryCode !== userCountry && s.season !== currentCountrySeason)
      .sort(
        (a, b) =>
          computePriorityScore(b, currentCountrySeason, userCountry, isViewModePrioritized) -
          computePriorityScore(a, currentCountrySeason, userCountry, isViewModePrioritized)
      );
    const sortedSpots = [
      ...sameSeasonSameCountry,
      ...sameSeasonOtherCountry,
      ...otherSeasonSameCountry,
      ...otherSeasonOtherCountry,
    ];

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
        formatSpotAddressDisplay(s, userLangCode, userCountry).toLowerCase().includes(kw)
      );
    });
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, timelineSearchKeyword, userCountry, currentCountrySeason, isViewModePrioritized, userLangCode]);

  const overallRankingMap = useMemo(() => {
    const map = new Map<string, number>();
    [...spots]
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
      .slice(0, 100)
      .forEach((s, idx) => {
        map.set(s.id, idx + 1);
      });
    return map;
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds]);

  const rankingSpots = useMemo(() => {
    return [...spots]
      .filter((s) => {
        if (
          !hasRealMediaOrValidSpot(s) ||
          deletedSpotIds.includes(s.id) ||
          deletedUserIds.includes(s.userId) ||
          blockedUsers.includes(s.userId) ||
          blockedUsers.includes(s.userName) ||
          (s.userHandle && blockedUsers.includes(s.userHandle)) ||
          reportedSpotIds.includes(s.id) ||
          (s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD
        ) {
          return false;
        }
        if (rankingFilter === 'all') return true;
        if (rankingFilter === 'pet') return Boolean(s.isPetFriendly);
        if (rankingFilter === 'parking') return Boolean(s.hasParking);
        if (rankingFilter === 'video') return s.fileType === 'video';
        return s.category === rankingFilter;
      })
      .sort((a, b) => ((b.savedCount || 0) * 3 + (b.viewsCount || 0)) - ((a.savedCount || 0) * 3 + (a.viewsCount || 0)))
      .slice(0, 100);
  }, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, rankingFilter]);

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
  const totalMySavedCount = savedSpots.length;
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


  useEffect(() => {
    const rawMap = (globalThis as { __wapMapInstance?: any }).__wapMapInstance;
    const map = rawMap && typeof rawMap.getStyle === "function" ? rawMap : null;
    (globalThis as { __wapFlightEffectDebug?: unknown }).__wapFlightEffectDebug = { hasMap: Boolean(map), isMapReady, currentMapZoom, scopeVal: (globalThis as { __wapMapScope?: unknown }).__wapMapScope };
    if (!map) return;
    const liveZoom = typeof map?.getZoom === "function" ? map.getZoom() : currentMapZoom;
    const isGlobeZoom = (typeof liveZoom === "number" && Number.isFinite(liveZoom) ? liveZoom : currentMapZoom) < 4.2;
    const scopeVal = (globalThis as { __wapMapScope?: unknown }).__wapMapScope;
    const isMyMapView = scopeVal === "myMap" || scopeVal === "my" || scopeVal === "mine";
    const syncFn = (globalThis as { wapSyncGlobeFlightOverlay?: (m: unknown, o: Record<string, unknown>) => (() => void) }).wapSyncGlobeFlightOverlay;
    if (typeof syncFn !== "function") return;
    const rawScopeNow = String((globalThis as { __wapMapScope?: unknown }).__wapMapScope ?? displayScope ?? "");
    const zoomNow = typeof (map as { getZoom?: () => number }).getZoom === "function"
      ? (map as { getZoom: () => number }).getZoom()
      : currentMapZoom;
    const isGlobeNow = (typeof zoomNow === "number" && Number.isFinite(zoomNow) ? zoomNow : currentMapZoom) < 4.2;
    const isMyNow = /my/i.test(rawScopeNow) || rawScopeNow === "mine";
    (globalThis as { __wapFlightSyncCallDebug?: unknown }).__wapFlightSyncCallDebug = { rawScopeNow, zoomNow, isGlobeNow, isMyNow, mySpotsLen: Array.isArray(mySpots) ? mySpots.length : -1 };
    return syncFn(map, {
      enabled: isGlobeZoom && isMyMapView,
      spots: (Array.isArray(mySpots) && mySpots.length ? mySpots : ((globalThis as { __wapAllSpots?: unknown[] }).__wapAllSpots || [])),
      myOwnerIds,
    });
  }, [isMapReady, currentMapZoom, mySpots, myOwnerIds]);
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
      const userHit = !isSpotAnonymous(s) && (s.userName || '').toLowerCase().includes(kw);
      const addrHit = formatSpotAddressDisplay(s, userLangCode, userCountry).toLowerCase().includes(kw);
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

  const t = (key: string) => dict[key] || buildDictionaryForLang('ja')[key] || key;

  const getSpotRankBadgeText = useCallback(
    (spot: Spot): string => {
      const rankNum = overallRankingMap.get(spot.id);
      if (!rankNum) return '';
      if (rankNum === 1) return '🥇 1位';
      if (rankNum === 2) return '🥈 2位';
      if (rankNum === 3) return '🥉 3位';
      return `🏆 ${rankNum}位`;
    },
    [overallRankingMap]
  );

  const getSpotAvatarSrc = (spot: Spot): string => {
    if (isSpotAnonymous(spot)) return '';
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
    if (isSpotAnonymous(spot)) return '匿名ユーザー';
    if (isMyOwnedSpot(spot) && (savedUserName || userName).trim()) return `@${(savedUserName || userName).trim()}`;
    const rawHandle = (spot.userHandle || '').trim();
    if (rawHandle) return `@${rawHandle}`;
    return `@${(spot.userName || 'traveler').trim()}`;
  };

  const getSpotAuthorBadgeLabel = (spot: Spot): string => {
    if (isSpotAnonymous(spot)) return '🕵️ 匿名投稿';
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
    if (c.userId && c.userId === spot.userId && spot.userName && !isSpotAnonymous(spot)) return spot.userName;
    return c.userName || 'traveler';
  };

  const isAuthorOfSpot = (c: CommentItem, spot: Spot): boolean => {
    if (isSpotAnonymous(spot)) return false;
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

  

const pickWapMediaUrl = (item: unknown): string => {
  if (!item || typeof item !== "object") return "";
  const rec = item as Record<string, unknown>;
  for (const k of ["url", "src", "imageUrl", "mediaUrl", "previewUrl", "thumbUrl"]) {
    if (typeof rec[k] === "string" && rec[k]) return rec[k];
  }
  return "";
};

const preloadWapMediaUrls = (urls: string[]) => {
  if (typeof window === "undefined") return;
  for (const raw of urls) {
    if (!raw || typeof raw !== "string") continue;
    if (/\.(mp4|mov|webm|m3u8)(\?|$)/i.test(raw)) continue;
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = raw;
      if (typeof img.decode === "function") {
        img.decode().catch(() => {});
      }
    } catch {}
  }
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
        ua: isBase64DataUrl(userAvatar) ? '' : userAvatar,
        ul: userLangCode,
        uc: userCountry,
        mt: mapTheme,
      },
      s: sanitizeSpotsForLocalStorage(spots),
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
      const spotRecord = spot as unknown as Record<string, unknown>;
      if (spotRecord.isMyMapOnly === true || spotRecord.visibility === 'private' || spotRecord.scope === 'my-map') {
        return true;
      }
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

  const syncOwnNonAnonymousSpotsProfile = useCallback(
    (nextUserName: string, nextDisplayName: string, nextAvatar: string, nextBadgeTitle: string) => {
      const updatedSpots: Spot[] = [];
      const safeAvatar = isBase64DataUrl(nextAvatar) ? '' : (nextAvatar || '');
      setSpots((prev) => {
        const next = prev.map((s) => {
          if (!isMyOwnedSpot(s) || isSpotAnonymous(s)) return s;
          const patched: Spot = {
            ...s,
            userName: nextDisplayName,
            userHandle: nextUserName || s.userHandle,
            userAvatar: safeAvatar,
            userBadge: nextBadgeTitle,
          };
          updatedSpots.push(patched);
          return patched;
        });
        saveSpotsSafelyToLocalStorage(next);
        return next;
      });

      setSelectedSpot((prev) => {
        if (!prev || !isMyOwnedSpot(prev) || isSpotAnonymous(prev)) return prev;
        return {
          ...prev,
          userName: nextDisplayName,
          userHandle: nextUserName || prev.userHandle,
          userAvatar: safeAvatar,
          userBadge: nextBadgeTitle,
        };
      });

      updatedSpots.forEach((sp) => {
        void syncSpotToSupabase(sp);
      });
    },
    [isMyOwnedSpot]
  );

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

    const safeAvatar = isBase64DataUrl(uAvatar) ? '' : (uAvatar || '');

    const basicPayload = {
      id: `self_${uid}`,
      owner_user_id: uid,
      owner_user_name: trimmedUName || trimmedNick,
      owner_friend_code: fCode,
      friend_user_id: uid,
      friend_name: trimmedNick || trimmedUName,
      friend_code: fCode,
      friend_avatar: safeAvatar,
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
      const filters: string[] = [
        `owner_user_id.eq.${uid}`,
        `friend_user_id.eq.${uid}`,
      ];
      if (normMyCode) {
        filters.push(`owner_friend_code.eq.${normMyCode}`);
        filters.push(`friend_code.eq.${normMyCode}`);
      }

      const { data: relatedRows, error: relErr } = await supabase
        .from('friends')
        .select('*')
        .or(filters.join(','))
        .limit(300);

      if (relErr) {
        if (!silentWarning) showWarning(`⚠️ フレンド情報の取得に失敗しました: ${relErr.message}`);
        return;
      }

      const takenNames = new Set<string>();
      if (Array.isArray(relatedRows)) {
        relatedRows.forEach((row: any) => {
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
      }
      setRemoteTakenUserNames(takenNames);

      if (Array.isArray(relatedRows)) {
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
        const cleanSpots = sanitizeSpotsForLocalStorage(restoredSpots);
        setSpots(cleanSpots);
        saveSpotsSafelyToLocalStorage(cleanSpots);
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
          friend_avatar: isBase64DataUrl(userAvatar) ? '' : (userAvatar || ''),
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
      const filters: string[] = [];
      if (currentUserId) {
        filters.push(`owner_user_id.eq.${currentUserId}`);
        filters.push(`friend_user_id.eq.${currentUserId}`);
      }
      if (normMyCode) {
        filters.push(`owner_friend_code.eq.${normMyCode}`);
        filters.push(`friend_code.eq.${normMyCode}`);
      }
      const queryBuilder = supabase.from('friends').select('*');
      const { data, error } = filters.length > 0
        ? await queryBuilder.or(filters.join(',')).limit(200)
        : await queryBuilder.limit(200);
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

      syncOwnNonAnonymousSpotsProfile(
        nameValidation.normalizedName,
        trimmedNick,
        userAvatar,
        userRank.title
      );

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

  const mapSupabaseRowToSpot = (d: any): Spot => {
    const firstM = Array.isArray(d.media_list) && d.media_list.length > 0 ? d.media_list[0] : undefined;
    const inferredExif = Boolean(firstM?.isExifLocation);
    const inferredAnon = Boolean(d.is_anonymous || d.user_name === '匿名ユーザー');
    return {
      id: d.id,
      userId: d.user_id,
      userName: d.user_name,
      userAvatar: inferredAnon ? '' : d.user_avatar,
      isAnonymous: inferredAnon,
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
  };

  const fetchSpots = async (forceReplaceFromCloud = false, areaCenter?: [number, number], areaZoom?: number): Promise<boolean> => {
    if (!supabase) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('オフラインです（インターネット接続をご確認ください）');
      return false;
    }
    try {
      await flushPendingSpotsQueue();
      await flushPendingReportsQueue();

      const targetLat = areaCenter ? areaCenter[0] : currentMapCenter[0];
      const targetLon = areaCenter ? areaCenter[1] : currentMapCenter[1];
      const targetZ = areaZoom ?? currentMapZoom;
      const latSpan = targetZ <= 4 ? 45 : targetZ <= 6 ? 18 : targetZ <= 9 ? 6 : 2.5;
      const lonSpan = targetZ <= 4 ? 65 : targetZ <= 6 ? 24 : targetZ <= 9 ? 8 : 3.2;

      const latestPromise = supabase
        .from('spots')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);

      const popularPromise = supabase
        .from('spots')
        .select('*')
        .order('saved_count', { ascending: false })
        .limit(200);

      const areaPromise = supabase
        .from('spots')
        .select('*')
        .gte('lat', targetLat - latSpan)
        .lte('lat', targetLat + latSpan)
        .gte('lon', targetLon - lonSpan)
        .lte('lon', targetLon + lonSpan)
        .order('saved_count', { ascending: false })
        .limit(250);

      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 7000));
      const [latestRes, popularRes, areaRes]: any = await Promise.race([
        Promise.all([latestPromise, popularPromise, areaPromise]),
        timeoutPromise,
      ]);

      const combinedRawRows: any[] = [];
      const seenRowIds = new Set<string>();
      [latestRes, popularRes, areaRes].forEach((r) => {
        if (r && !r.error && Array.isArray(r.data)) {
          r.data.forEach((row: any) => {
            if (row && row.id && !seenRowIds.has(row.id)) {
              seenRowIds.add(row.id);
              combinedRawRows.push(row);
            }
          });
        }
      });

      const hasAnySuccess = (latestRes && !latestRes.error) || (popularRes && !popularRes.error) || (areaRes && !areaRes.error);

      if (hasAnySuccess) {
        setIsOffline(false);
        setNetworkErrorNotice(null);
        const dbSpots: Spot[] = combinedRawRows
          .filter(
            (d: any) =>
              !deletedSpotIds.includes(d.id) &&
              !deletedUserIds.includes(d.user_id) &&
              (d.report_count || 0) < AUTO_HIDE_REPORT_THRESHOLD
          )
          .map(mapSupabaseRowToSpot)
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
            saveSpotsSafelyToLocalStorage(merged);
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
              isAnonymous: existing?.isAnonymous ?? s.isAnonymous,
            });
          });
          const merged = Array.from(map.values());
          saveSpotsSafelyToLocalStorage(merged);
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

  const fetchSpotsInViewport = useCallback(async (centerCoords: [number, number], zoomLevel: number) => {
    if (!supabase || isOnboarding) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const areaKey = `${Math.round(centerCoords[0] * 2) / 2}_${Math.round(centerCoords[1] * 2) / 2}_${Math.round(zoomLevel)}`;
    if (lastFetchedAreaKeyRef.current === areaKey) return;
    lastFetchedAreaKeyRef.current = areaKey;

    const latSpan = zoomLevel <= 4 ? 45 : zoomLevel <= 6 ? 18 : zoomLevel <= 9 ? 6 : 2.5;
    const lonSpan = zoomLevel <= 4 ? 65 : zoomLevel <= 6 ? 24 : zoomLevel <= 9 ? 8 : 3.2;

    try {
      const { data, error } = await supabase
        .from('spots')
        .select('*')
        .gte('lat', centerCoords[0] - latSpan)
        .lte('lat', centerCoords[0] + latSpan)
        .gte('lon', centerCoords[1] - lonSpan)
        .lte('lon', centerCoords[1] + lonSpan)
        .order('saved_count', { ascending: false })
        .limit(250);

      if (!error && Array.isArray(data) && data.length > 0) {
        const areaSpots = data
          .filter(
            (d: any) =>
              !deletedSpotIds.includes(d.id) &&
              !deletedUserIds.includes(d.user_id) &&
              (d.report_count || 0) < AUTO_HIDE_REPORT_THRESHOLD
          )
          .map(mapSupabaseRowToSpot)
          .filter((sp: Spot) => hasRealMediaOrValidSpot(sp));

        if (areaSpots.length > 0) {
          setSpots((prev) => {
            const map = new Map<string, Spot>();
            prev.forEach((s) => {
              if (hasRealMediaOrValidSpot(s) && !deletedSpotIds.includes(s.id) && !deletedUserIds.includes(s.userId)) {
                map.set(s.id, s);
              }
            });
            areaSpots.forEach((s) => {
              const existing = map.get(s.id);
              map.set(s.id, {
                ...s,
                address: existing?.address || s.address || s.cityName,
                isExifLocation: existing?.isExifLocation ?? s.isExifLocation,
                isAnonymous: existing?.isAnonymous ?? s.isAnonymous,
              });
            });
            const merged = Array.from(map.values());
            saveSpotsSafelyToLocalStorage(merged);
            return merged;
          });
        }
      }
    } catch {}
  }, [isOnboarding, deletedSpotIds, deletedUserIds]);

  const handleHeaderLatestReload = async () => {
    if (isRefreshingLatest) return;
    setIsRefreshingLatest(true);
    try {
      lastFetchedAreaKeyRef.current = '';
      const synced = await fetchSpots(true, currentMapCenter, currentMapZoom);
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
    lastFetchedAreaKeyRef.current = '';
    await fetchSpots(true, currentMapCenter, currentMapZoom);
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
    if (viewportFetchTimerRef.current) {
      clearTimeout(viewportFetchTimerRef.current);
    }
    viewportFetchTimerRef.current = setTimeout(() => {
      void fetchSpotsInViewport(center, zoom);
    }, 450);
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
    setFilterMinLikes(0);
    setIsMinLikesPickerOpen(false);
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
      const cleanInitial = INITIAL_SPOTS.map((s) => ({ ...s, savedCount: 430, viewsCount: 1250 }));
      setSpots(cleanInitial);
      setLikedSpotIds([]);
      setFriendsList([]);
      setNotificationsList([]);
      setBlockedUsers([]);
      setReportedSpotIds([]);
      setReportedCommentIds([]);
      setDeletedSpotIds([]);
      setDeletedUserIds([]);
      try {
        saveSpotsSafelyToLocalStorage(cleanInitial);
        localStorage.removeItem('wap_liked_spot_ids_v1');
        localStorage.removeItem('wap_friends_v13');
        localStorage.removeItem('wap_notifications_list_v1');
        localStorage.removeItem('wap_blocked_users_v1');
        localStorage.removeItem('wap_reported_spots_v1');
        localStorage.removeItem('wap_reported_comments_v1');
        localStorage.removeItem('wap_deleted_spot_ids_v1');
        localStorage.removeItem('wap_deleted_user_ids_v1');
        localStorage.removeItem('wap_pending_spots_queue_v1');
        localStorage.removeItem('wap_pending_reports_queue_v1');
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

          syncOwnNonAnonymousSpotsProfile(
            (savedUserName || userName).trim(),
            nickname.trim() || (savedUserName || userName).trim() || 'traveler',
            croppedUrl,
            userRank.title
          );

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
      syncOwnNonAnonymousSpotsProfile(
        (savedUserName || userName).trim(),
        nickname.trim() || (savedUserName || userName).trim() || 'traveler',
        draftAvatarDataUrl,
        userRank.title
      );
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

      const freshInitial = INITIAL_SPOTS.map((s) => ({ ...s, savedCount: 430, viewsCount: 1250 }));
      setSpots(freshInitial);
      saveSpotsSafelyToLocalStorage(freshInitial);

      localStorage.removeItem('wap_pending_spots_queue_v1');
      localStorage.removeItem('wap_pending_reports_queue_v1');
      localStorage.removeItem('wap_friends_v13');
      localStorage.removeItem('wap_blocked_users_v1');
      localStorage.removeItem('wap_reported_spots_v1');
      localStorage.removeItem('wap_reported_comments_v1');
      localStorage.removeItem('wap_deleted_spot_ids_v1');
      localStorage.removeItem('wap_deleted_user_ids_v1');
      localStorage.removeItem('wap_liked_spot_ids_v1');
      localStorage.removeItem('wap_notifications_list_v1');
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
      setNotificationsList([]);
      setBlockedUsers([]);
      setReportedSpotIds([]);
      setReportedCommentIds([]);
      setDeletedSpotIds([]);
      setDeletedUserIds([]);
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
      if (!isCurrentlyLiked) {
        setAnimatingLikeSpotId(spotId);
        setTimeout(() => {
          setAnimatingLikeSpotId((prev) => (prev === spotId ? null : prev));
        }, 850);
      }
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
      targetUserName: isSpotAnonymous(spot) ? '匿名ユーザー' : spot.userName,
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
      userAvatar: isBase64DataUrl(userAvatar) ? '' : (userAvatar || ''),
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

    const allowVideoUpload = false; // TODO: プレミアム会員向けに段階解禁
    for (const file of files) {
      if (!allowVideoUpload && file.type && file.type.startsWith("video/")) {
        continue;
      }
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

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;

    const files = Array.from(e.target.files);
      let pendingList: Awaited<ReturnType<typeof parseFilesToPendingList>> = [];
      try {
        pendingList = await parseFilesToPendingList(files);
        showToast(`📷 ${pendingList.length}件取得`);
      } catch (err) {
        showToast(`❌ 読込失敗: ${err instanceof Error ? err.message : String(err)}`);
        e.target.value = "";
        return;
      }
    e.target.value = '';

    if (pendingList.length > 0) {
      setPendingUploads(pendingList);
      setCurrentUploadIndex(0);
      setSeparateCaptionsMode(false);
      setIsPostAnonymous(false);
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
        userName: isPostAnonymous ? '匿名ユーザー' : displayName,
        userHandle: isPostAnonymous ? undefined : ((savedUserName || userName).trim() || undefined),
        userBadge: isPostAnonymous ? '🕵️ 匿名投稿' : userRank.title,
        userAvatar: isPostAnonymous ? '' : (isBase64DataUrl(userAvatar) ? '' : userAvatar),
        isAnonymous: isPostAnonymous,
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
    saveSpotsSafelyToLocalStorage(updatedSpotsList);

    let isSyncedToCloud = false;
    if (spotToSync) {
      const cleanSpotForCloud: Spot = {
        ...spotToSync,
        fileUrl: stripBase64FromUrl(spotToSync.fileUrl, spotToSync.title || 'WAP', spotToSync.fileType === 'video'),
        thumbUrl: stripBase64FromUrl(spotToSync.thumbUrl, spotToSync.title || 'WAP', spotToSync.fileType === 'video'),
        mediaList: spotToSync.mediaList?.map((m) => ({
          ...m,
          fileUrl: stripBase64FromUrl(m.fileUrl, m.title || spotToSync!.title || 'WAP', m.fileType === 'video'),
          thumbUrl: stripBase64FromUrl(m.thumbUrl, m.title || spotToSync!.title || 'WAP', m.fileType === 'video'),
        })),
      };
      isSyncedToCloud = await syncSpotToSupabase(cleanSpotForCloud);
      if (!isSyncedToCloud && typeof window !== 'undefined') {
        try {
          const rawQ = localStorage.getItem('wap_pending_spots_queue_v1');
          const arr = rawQ ? JSON.parse(rawQ) : [];
          const filtered = Array.isArray(arr) ? arr.filter((r: any) => r.id !== cleanSpotForCloud.id) : [];
          localStorage.setItem('wap_pending_spots_queue_v1', JSON.stringify([...filtered, spotToSupabaseRow(cleanSpotForCloud)]));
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
      setIsPostAnonymous(false);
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
    if (!isClient || isOnboarding || !notificationsEnabled) return;
    rankingSpots.forEach((spot, idx) => {
      if (!isMyOwnedSpot(spot)) return;
      const rankNum = idx + 1;
      const notifId = `rank_in_${rankingFilter}_${spot.id}_${rankNum}`;
      setNotificationsList((prev) => {
        if (prev.some((n) => n.id === notifId)) return prev;
        const rankBadge = rankNum === 1 ? '🥇 1位' : rankNum === 2 ? '🥈 2位' : rankNum === 3 ? '🥉 3位' : rankNum <= 10 ? `🔥 TOP10 (${rankNum}位)` : `🏆 ${rankNum}位`;
        const divLabel = RANKING_DIVISIONS.find((d) => d.id === rankingFilter)?.label || '総合';
        const body = `あなたの投稿「${spot.title}」が【${divLabel}】ランキングで${rankBadge}にランクインしました！`;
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
  }, [rankingSpots, rankingFilter, isClient, isOnboarding, notificationsEnabled, displayName, isMyOwnedSpot]);

  const prevMySpotLikesRef = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!isClient || isOnboarding) return;
    const nextCounts: Record<string, number> = {};
    mySpots.forEach((spot) => {
      const currentLikes = Number(spot.savedCount || 0);
      nextCounts[spot.id] = currentLikes;
      const prevLikes = prevMySpotLikesRef.current[spot.id];
      if (notificationsEnabled && prevLikes !== undefined && currentLikes > prevLikes) {
        const notifId = `like_${spot.id}_${currentLikes}`;
        const body = `あなたの投稿「${spot.title || 'スポット'}」にいいねされました！（合計 ${currentLikes}件）`;
        setNotificationsList((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          const item: AppNotificationItem = {
            id: notifId,
            kind: 'like',
            title: 'いいね通知',
            body,
            actorName: displayName,
            targetSpotId: spot.id,
            createdAt: formatZeroPaddedDate(new Date()),
            read: false,
          };
          triggerDeviceBannerNotification('wap: いいね通知', body, notifId);
          return [item, ...prev].slice(0, 50);
        });
      }
    });
    prevMySpotLikesRef.current = nextCounts;
  }, [mySpots, isClient, isOnboarding, notificationsEnabled, displayName]);

  useEffect(() => {
    if (!isClient || isOnboarding || !notificationsEnabled) return;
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
  }, [spots, receivedFriendRequests, isClient, isOnboarding, notificationsEnabled, myOwnerIds, userName, nickname, mySpots]);

  useEffect(() => {
    setActiveFilterSeason(currentCountrySeason);
    setSelectedSeasonalTagLabels([]);
    setShowOtherSeasons(false);
  }, [currentCountrySeason, userCountry]);

  useEffect(() => {
    setPostSeasonKey(currentCountrySeason);
  }, [currentCountrySeason]);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (timelineLongPressTimerRef.current) clearTimeout(timelineLongPressTimerRef.current);
      if (viewportFetchTimerRef.current) clearTimeout(viewportFetchTimerRef.current);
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
      saveSpotsSafelyToLocalStorage(spots);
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
    fetchSpots(false, currentMapCenter, currentMapZoom);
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
    filterMinLikes === 0 &&
    selectedSeasonalTagLabels.length === 0;
  const selectedModeLabels = [
    ...ALL_MODES.filter((m) => selectedCategories.includes(m.cat)).map((m) => `${m.emoji}${t(m.labelKey)}`),
    ...(filterPetOk ? [`🐕${t('petOk')}`] : []),
    ...(filterParkingOk ? [`🅿️${t('parkingOk')}`] : []),
    ...(filterSavedOnly ? [`❤️${t('savedOnlyFilter')}`] : []),
    ...(filterMinLikes > 0 ? [`👍${filterMinLikes}以上`] : []),
    ...(showJapanSeasonalFilter ? selectedSeasonalTagLabels.map((st) => `🌿${st}`) : []),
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
          @keyframes wapHeartBurst {
            0% { transform: scale(0.5); }
            30% { transform: scale(2.05); }
            58% { transform: scale(0.84); }
            80% { transform: scale(1.24); }
            100% { transform: scale(1.06); }
          }
          @keyframes wapHeartRingOuter {
            0% { transform: translate(-50%, -50%) scale(0.35); opacity: 1; }
            100% { transform: translate(-50%, -50%) scale(3.1); opacity: 0; }
          }
          @keyframes wapHeartRingInner {
            0% { transform: translate(-50%, -50%) scale(0.25); opacity: 0.95; }
            100% { transform: translate(-50%, -50%) scale(2.2); opacity: 0; }
          }
          .wap-heart-anim {
            animation: wapHeartBurst 0.8s cubic-bezier(0.2, 1.65, 0.35, 1);
            display: inline-block;
            position: relative;
            z-index: 3;
            filter: drop-shadow(0 0 14px rgba(244, 63, 94, 0.95));
          }
          .wap-heart-wrap {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
          }
          .wap-heart-wrap::before {
            content: '';
            position: absolute;
            top: 50%;
            left: 50%;
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 3px solid #f43f5e;
            background: rgba(244, 63, 94, 0.16);
            pointer-events: none;
            z-index: 1;
            animation: wapHeartRingOuter 0.8s ease-out forwards;
          }
          .wap-heart-wrap::after {
            content: '';
            position: absolute;
            top: 50%;
            left: 50%;
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 2px solid #fda4af;
            pointer-events: none;
            z-index: 2;
            animation: wapHeartRingInner 0.65s ease-out forwards;
          }
        `}</style>

        <input type="file" ref={profileAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={onboardingAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={mediaAllInputRef} accept="image/*" onChange={handleMediaSelect} style={{ display: 'none' }} />

        {isBusyLoading && (
          <div
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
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
                  {c?.flag} {getLocalizedLabelText(c?.names as Record<string, string>, userLangCode)}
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

          <div style={{ display: currentTab === 'map' ? 'flex' : 'none', flexDirection: 'column', height: '100%', width: '100%', flex: 1, minHeight: 0, position: 'relative', background: "#050914", border: 'none', boxSizing: 'border-box' }}>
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

              {showJapanSeasonalFilter && (
                <div style={{ alignSelf: 'flex-start', pointerEvents: 'auto', background: 'rgba(240, 249, 255, 0.96)', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '16px', padding: '4px 10px', fontSize: '10.5px', fontWeight: '900', boxShadow: '0 2px 10px rgba(2,132,199,0.14)', backdropFilter: 'blur(6px)' }}>
                  🏔️ 景色モード：{currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)}の現在季節（{SEASON_META[currentCountrySeason].emoji}{SEASON_META[currentCountrySeason].label}）の投稿を最優先表示中
                </div>
              )}
            </div>

            <div ref={exportRef} style={{ flex: 1, width: '100%', height: '100%', minHeight: '200px', position: 'relative', background: "#050914", boxSizing: 'border-box' }}>
              <MapLibreMapComponent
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

              <div style={{ position: 'absolute', bottom: 'calc(64px + env(safe-area-inset-bottom, 0px) * 0.35)', right: '16px', zIndex: 550, display: 'flex', flexDirection: 'column', gap: '8px', boxSizing: 'border-box' }}>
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

            <div style={{ position: 'absolute', bottom: 'calc(64px + env(safe-area-inset-bottom, 0px) * 0.35)', left: '16px', zIndex: 550, boxSizing: 'border-box' }}>
              <button
                type="button"
                onClick={() => mediaAllInputRef.current?.click()}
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

          {currentTab === 'timeline' && (
            <div
              onContextMenu={(e) => e.preventDefault()}
              style={{ flex: 1, minHeight: 0, height: '100%', background: '#0f172a', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box', WebkitTouchCallout: 'none', userSelect: 'none' }}
            >
              <div style={{ position: 'relative', zIndex: 520, height: '56px', padding: '9px 14px', background: '#0f172a', borderBottom: '1px solid rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, boxSizing: 'border-box' }}>
                <input
                  type="text"
                  placeholder={t('timelineSearchPlaceholder')}
                  value={timelineSearchKeyword}
                  onChange={(e) => setTimelineSearchKeyword(e.target.value)}
                  style={{ flex: 1, padding: '8px 14px', borderRadius: '20px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontSize: '15px', outline: 'none', touchAction: 'manipulation', boxSizing: 'border-box' }}
                />
              </div>

              <div className="scrollable-content wap-timeline-no-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: isAnyTimelineCommentOpen ? 'hidden' : 'auto', display: 'flex', flexDirection: 'column', scrollSnapType: isAnyTimelineCommentOpen ? 'none' : 'y mandatory', WebkitOverflowScrolling: 'touch', touchAction: isAnyTimelineCommentOpen ? 'none' : 'pan-y', paddingBottom: 'calc(64px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
                {timelineSpots.map((spot) => {
                  const isCommentsOpen = openCommentsForSpot[spot.id] || false;
                  const visibleComments = (spot.comments || []).filter((c) => isCommentVisibleForUser(c));
                  const distBadge = getSpotDistanceBadgeText(spot);
                  const authorBadgeText = getSpotAuthorBadgeLabel(spot);
                  const authorHandleText = getSpotAuthorHandleLabel(spot);
                  const rankBadgeText = getSpotRankBadgeText(spot);
                  const spotAvSrc = getSpotAvatarSrc(spot);
                  const formattedAddress = formatSpotAddressDisplay(spot, userLangCode, userCountry);
                  const isLiked = likedSpotIds.includes(spot.id);
                  const isPopping = animatingLikeSpotId === spot.id;
                  const anon = isSpotAnonymous(spot);

                  return (
                    <div
                      key={spot.id}
                      onContextMenu={(e) => e.preventDefault()}
                      onTouchStart={() => {
                        if (timelineLongPressTimerRef.current) clearTimeout(timelineLongPressTimerRef.current);
                        timelineLongPressTimerRef.current = setTimeout(() => {
                          // 長押しによる全画面・メニュー起動を明示的に無効化
                        }, 450);
                      }}
                      onTouchEnd={() => {
                        if (timelineLongPressTimerRef.current) {
                          clearTimeout(timelineLongPressTimerRef.current);
                          timelineLongPressTimerRef.current = null;
                        }
                      }}
                      onTouchCancel={() => {
                        if (timelineLongPressTimerRef.current) {
                          clearTimeout(timelineLongPressTimerRef.current);
                          timelineLongPressTimerRef.current = null;
                        }
                      }}
                      onClick={() => {
                        if (!isCommentsOpen) handleOpenSpot(spot);
                      }}
                      style={{ width: '100%', height: 'calc(100dvh - 104px - env(safe-area-inset-top, 0px))', minHeight: '360px', scrollSnapAlign: 'start', scrollSnapStop: 'always', position: 'relative', display: 'flex', flexDirection: 'column', background: '#0f172a', overflow: 'hidden', cursor: 'pointer', flexShrink: 0, touchAction: isCommentsOpen ? 'none' : 'pan-y', WebkitTouchCallout: 'none', userSelect: 'none' }}
                    >
                      <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
                            draggable={false}
                            onContextMenu={(e) => e.preventDefault()}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || formattedAddress || 'WAP', false);
                            }}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none', WebkitTouchCallout: 'none' }}
                          />
                        )}
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.92) 0%, transparent 52%, rgba(0,0,0,0.42) 100%)', pointerEvents: 'none' }}></div>
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          position: 'absolute',
                          top: '12px',
                          left: '12px',
                          right: spot.fileType === 'video' ? '92px' : '12px',
                          zIndex: 25,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          pointerEvents: 'auto',
                        }}
                      >
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            background: 'rgba(15, 23, 42, 0.58)',
                            backdropFilter: 'blur(8px)',
                            padding: '5px 11px 5px 6px',
                            borderRadius: '24px',
                            border: '1px solid rgba(255,255,255,0.22)',
                            maxWidth: '100%',
                          }}
                        >
                          <div
                            style={{
                              width: '30px',
                              height: '30px',
                              borderRadius: '50%',
                              background: anon ? '#475569' : (spotAvSrc ? `url(${spotAvSrc}) center/cover` : PIN_BLUE_COLOR),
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
                            {anon ? '🕵️' : (!spotAvSrc && (spot.userName || 'T').charAt(0))}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                              <span style={{ fontSize: '12.5px', fontWeight: '900', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textShadow: '0 1px 3px rgba(0,0,0,0.75)' }}>
                                {authorHandleText}
                              </span>
                              {rankBadgeText && (
                                <span
                                  style={{
                                    background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                                    color: '#ffffff',
                                    fontSize: '10px',
                                    fontWeight: '900',
                                    padding: '1.5px 7px',
                                    borderRadius: '10px',
                                    whiteSpace: 'nowrap',
                                    flexShrink: 0,
                                    boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
                                  }}
                                >
                                  {rankBadgeText}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#e0f2fe', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textShadow: '0 1px 3px rgba(0,0,0,0.75)' }}>
                              {authorBadgeText}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div style={{ position: 'absolute', bottom: 'calc(76px + env(safe-area-inset-bottom, 0px) * 0.35)', left: '14px', right: '76px', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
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
                              {spot.userId !== 'user-official' && !anon && (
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
                        <h3 style={{ margin: '0 0 2px 0', fontSize: '14.5px', fontWeight: 'bold' }}>{spot.title}</h3>
                        {spot.description && (
                          <p style={{ margin: 0, fontSize: '12px', color: '#e2e8f0', lineHeight: '1.35', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{spot.description}</p>
                        )}
                      </div>

                      <div style={{ position: 'absolute', right: '14px', bottom: 'calc(130px + env(safe-area-inset-bottom, 0px) * 0.35)', display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleToggleLike(spot.id)}
                          style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '28px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                        >
                          <span className={isPopping ? 'wap-heart-wrap' : ''}>
                            <span className={isPopping ? 'wap-heart-anim' : ''}>{isLiked ? '❤️' : '🤍'}</span>
                          </span>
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
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {currentTab === 'ranking' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', paddingBottom: 'calc(80px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <h2 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 10px 0' }}>🏆 {t('ranking')} (TOP 100)</h2>

              <div className="wap-timeline-no-scrollbar" style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '8px', touchAction: 'pan-x' }}>
                {RANKING_DIVISIONS.map((div) => {
                  const active = rankingFilter === div.id;
                  return (
                    <button
                      key={div.id}
                      type="button"
                      onClick={() => setRankingFilter(div.id)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '18px',
                        border: `1.5px solid ${active ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                        background: active ? PIN_BLUE_COLOR : '#f8fafc',
                        color: active ? '#ffffff' : '#334155',
                        fontSize: '11.5px',
                        fontWeight: '900',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                        flexShrink: 0,
                        touchAction: 'manipulation',
                      }}
                    >
                      {div.emoji} {div.label}
                    </button>
                  );
                })}
              </div>

              {rankingSpots.length === 0 && (
                <div style={{ textAlign: 'center', padding: '36px 16px', color: '#64748b', fontSize: '12px', background: '#f8fafc', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                  📭 この部門のランキング対象投稿はまだありません
                </div>
              )}

              {rankingSpots.map((s, i) => {
                const rank = i + 1;
                const distBadge = getSpotDistanceBadgeText(s);
                const formattedAddress = formatSpotAddressDisplay(s, userLangCode, userCountry);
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
                        📍 {formattedAddress}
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

          {currentTab === 'profile' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(80px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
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
                  アイコンをタップして写真を変更・二本指で調整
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
                    onClick={(e) => { e.stopPropagation(); setProfileSubTab('saved'); }}
                    style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0', cursor: 'pointer' }}
                  >
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f43f5e' }}>{totalMySavedCount}</div>
                    <div style={{ fontSize: '10px', color: '#64748b' }}>{t('savesLabel')}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                  <button
                    onClick={() => { setIsMyQrOpen(false); setIsScanQrOpen(true); }}
                    style={{ flex: 1, padding: '10px 12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    <span>{t('scanQrCode')}</span>
                  </button>
                </div>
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
                            (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || formatSpotAddressDisplay(s, userLangCode, userCountry) || 'WAP', s.fileType === 'video');
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          loading="lazy"
                        />
                      </div>
                      <div style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                        <div onClick={() => handleOpenSpot(s)} style={{ minWidth: 0, flex: 1, cursor: 'pointer' }}>
                          <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {s.title}
                          </div>
                          <div style={{ fontSize: '9.5px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            📍 {formatSpotAddressDisplay(s, userLangCode, userCountry)}
                          </div>
                        </div>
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

        {!isOnboarding && !isMultiPostsModalOpen && !isModeSelectScreenOpen && !isNotificationsOpen && !isKeyboardOpen && pendingUploads.length === 0 && !selectedSpot && (
          <nav style={{ position: 'fixed', bottom: 'calc(2px + env(safe-area-inset-bottom, 0px) * 0.35)', left: '10px', right: '10px', maxWidth: '460px', margin: '0 auto', height: '54px', background: 'rgba(255, 255, 255, 0.98)', backdropFilter: 'blur(12px)', border: '1.5px solid #cbd5e1', borderRadius: '27px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.18)', display: 'flex', justifyContent: 'space-around', alignItems: 'center', zIndex: 950, boxSizing: 'border-box', padding: '0 8px', touchAction: 'manipulation' }}>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('map'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'map' ? '900' : 'bold', color: currentTab === 'map' ? themeAccent : '#64748b', padding: '3px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>🗺️</span><span>{t('map')}</span>
            </button>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('timeline'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'timeline' ? '900' : 'bold', color: currentTab === 'timeline' ? themeAccent : '#64748b', padding: '3px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>🗓️</span><span>{t('feed')}</span>
            </button>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('ranking'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'ranking' ? '900' : 'bold', color: currentTab === 'ranking' ? themeAccent : '#64748b', padding: '3px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>🏆</span><span>{t('ranking')}</span>
            </button>
            <button type="button" onClick={() => { setSelectedSpot(null); setCurrentTab('profile'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '11px', fontWeight: currentTab === 'profile' ? '900' : 'bold', color: currentTab === 'profile' ? themeAccent : '#64748b', padding: '3px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation', position: 'relative' }}>
              <span style={{ fontSize: '20px' }}>👤</span><span>{t('profile')}</span>
              {receivedFriendRequests.length > 0 && (
                <span style={{ position: 'absolute', top: '3px', right: '22%', width: '9px', height: '9px', borderRadius: '50%', background: '#ef4444' }} />
              )}
            </button>
          </nav>
        )}
        {/* タイムラインのインラインコメントシート */}
        {currentTab === 'timeline' && timelineSpots.map((spot) => {
          const isCommentsOpen = openCommentsForSpot[spot.id] || false;
          if (!isCommentsOpen) return null;
          const visibleComments = (spot.comments || []).filter((c) => isCommentVisibleForUser(c));
          return (
            <div
              key={`tl-comment-${spot.id}`}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 99990, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', touchAction: 'none' }}
              onClick={(e) => { e.stopPropagation(); setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false })); }}
            >
              <div
                style={{ background: '#ffffff', color: '#0f172a', width: '100%', maxHeight: '72vh', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', display: 'flex', flexDirection: 'column', boxShadow: '0 -10px 40px rgba(0,0,0,0.3)', padding: '16px', paddingBottom: isKeyboardOpen ? '16px' : 'calc(76px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', touchAction: 'pan-y' }}
                onClick={(e) => e.stopPropagation()}
              >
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
          );
        })}

        {isAvatarEditorOpen && draftAvatarDataUrl && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', zIndex: 100035, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'none' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '370px', width: '100%', padding: '20px', boxShadow: '0 24px 60px rgba(0,0,0,0.4)', textAlign: 'center', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR }}>
                  🖼️ アイコンの位置・拡大率を二本指で調節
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
                指一本で位置を動かし、二本指のピンチ操作で拡大・縮小できます。
              </p>

              <div
                onPointerDown={(e) => {
                  avatarPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                  if (avatarPointersRef.current.size === 1) {
                    avatarDragRef.current = {
                      active: true,
                      startX: e.clientX - draftAvatarOffset.x,
                      startY: e.clientY - draftAvatarOffset.y,
                    };
                    avatarPinchDistRef.current = null;
                  } else if (avatarPointersRef.current.size >= 2) {
                    avatarDragRef.current.active = false;
                    const pts = Array.from(avatarPointersRef.current.values());
                    const dx = pts[0].x - pts[1].x;
                    const dy = pts[0].y - pts[1].y;
                    avatarPinchDistRef.current = Math.hypot(dx, dy);
                    avatarPinchScaleRef.current = draftAvatarZoom;
                  }
                }}
                onPointerMove={(e) => {
                  if (!avatarPointersRef.current.has(e.pointerId)) return;
                  avatarPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                  if (avatarPointersRef.current.size >= 2) {
                    const pts = Array.from(avatarPointersRef.current.values());
                    const dx = pts[0].x - pts[1].x;
                    const dy = pts[0].y - pts[1].y;
                    const dist = Math.hypot(dx, dy);
                    if (avatarPinchDistRef.current && avatarPinchDistRef.current > 0) {
                      const nextZoom = Math.max(
                        1,
                        Math.min(3.5, Number((avatarPinchScaleRef.current * (dist / avatarPinchDistRef.current)).toFixed(2)))
                      );
                      setDraftAvatarZoom(nextZoom);
                    }
                  } else if (avatarDragRef.current.active && avatarPointersRef.current.size === 1) {
                    const maxShift = 95 * draftAvatarZoom;
                    const nx = Math.max(-maxShift, Math.min(maxShift, e.clientX - avatarDragRef.current.startX));
                    const ny = Math.max(-maxShift, Math.min(maxShift, e.clientY - avatarDragRef.current.startY));
                    setDraftAvatarOffset({ x: nx, y: ny });
                  }
                }}
                onPointerUp={(e) => {
                  avatarPointersRef.current.delete(e.pointerId);
                  if (avatarPointersRef.current.size < 2) {
                    avatarPinchDistRef.current = null;
                  }
                  if (avatarPointersRef.current.size === 0) {
                    avatarDragRef.current.active = false;
                  } else if (avatarPointersRef.current.size === 1) {
                    const rem = Array.from(avatarPointersRef.current.values())[0];
                    avatarDragRef.current = {
                      active: true,
                      startX: rem.x - draftAvatarOffset.x,
                      startY: rem.y - draftAvatarOffset.y,
                    };
                  }
                }}
                onPointerCancel={(e) => {
                  avatarPointersRef.current.delete(e.pointerId);
                  if (avatarPointersRef.current.size < 2) {
                    avatarPinchDistRef.current = null;
                  }
                  if (avatarPointersRef.current.size === 0) {
                    avatarDragRef.current.active = false;
                  }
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

              <div style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginBottom: '12px' }}>
                現在の拡大率: {draftAvatarZoom.toFixed(2)}x（二本指ピンチで調整）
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

        {isNotificationsOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100015, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✉️ 通知一覧</h3>
              <button
                type="button"
                onClick={() => setIsNotificationsOpen(false)}
                style={bigCloseBtnStyle}
              >
                ✕
              </button>
            </div>

            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}>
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
                const formattedAddr = formatSpotAddressDisplay(spot, userLangCode, userCountry);
                const anon = isSpotAnonymous(spot);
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
                        <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: anon ? '#475569' : (spotAvSrc ? `url(${spotAvSrc}) center/cover` : PIN_BLUE_COLOR), color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', fontWeight: 'bold', flexShrink: 0, overflow: 'hidden' }}>
                          {anon ? '🕵️' : (!spotAvSrc && spot.userName.charAt(0))}
                        </div>
                        <span style={{ fontSize: '10px', fontWeight: 'bold', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{anon ? '匿名ユーザー' : spot.userName}</span>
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
                    <button
                      type="button"
                      onClick={() => { setIsScanQrOpen(false); setIsMyQrOpen(true); }}
                      style={{ background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '999px', padding: '6px 10px', fontSize: '11px', fontWeight: 700, cursor: 'pointer', marginRight: '6px' }}
                    >
                      {t('myQrCode')}
                    </button>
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
                            (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || formatSpotAddressDisplay(s, userLangCode, userCountry) || 'WAP', s.fileType === 'video');
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {formatSpotAddressDisplay(s, userLangCode, userCountry)} ・ {getSpotPhotoDateKey(s)}</div>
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

        {isModeSelectScreenOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100002, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <button
                type="button"
                aria-label={t('back')}
                onClick={() => setIsModeSelectScreenOpen(false)}
                style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '8px 14px', fontSize: '15px', fontWeight: '900', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                ← {t('back')}
              </button>

              <div style={{ fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t('filterBtn')}
              </div>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleClearCategoryFilter();
                }}
                style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '10px', padding: '7px 13px', fontSize: '12px', fontWeight: '900', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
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

              <div style={{ background: '#fff1f2', borderRadius: '16px', padding: '12px 14px', border: '1px solid #fecdd3' }}>
                <button
                  type="button"
                  onClick={() => setIsMinLikesPickerOpen((prev) => !prev)}
                  style={{
                    width: '100%',
                    padding: '6px 4px',
                    background: 'transparent',
                    border: 'none',
                    color: '#be123c',
                    fontSize: '13px',
                    fontWeight: '900',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    touchAction: 'manipulation',
                  }}
                >
                  <span>❤️ いいね数で絞り込む{filterMinLikes > 0 ? `（${filterMinLikes}以上）` : ''}</span>
                  <span>{isMinLikesPickerOpen ? '▲' : '▼'}</span>
                </button>

                {isMinLikesPickerOpen && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', marginTop: '8px' }}>
                    {[0, 10, 50, 100, 300].map((minVal) => {
                      const active = filterMinLikes === minVal;
                      return (
                        <button
                          key={minVal}
                          type="button"
                          onClick={() => setFilterMinLikes(minVal)}
                          style={{
                            padding: '8px 4px',
                            borderRadius: '10px',
                            border: `1.5px solid ${active ? '#e11d48' : '#fecdd3'}`,
                            background: active ? '#e11d48' : '#ffffff',
                            color: active ? '#ffffff' : '#881337',
                            fontSize: '11px',
                            fontWeight: '900',
                            cursor: 'pointer',
                            touchAction: 'manipulation',
                          }}
                        >
                          {minVal === 0 ? 'すべて' : `${minVal}以上`}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {showJapanSeasonalFilter && (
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

                  <div style={{ fontSize: '11px', color: PIN_BLUE_COLOR, background: '#e0f2fe', border: '1px solid #bae6fd', borderRadius: '8px', padding: '6px 10px', marginBottom: '10px', fontWeight: 'bold' }}>
                    🏔️ 「景色」モードON中：{getLocalizedLabelText(currentConfig.names, userLangCode)}の現在季節（{SEASON_META[currentCountrySeason].emoji}{SEASON_META[currentCountrySeason].label}）の投稿を最優先表示中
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
              )}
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
                    {Object.entries((filteredCountries ?? {}) as Record<string, Array<[string, CountryEntry | undefined]>>).map(([region, countries]) => (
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
                                  {c?.flag} {getLocalizedLabelText(c?.names as Record<string, string>, userLangCode)}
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
                            🔍 二本指で位置・拡大率を調整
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
                      onChange={(e) => {
  const raw = e.target.value;
  const cleaned = sanitizeUsernameInput(raw);
  setUserName(cleaned);
  const el = document.getElementById("wap-username-warn");
  if (el) {
    el.textContent =
      raw !== cleaned
        ? "半角英数字・._以外はユーザーネームから除外されます（ニックネームとは別です）"
        : "";
  }
}}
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
                      🔍 二本指で位置・拡大率調整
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
                onChange={(e) => {
  const raw = e.target.value;
  const cleaned = sanitizeUsernameInput(raw);
  setUserName(cleaned);
  const el = document.getElementById("wap-username-warn");
  if (el) {
    el.textContent =
      raw !== cleaned
        ? "半角英数字・._以外はユーザーネームから除外されます（ニックネームとは別です）"
        : "";
  }
}}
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
                  {Object.entries((filteredCountries ?? {}) as Record<string, Array<[string, CountryEntry | undefined]>>).map(([region, countries]) => (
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
                              {c?.flag} {getLocalizedLabelText(c?.names as Record<string, string>, userLangCode)}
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
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y', whiteSpace: 'pre-line', fontSize: '13px', lineHeight: '1.65' }}>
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
  if (typeof window !== "undefined" && detailMediaItems.length > 1) {
    const nextUrl = pickWapMediaUrl(detailMediaItems[(safeIdx + 1) % detailMediaItems.length]);
    const prevUrl = pickWapMediaUrl(detailMediaItems[(safeIdx - 1 + detailMediaItems.length) % detailMediaItems.length]);
    preloadWapMediaUrls([nextUrl, prevUrl].filter(Boolean));
  }
          const currentMedia = detailMediaItems[safeIdx] || detailMediaItems[0];
          const spotAvSrc = getSpotAvatarSrc(selectedSpot);
          const rankBadgeText = getSpotRankBadgeText(selectedSpot);
          const captionSourceText =
            (currentMedia?.description || selectedSpot.description || selectedSpot.title || '').trim();
          const displayedCaptionText =
            translatedDescriptions[selectedSpot.id] || captionSourceText;
          const formattedAddress = formatSpotAddressDisplay(selectedSpot, userLangCode, userCountry);
          const accuracyText = getLocationAccuracyLabel({
            isExifLocation: currentMedia?.isExifLocation ?? selectedSpot.isExifLocation,
          });
          const isDetailLiked = likedSpotIds.includes(selectedSpot.id);
          const anon = isSpotAnonymous(selectedSpot);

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
                      {selectedSpot.userId !== 'user-official' && !anon && (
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
                      background: anon ? '#475569' : (spotAvSrc ? `url(${spotAvSrc}) center/cover` : PIN_BLUE_COLOR),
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
                    {anon ? '🕵️' : (!spotAvSrc && (selectedSpot.userName || 'T').charAt(0))}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                      <span style={{ fontSize: '12px', fontWeight: '900', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {getSpotAuthorHandleLabel(selectedSpot)}
                      </span>
                      {rankBadgeText && (
                        <span
                          style={{
                            background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                            color: '#ffffff',
                            fontSize: '10px',
                            fontWeight: '900',
                            padding: '1.5px 7px',
                            borderRadius: '10px',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {rankBadgeText}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '10px', fontWeight: 'bold', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {getSpotAuthorBadgeLabel(selectedSpot)}
                    </div>
                  </div>
                </div>

                <div
                  onClick={(e) => {
                    if (detailMediaItems.length <= 1) return;
                    e.stopPropagation();
                    setActiveMediaIndex((prev) => (prev + 1) % detailMediaItems.length);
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
                    📍 {formattedAddress} ・ {getSpotPhotoDateKey(selectedSpot)}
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
                      background: isDetailLiked ? '#f43f5e' : '#f1f5f9',
                      color: isDetailLiked ? '#fff' : '#0f172a',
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
                    <span className={animatingLikeSpotId === selectedSpot.id ? 'wap-heart-wrap' : ''}>
                      <span className={animatingLikeSpotId === selectedSpot.id ? 'wap-heart-anim' : ''} style={{ color: isDetailLiked ? '#ffffff' : '#f43f5e' }}>❤️</span>
                    </span>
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

              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '9px 11px', marginBottom: '12px', fontSize: '11px', color: '#92400e', lineHeight: '1.5', fontWeight: 'bold' }}>
                🏠 {t('homeSafetyGuide')}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px', touchAction: 'manipulation' }}>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <label
                    style={{ flex: 1, padding: '8px 10px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', touchAction: 'manipulation' }}
                  >
                    📷＋ 写真・動画を追加
                    <input type="file" accept="image/*,video/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />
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

                      <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '12px', fontWeight: '900', color: '#0f172a' }}>🕵️ {t('anonymousPostLabel')}</div>
                          <div style={{ fontSize: '10px', color: '#64748b' }}>{t('anonymousPostDesc')}</div>
                        </div>
                        <FlickToggleSwitch
                          checked={isPostAnonymous}
                          onChange={(next) => setIsPostAnonymous(next)}
                          activeColor={PIN_BLUE_COLOR}
                        />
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
                                border: `2px solid ${isSelected ? '#10b981' : '#e2e8f0'}`,
                                background: isSelected ? '#ecfdf5' : '#ffffff',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: 'bold',
                                color: isSelected ? '#047857' : '#0f172a',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                touchAction: 'manipulation'
                              }}
                            >
                              <span>{scope === 'world' ? t('scopeWorld') : scope === 'friends' ? t('scopeFriends') : t('scopeMy')}</span>
                              <span
                                style={{
                                  color: isSelected ? '#10b981' : '#94a3b8',
                                  fontWeight: '900',
                                  fontSize: '14px',
                                }}
                              >
                                {isSelected ? '✓' : '☐'}
                              </span>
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
