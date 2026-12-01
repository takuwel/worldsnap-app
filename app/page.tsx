'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';

// ==========================================
// 0. Supabase クライアント初期化 & メディアURLヘルパー
// ==========================================
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = (supabaseUrl && supabaseAnonKey) ? createClient(supabaseUrl, supabaseAnonKey) : null;

const FALLBACK_IMAGE_URL = 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=600&auto=format&fit=crop';
const PIN_BLUE_COLOR = '#0284c7';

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

function formatZeroPaddedDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

function normalizeDateKey(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();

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

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistanceLabel(km: number): string {
  if (!isFinite(km) || km < 0) return '';
  if (km < 1) {
    return `${Math.max(10, Math.round(km * 1000))}m`;
  }
  if (km < 10) {
    return `${km.toFixed(1)}km`;
  }
  return `${Math.round(km).toLocaleString()}km`;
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

function resolveMediaSrc(primary?: string, secondary?: string): string {
  if (primary && primary.trim() !== '') return primary;
  if (secondary && secondary.trim() !== '') return secondary;
  return FALLBACK_IMAGE_URL;
}

function clampPreviewTransform(
  scale: number,
  offset: { x: number; y: number },
  containerWidth = 360,
  containerHeight = 180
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
export type ViewCategory = 'view' | 'gourmet' | 'rain' | 'cafe' | 'onsen' | 'shopping';
export type DisplayScope = 'my' | 'friends' | 'world';
export type TabType = 'map' | 'timeline' | 'ranking' | 'profile';
export type MapThemeType = 'light' | 'dark' | 'pastel';
export type MultiPostSortType = 'newest' | 'likes' | 'views';
export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';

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
  userAvatar?: string;
  text: string;
  replyTo?: string;
  createdAt: string;
}

export interface FriendUser {
  id: string;
  name: string;
  avatar: string;
  bio: string;
  postsCount: number;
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

// 各国で実際に見られる季節・自然現象のタグID（日本にはオーロラを含めない）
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
    winter: ['aurora', 'snowboard_ski', 'christmas_market', 'illumination'],
  },
  FI: {
    spring: ['fresh_greenery', 'flower_field'],
    summer: ['beach', 'sunset', 'starry_sky'],
    autumn: ['koyo', 'aurora'],
    winter: ['aurora', 'snowboard_ski', 'christmas_market', 'yukimi_onsen'],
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

function doesSpotMatchBaseMapSeason(spot: Spot, targetSeason: SeasonKey, countryCode: string): boolean {
  if (spot.season === targetSeason) return true;
  const spotTags = inferSpotSeasonalTags(spot);
  const seasonCandidateLabels = new Set(
    getTagsForCountryAndSeason(countryCode, targetSeason).map((t) => t.label)
  );
  if (spotTags.some((lbl) => seasonCandidateLabels.has(lbl))) return true;
  const monthNum = extractMonthFromDateString(spot.createdAt);
  if (monthNum && getSeasonFromMonth(monthNum, countryCode) === targetSeason) return true;
  return false;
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
  { id: 'aomori', lat: 40.82, lon: 140.74, minZoom: 7, names: { ja: '青森県', en: 'Aomori', ko: '아오모리', zh: '青森', zh_tw: '青森' } },
  { id: 'miyagi', lat: 38.27, lon: 140.87, minZoom: 7, names: { ja: '宮城県・仙台', en: 'Miyagi / Sendai', ko: '미야기・센다이', zh: '宫城・仙台', zh_tw: '宮城・仙台' } },
  { id: 'niigata', lat: 37.90, lon: 139.02, minZoom: 7, names: { ja: '新潟県', en: 'Niigata', ko: '니가타', zh: '新泻', zh_tw: '新潟' } },
  { id: 'nagano', lat: 36.15, lon: 137.97, minZoom: 7, names: { ja: '長野県', en: 'Nagano', ko: '나가노', zh: '长野', zh_tw: '長野' } },
  { id: 'ishikawa', lat: 36.59, lon: 136.63, minZoom: 7, names: { ja: '石川県・金沢', en: 'Ishikawa / Kanazawa', ko: '이시카와・가나자와', zh: '石川・金泽', zh_tw: '石川・金澤' } },
  { id: 'tokyo', lat: 35.68, lon: 139.76, minZoom: 6, names: { ja: '東京都', en: 'Tokyo', ko: '도쿄', zh: '东京', zh_tw: '東京', fr: 'Tokyo', de: 'Tokio', es: 'Tokio', it: 'Tokyo', pt: 'Tóquio', ru: 'Токио', ar: 'طوكيو', hi: 'टोक्यो', th: 'โตเกียว', vi: 'Tokyo', id: 'Tokyo', ms: 'Tokyo', tl: 'Tokyo', tr: 'Tokyo', nl: 'Tokio', pl: 'Tokio', sv: 'Tokyo', uk: 'Токіо' } },
  { id: 'kanagawa', lat: 35.44, lon: 139.35, minZoom: 8, names: { ja: '神奈川県・横浜', en: 'Kanagawa / Yokohama', ko: '가나가와・요코하마', zh: '神奈川・横滨', zh_tw: '神奈川・橫濱' } },
  { id: 'chiba', lat: 35.55, lon: 140.25, minZoom: 8, names: { ja: '千葉県', en: 'Chiba', ko: '지바', zh: '千叶', zh_tw: '千葉' } },
  { id: 'saitama', lat: 35.95, lon: 139.38, minZoom: 8, names: { ja: '埼玉県', en: 'Saitama', ko: '사이타마', zh: '埼玉', zh_tw: '埼玉' } },
  { id: 'shizuoka', lat: 34.98, lon: 138.38, minZoom: 7, names: { ja: '静岡県', en: 'Shizuoka', ko: '시즈오카', zh: '静冈', zh_tw: '靜岡' } },
  { id: 'aichi', lat: 35.18, lon: 136.91, minZoom: 7, names: { ja: '愛知県・名古屋', en: 'Aichi / Nagoya', ko: '아이치・나고야', zh: '爱知・名古屋', zh_tw: '愛知・名古屋' } },
  { id: 'mie', lat: 34.55, lon: 136.50, minZoom: 8, names: { ja: '三重県・伊勢', en: 'Mie / Ise', ko: '미에・이세', zh: '三重・伊势', zh_tw: '三重・伊勢' } },
  { id: 'shiga', lat: 35.25, lon: 136.12, minZoom: 8, names: { ja: '滋賀県・琵琶湖', en: 'Shiga / Lake Biwa', ko: '시가・비와호', zh: '滋贺・琵琶湖', zh_tw: '滋賀・琵琶湖' } },
  { id: 'kyoto', lat: 35.02, lon: 135.75, minZoom: 7, names: { ja: '京都府', en: 'Kyoto', ko: '교토', zh: '京都', zh_tw: '京都' } },
  { id: 'osaka', lat: 34.68, lon: 135.50, minZoom: 7, names: { ja: '大阪府', en: 'Osaka', ko: '오사카', zh: '大阪', zh_tw: '大阪' } },
  { id: 'hyogo', lat: 34.85, lon: 134.85, minZoom: 8, names: { ja: '兵庫県・神戸', en: 'Hyogo / Kobe', ko: '효고・고베', zh: '兵库・神户', zh_tw: '兵庫・神戶' } },
  { id: 'nara', lat: 34.45, lon: 135.85, minZoom: 8, names: { ja: '奈良県', en: 'Nara', ko: '나라', zh: '奈良', zh_tw: '奈良' } },
  { id: 'wakayama', lat: 33.90, lon: 135.40, minZoom: 8, names: { ja: '和歌山県', en: 'Wakayama', ko: '와카야마', zh: '和歌山', zh_tw: '和歌山' } },
  { id: 'hiroshima', lat: 34.40, lon: 132.46, minZoom: 7, names: { ja: '広島県', en: 'Hiroshima', ko: '히로시마', zh: '广岛', zh_tw: '廣島' } },
  { id: 'kagawa', lat: 34.25, lon: 133.95, minZoom: 8, names: { ja: '香川県', en: 'Kagawa', ko: '가가와', zh: '香川', zh_tw: '香川' } },
  { id: 'ehime', lat: 33.75, lon: 132.78, minZoom: 8, names: { ja: '愛媛県', en: 'Ehime', ko: '에히메', zh: '爱媛', zh_tw: '愛媛' } },
  { id: 'fukuoka', lat: 33.59, lon: 130.40, minZoom: 7, names: { ja: '福岡県', en: 'Fukuoka', ko: '후쿠오카', zh: '福冈', zh_tw: '福岡' } },
  { id: 'kumamoto', lat: 32.79, lon: 130.74, minZoom: 8, names: { ja: '熊本県', en: 'Kumamoto', ko: '구마모토', zh: '熊本', zh_tw: '熊本' } },
  { id: 'kagoshima', lat: 31.56, lon: 130.55, minZoom: 7, names: { ja: '鹿児島県', en: 'Kagoshima', ko: '가고시마', zh: '鹿儿岛', zh_tw: '鹿兒島' } },
  { id: 'okinawa', lat: 26.33, lon: 127.80, minZoom: 7, names: { ja: '沖縄県・那覇', en: 'Okinawa / Naha', ko: '오키나와・나하', zh: '冲绳・那霸', zh_tw: '沖繩・那霸' } },

  { id: 'seoul', lat: 37.5665, lon: 126.9780, minZoom: 6, names: { ja: 'ソウル', en: 'Seoul', ko: '서울', zh: '首尔', zh_tw: '首爾' } },
  { id: 'busan', lat: 35.1796, lon: 129.0756, minZoom: 7, names: { ja: '釜山', en: 'Busan', ko: '부산', zh: '釜山', zh_tw: '釜山' } },
  { id: 'jeju', lat: 33.4996, lon: 126.5312, minZoom: 7, names: { ja: '済州', en: 'Jeju', ko: '제주', zh: '济州', zh_tw: '濟州' } },
  { id: 'beijing', lat: 39.9042, lon: 116.4074, minZoom: 6, names: { ja: '北京', en: 'Beijing', ko: '베이징', zh: '北京', zh_tw: '北京' } },
  { id: 'shanghai', lat: 31.2304, lon: 121.4737, minZoom: 6, names: { ja: '上海', en: 'Shanghai', ko: '상하이', zh: '上海', zh_tw: '上海' } },
  { id: 'hongkong', lat: 22.3193, lon: 114.1694, minZoom: 7, names: { ja: '香港', en: 'Hong Kong', ko: '홍콩', zh: '香港', zh_tw: '香港' } },
  { id: 'taipei', lat: 25.0330, lon: 121.5654, minZoom: 7, names: { ja: '台北', en: 'Taipei', ko: '타이베이', zh: '台北', zh_tw: '臺北' } },
  { id: 'bangkok', lat: 13.7563, lon: 100.5018, minZoom: 6, names: { ja: 'バンコク', en: 'Bangkok', ko: '방콕', zh: '曼谷', zh_tw: '曼谷', th: 'กรุงเทพมหานคร' } },
  { id: 'singapore', lat: 1.3521, lon: 103.8198, minZoom: 7, names: { ja: 'シンガポール', en: 'Singapore', ko: '싱가포르', zh: '新加坡', zh_tw: '新加坡' } },
  { id: 'kualalumpur', lat: 3.1390, lon: 101.6869, minZoom: 7, names: { ja: 'クアラルンプール', en: 'Kuala Lumpur', ko: '쿠알라룸푸르', zh: '吉隆坡', zh_tw: '吉隆坡', ms: 'Kuala Lumpur' } },
  { id: 'jakarta', lat: -6.2088, lon: 106.8456, minZoom: 6, names: { ja: 'ジャカルタ', en: 'Jakarta', ko: '자카르타', zh: '雅加达', zh_tw: '雅加達', id: 'Jakarta' } },
  { id: 'bali', lat: -8.3405, lon: 115.0920, minZoom: 7, names: { ja: 'バリ島', en: 'Bali', ko: '발리', zh: '巴厘岛', zh_tw: '峇里島', id: 'Bali' } },
  { id: 'manila', lat: 14.5995, lon: 120.9842, minZoom: 7, names: { ja: 'マニラ', en: 'Manila', ko: '마닐라', zh: '马尼拉', zh_tw: '馬尼拉', tl: 'Maynila' } },
  { id: 'hanoi', lat: 21.0285, lon: 105.8542, minZoom: 7, names: { ja: 'ハノイ', en: 'Hanoi', ko: '하노이', zh: '河内', zh_tw: '河內', vi: 'Hà Nội' } },
  { id: 'hochiminh', lat: 10.8231, lon: 106.6297, minZoom: 7, names: { ja: 'ホーチミン', en: 'Ho Chi Minh City', ko: '호치민', zh: '胡志明市', zh_tw: '胡志明市', vi: 'TP. Hồ Chí Minh' } },
  { id: 'delhi', lat: 28.6139, lon: 77.2090, minZoom: 6, names: { ja: 'デリー', en: 'New Delhi', ko: '델리', zh: '德里', zh_tw: '德里', hi: 'नई दिल्ली' } },
  { id: 'dubai', lat: 25.2048, lon: 55.2708, minZoom: 6, names: { ja: 'ドバイ', en: 'Dubai', ko: '두바이', zh: '迪拜', zh_tw: '杜拜', ar: 'دبي' } },

  { id: 'london', lat: 51.5072, lon: -0.1276, minZoom: 6, names: { ja: 'ロンドン', en: 'London', ko: '런던', zh: '伦敦', zh_tw: '倫敦', fr: 'Londres', de: 'London', es: 'Londres', it: 'Londra', pt: 'Londres', ru: 'Лондон' } },
  { id: 'paris', lat: 48.8566, lon: 2.3522, minZoom: 6, names: { ja: 'パリ', en: 'Paris', ko: '파리', zh: '巴黎', zh_tw: '巴黎', fr: 'Paris', de: 'Paris', es: 'París', it: 'Parigi', pt: 'Paris', ru: 'Париж' } },
  { id: 'rome', lat: 41.9028, lon: 12.4964, minZoom: 6, names: { ja: 'ローマ', en: 'Rome', ko: '로마', zh: '罗马', zh_tw: '羅馬', it: 'Roma', fr: 'Rome', es: 'Roma' } },
  { id: 'milan', lat: 45.4642, lon: 9.1900, minZoom: 7, names: { ja: 'ミラノ', en: 'Milan', ko: '밀라노', zh: '米兰', zh_tw: '米蘭', it: 'Milano' } },
  { id: 'berlin', lat: 52.5200, lon: 13.4050, minZoom: 6, names: { ja: 'ベルリン', en: 'Berlin', ko: '베를린', zh: '柏林', zh_tw: '柏林', de: 'Berlin' } },
  { id: 'munich', lat: 48.1351, lon: 11.5820, minZoom: 7, names: { ja: 'ミュンヘン', en: 'Munich', ko: '뮌헨', zh: '慕尼黑', zh_tw: '慕尼黑', de: 'München' } },
  { id: 'madrid', lat: 40.4168, lon: -3.7038, minZoom: 6, names: { ja: 'マドリード', en: 'Madrid', ko: '마드리드', zh: '马德里', zh_tw: '馬德里', es: 'Madrid' } },
  { id: 'barcelona', lat: 41.3851, lon: 2.1734, minZoom: 7, names: { ja: 'バルセロナ', en: 'Barcelona', ko: '바르셀로나', zh: '巴塞罗那', zh_tw: '巴塞隆納', es: 'Barcelona' } },
  { id: 'amsterdam', lat: 52.3676, lon: 4.9041, minZoom: 7, names: { ja: 'アムステルダム', en: 'Amsterdam', ko: '암스테르담', zh: '阿姆斯特丹', zh_tw: '阿姆斯特丹', nl: 'Amsterdam' } },
  { id: 'zurich', lat: 47.3769, lon: 8.5417, minZoom: 7, names: { ja: 'チューリッヒ', en: 'Zurich', ko: '취리히', zh: '苏黎世', zh_tw: '蘇黎世', de: 'Zürich' } },
  { id: 'vienna', lat: 48.2082, lon: 16.3738, minZoom: 7, names: { ja: 'ウィーン', en: 'Vienna', ko: '빈', zh: '维也纳', zh_tw: '維也納', de: 'Wien' } },
  { id: 'stockholm', lat: 59.3293, lon: 18.0686, minZoom: 7, names: { ja: 'ストックホルム', en: 'Stockholm', ko: '스톡홀름', zh: '斯德哥尔摩', zh_tw: '斯德哥爾摩', sv: 'Stockholm' } },

  { id: 'newyork', lat: 40.7128, lon: -74.0060, minZoom: 6, names: { ja: 'ニューヨーク', en: 'New York', ko: '뉴욕', zh: '纽约', zh_tw: '紐約', es: 'Nueva York', fr: 'New York' } },
  { id: 'losangeles', lat: 34.0522, lon: -118.2437, minZoom: 6, names: { ja: 'ロサンゼルス', en: 'Los Angeles', ko: '로스앤젤레스', zh: '洛杉矶', zh_tw: '洛杉磯' } },
  { id: 'sanfrancisco', lat: 37.7749, lon: -122.4194, minZoom: 7, names: { ja: 'サンフランシスコ', en: 'San Francisco', ko: '샌프란시스코', zh: '旧金山', zh_tw: '舊金山' } },
  { id: 'honolulu', lat: 21.3069, lon: -157.8583, minZoom: 7, names: { ja: 'ホノルル', en: 'Honolulu', ko: '호놀룰루', zh: '檀香山', zh_tw: '檀香山' } },
  { id: 'vancouver', lat: 49.2827, lon: -123.1207, minZoom: 7, names: { ja: 'バンクーバー', en: 'Vancouver', ko: '밴쿠버', zh: '温哥华', zh_tw: '溫哥華' } },
  { id: 'toronto', lat: 43.6532, lon: -79.3832, minZoom: 7, names: { ja: 'トロント', en: 'Toronto', ko: '토론토', zh: '多伦多', zh_tw: '多倫多' } },
  { id: 'sydney', lat: -33.8688, lon: 151.2093, minZoom: 6, names: { ja: 'シドニー', en: 'Sydney', ko: '시드니', zh: '悉尼', zh_tw: '雪梨' } },
  { id: 'melbourne', lat: -37.8136, lon: 144.9631, minZoom: 7, names: { ja: 'メルボルン', en: 'Melbourne', ko: '멜버른', zh: '墨尔本', zh_tw: '墨爾本' } },
  { id: 'auckland', lat: -36.8485, lon: 174.7633, minZoom: 7, names: { ja: 'オークランド', en: 'Auckland', ko: '오클랜드', zh: '奥克兰', zh_tw: '奧克蘭' } },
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
  'puta', 'mierda', 'cabrón', 'estúpido', 'idiota', 'pendejo', 'imbécil', 'maricón', 'suicidio',
  'merde', 'connard', 'salope', 'putain', 'enculé', 'fdp', 'imbécile', 'suicide',
  'scheisse', 'arschloch', 'hurensohn', 'verdammt', 'schlampe', 'idiot', 'selbstmord',
  'caralho', 'filho da puta', 'merda', 'porra', 'puta', 'idiota', 'suicídio',
  'stronzo', 'merda', 'vaffanculo', 'cazzo', 'cretino', 'puttana', 'suicidio',
  'сука', 'блять', 'ебать', 'хуй', 'пизда', 'мудак', 'самоубийство',
  'كلب', 'حمار', 'متناك', 'منيوك', 'قحبة', 'انتحار',
  'Hia', 'E-dok', 'Kwai', 'Sat',
  'địt', 'đụ', 'mẹ mày', 'chó', 'khốn nạn', 'tự tử',
  'anjing', 'babi', 'kampret', 'bangsat', 'kontol', 'memek', 'bunuh diri'
];

const RESERVED_USERNAMES = [
  'admin', 'administrator', 'support', 'moderator', 'mod', 'official', 'wap', 'wap公式', '運営', '公式', 'system', 'root', 'null', 'undefined'
];

const URL_SPAM_REGEX = /(https?:\/\/|www\.|t\.me\/|bit\.ly\/|tinyurl\.com\/|line\.me\/|instagram\.com\/|x\.com\/|twitter\.com\/|tiktok\.com\/@|\b\d{1,3}(?:\.\d{1,3}){3}\b|[a-z0-9-]+\.(com|net|org|jp|co|xyz|top|info|biz|ru|cn|tk|link|click|gg|io|me|tv|app|ly)\b)/i;
const PHONE_OR_EMAIL_REGEX = /(\b0\d{1,3}[-ー\s]?\d{2,4}[-ー\s]?\d{3,4}\b|\b\+\d{1,3}[-ー\s]?\d{2,4}[-ー\s]?\d{3,4}\b|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;
const REPEATED_CHAR_SPAM_REGEX = /(.)\1{6,}/;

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
  myOwnerIds: Set<string>
): { ok: boolean; reason: string; normalizedName: string } {
  const trimmed = candidateName.trim().normalize('NFKC');
  if (!trimmed || trimmed.length < 2) {
    return {
      ok: false,
      reason: '⚠️ ユーザー名は2文字以上で入力してください。',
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
    if (f.name) {
      takenNames.add(f.name.trim().normalize('NFKC').toLowerCase());
    }
  });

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
  if (lang === 'en') {
    if (count >= 100) return { title: '👑 Master of 100 Views', color: '#eab308' };
    if (count >= 50) return { title: '🏔️ Explorer of 50 Views', color: '#8b5cf6' };
    if (count >= 10) return { title: '🎒 Traveler of 10 Views', color: '#38bdf8' };
    if (count >= 1) return { title: '🌱 Apprentice Explorer', color: '#22c55e' };
    return { title: '🐣 Travel Beginner', color: '#94a3b8' };
  } else if (lang === 'ko') {
    if (count >= 100) return { title: '👑 100경의 패자', color: '#eab308' };
    if (count >= 50) return { title: '🏔️ 50경의 개척자', color: '#8b5cf6' };
    if (count >= 10) return { title: '🎒 10경의 트래블러', color: '#38bdf8' };
    if (count >= 1) return { title: '🌱 초보 탐험가', color: '#22c55e' };
    return { title: '🐣 여행 비기너', color: '#94a3b8' };
  } else if (lang === 'zh' || lang === 'zh_tw') {
    if (count >= 100) return { title: '👑 百景霸者', color: '#eab308' };
    if (count >= 50) return { title: '🏔️ 五十景开拓者', color: '#8b5cf6' };
    if (count >= 10) return { title: '🎒 十景旅行者', color: '#38bdf8' };
    if (count >= 1) return { title: '🌱 见习探险家', color: '#22c55e' };
    return { title: '🐣 旅游新手', color: '#94a3b8' };
  } else {
    if (count >= 100) return { title: '👑 百景の覇者', color: '#eab308' };
    if (count >= 50) return { title: '🏔️ 五十景の開拓者', color: '#8b5cf6' };
    if (count >= 10) return { title: '🎒 十景のトラベラー', color: '#38bdf8' };
    if (count >= 1) return { title: '🌱 見習い探検家', color: '#22c55e' };
    return { title: '🐣 旅のビギナー', color: '#94a3b8' };
  }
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

export const DICTIONARIES: Record<string, Record<string, string>> = {
  ja: {
    step1Title: 'Step 1: 表示言語を選択',
    step1Desc: '世界中の人々が使えるよう、お好みの言語を選択してください。',
    step2Title: 'Step 2: ベースの国（初期マップ）を選択',
    step2Desc: 'マップの初期表示位置となるメインの国を選んでください（全196カ国対応・地域別）。',
    step3Title: 'Step 3: プロフィール作成',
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
    petOk: 'ペットOK',
    parkingOk: '駐車場あり',
    myMap: 'マイマップ',
    friends: 'フレンド',
    world: 'ワールド',
    openGoogleMaps: '🧭 Googleマップで経路案内',
    likeSpot: '❤️ いいね',
    likedSpot: '❤️ いいね済み',
    report: '⚠️ 通報',
    block: '🚫 ブロック',
    delete: '🗑️ 削除',
    edit: '✏️ 編集',
    visited: '訪問国',
    posts: '投稿',
    friendCode: 'フレンドコード',
    searchPlaceholder: '🔍 地域・都市・#タグを検索（例: 京都、#絶景）',
    countrySearchPlaceholder: '🔍 国名で検索 (例: 日本、フランス)',
    settings: '⚙️ 設定メニュー',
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
2. 各投稿や個別コメント、タイムライン・詳細画面には理由選択式の「通報」機能および悪質ユーザーの「ブロック（🚫）」機能、設定画面からの「アカウント削除（退会）」機能、ならびにお問い合わせ窓口（wap.support.official@gmail.com）を完備しています。
3. 掲載されているスポットの写真や店舗情報は投稿時点のものであり、現地に赴く際はユーザーご自身の責任で最新情報をご確認ください。`,
    guideFullText: `📖【wap（ワップ）アップグレード操作ガイド】

1️⃣ **マップの探索・ピン絞り込み・国×季節フィルター・距離表示**
- 表示言語に合わせて国・都道府県・主要都市のラベルが切り替わり、広く引いたときは面積が大きい国ほど大きく太字で表示されます。
- 上部の🔍検索バーで都市名や「#タグ」を検索でき、ピンをダブルタップでズームイン、右下の「🪟」ボタンで段階的にズームアウト、「🎯」で現在地へ移動、「💾」でマップ画像を保存できます。
- 「ピンを絞り込む」から全6モード（景色・グルメ・雨の日・カフェ・温泉・ショッピング）や「🐕 ペットOK」「🅿️ 駐車場あり」に加え、**選択中の国×現在の季節に応じた自然現象タグ**で絞り込めます。「🔄 他の季節も見る」を押すと春夏秋冬を切り替えて探せます。
- 各スポットの詳細画面・タイムライン・ランキングでは、現在地（またはマップ中心）からの直線距離が表示され、「🧭 Googleマップで経路案内」でそのままナビを開けます。

2️⃣ **写真・動画の投稿・編集・削除と季節タグ選択**
- 「📷＋ 写真/動画を追加」から写真や動画を選ぶと、EXIF位置情報がある場合は自動で位置がセットされます（※「地名・住所検索」でも場所を指定できます）。
- 投稿したスポットはサーバーと同期され、他のユーザー・別端末からもマップやタイムラインで共有表示されます。
- 自分の投稿は詳細画面の「✏️ 編集」「🗑️ 削除」からいつでもタイトル・メモ・カテゴリ・季節タグ・🅿️/🐕フラグの修正や削除ができます。

3️⃣ **タイムライン動画再生・マイページ・旅のログ・フレンド追加**
- タイムラインの動画は画面内に表示中のものだけが自動再生され、右側の🔊/🔇ボタンでいつでも音声を切り替えられます。
- 「👤 マイページ」では投稿一覧、月間投稿数・記録国サマリー付きの**旅のログ カレンダー**、保存、バッジ、フレンド一覧を確認できます。
- フレンドはQRコードのスキャン・画像読み取りのほか、**フレンドコード（ID）の手入力**でも追加できます。

4️⃣ **安心・安全なコミュニティ＆コンプライアンス設計**
- ユーザー名は他ユーザーや予約語と被らない一意な名前に制限され、名前・自己紹介・タイトル・キャプション・コメントすべてに厳格なワード・URL/SNS誘導・個人情報・伏字・スパム制限を適用しています。
- 投稿だけでなく**個別のコメント単体**からも「🚨 通報」「🚫 ブロック」が可能です（サポート窓口: wap.support.official@gmail.com）。`
  },
  en: {
    step1Title: 'Step 1: Select Language', step1Desc: 'Choose your preferred language.', step2Title: 'Step 2: Select Base Country', step2Desc: 'Choose your main country for the initial map.', step3Title: 'Step 3: Create Profile', step3TitleEula: 'Step 4: Terms & Location Policy', next: 'Next', back: 'Back', startApp: '🚀 Start wap', eulaAgree: 'I agree to the Terms & Location Policy (Required)', map: 'Map', feed: 'Timeline', ranking: 'Ranking', profile: 'Profile', addPhoto: 'Add Photo / Video', exportMap: 'Save Map', filterBtn: 'Filter Pins', selectedModesLabel: 'Selected Modes', clearModesBtn: 'Clear', view: 'View', gourmet: 'Gourmet', rain: 'Rainy', cafe: 'Cafe', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Pets OK', parkingOk: 'Parking', myMap: 'My Map', friends: 'Friends', world: 'World', openGoogleMaps: '🧭 Navigate with Google Maps', likeSpot: '❤️ Like', likedSpot: '❤️ Liked', report: '⚠️ Report', block: '🚫 Block', delete: '🗑️ Delete', edit: '✏️ Edit', visited: 'Countries', posts: 'Posts', friendCode: 'Friend Code', searchPlaceholder: '🔍 Search city, place, #tag', countrySearchPlaceholder: '🔍 Search country name', settings: '⚙️ Settings', langSetting: '🌐 Display Language', mapColorSetting: '🎨 Map Color', mapColorWhite: '⬜ White', mapColorDark: '⬛ Dark', mapColorBase: '🌿 Natural', baseCountrySetting: '📍 Base Country', blockListTitle: '🚫 Blocked Users', eulaTitle: '📜 Terms & Policy (EULA)', guideTitle: '📖 How to Use', translate: '🌐 Translate', close: 'Close', tabPosts: '📸 Posts', tabTimeline: '📅 Log', tabSaved: '❤️ Saved', tabBadges: '🏅 Badges', tabFriends: '👥 Friends', reportSpot: '🚨 Report post', blockUser: '🚫 Block user', supportContactBtn: '✉️ Contact Support (wap.support.official@gmail.com)', scopeWorld: '🌎 World', scopeFriends: '👥 Friends', scopeMy: '📍 My Map', deleteAccountBtn: '⚠️ Delete Account', commentPlaceholder: '💬 Write a comment...', commentSend: 'Send', myQrCode: '📱 My QR Code', scanQrCode: '📷 Scan QR Code', retryBtn: '🔄 Retry', eulaFullText: `[wap Terms of Service & Location Policy]\nZero tolerance for objectionable UGC. Contact: wap.support.official@gmail.com`, guideFullText: `[wap User Guide]`
  },
  ko: {
    step1Title: 'Step 1: 표시 언어 선택', step1Desc: '원하는 언어를 선택하세요.', step2Title: 'Step 2: 기본 국가 선택', step2Desc: '초기 지도에 표시할 기본 국가를 선택하세요.', step3Title: 'Step 3: 프로필 만들기', step3TitleEula: 'Step 4: 이용약관 및 위치정보 정책', next: '다음', back: '뒤로', startApp: '🚀 wap 시작하기', eulaAgree: '이용약관 및 위치정보 정책에 동의합니다 (필수)', map: '지도', feed: '타임라인', ranking: '랭킹', profile: '마이페이지', addPhoto: '사진 / 영상 추가', exportMap: '지도 저장', filterBtn: '핀 필터링', selectedModesLabel: '선택된 모드', clearModesBtn: '초기화', view: '풍경', gourmet: '맛집', rain: '비 오는 날', cafe: '카페', onsen: '온천', shopping: '쇼핑', petOk: '반려동물 OK', parkingOk: '주차장 있음', myMap: '내 지도', friends: '친구', world: '전체', openGoogleMaps: '🧭 Google 지도로 길찾기', likeSpot: '❤️ 좋아요', likedSpot: '❤️ 좋아요 완료', report: '⚠️ 신고', block: '🚫 차단', delete: '🗑️ 삭제', edit: '✏️ 수정', visited: '방문국', posts: '게시물', friendCode: '친구 코드', searchPlaceholder: '🔍 도시, 장소, #태그 검색', countrySearchPlaceholder: '🔍 국가명 검색', settings: '⚙️ 설정 메뉴', langSetting: '🌐 표시 언어', mapColorSetting: '🎨 지도 색상', mapColorWhite: '⬜ 화이트', mapColorDark: '⬛ 다크', mapColorBase: '🌿 내추럴', baseCountrySetting: '📍 기본 국가', blockListTitle: '🚫 차단된 사용자', eulaTitle: '📜 이용약관', guideTitle: '📖 앱 사용 안내', translate: '🌐 번역하기', close: '닫기', tabPosts: '📸 게시물', tabTimeline: '📅 로그', tabSaved: '❤️ 저장', tabBadges: '🏅 배지', tabFriends: '👥 친구', reportSpot: '🚨 게시물 신고', blockUser: '🚫 사용자 차단', supportContactBtn: '✉️ 고객지원 문의 (wap.support.official@gmail.com)', scopeWorld: '🌎 전체', scopeFriends: '👥 친구', scopeMy: '📍 내 지도', deleteAccountBtn: '⚠️ 계정 삭제', commentPlaceholder: '💬 댓글 입력...', commentSend: '전송', myQrCode: '📱 내 QR코드', scanQrCode: '📷 QR코드 스캔', retryBtn: '🔄 다시 시도', eulaFullText: `[wap 이용약관 및 위치정보 정책]\n문의: wap.support.official@gmail.com`, guideFullText: `[wap 사용 가이드]`
  },
  zh: {
    step1Title: 'Step 1: 选择显示语言', step1Desc: '请选择您偏好的语言。', step2Title: 'Step 2: 选择基础国家', step2Desc: '请选择初始地图所在的国家。', step3Title: 'Step 3: 创建个人资料', step3TitleEula: 'Step 4: 服务条款与位置政策', next: '下一步', back: '返回', startApp: '🚀 开始使用 wap', eulaAgree: '同意服务条款和位置信息政策（必填）', map: '地图', feed: '时间线', ranking: '排行榜', profile: '我的主页', addPhoto: '添加照片 / 视频', exportMap: '保存地图', filterBtn: '筛选图钉', selectedModesLabel: '已选模式', clearModesBtn: '清除', view: '风景', gourmet: '美食', rain: '雨天', cafe: '咖啡', onsen: '温泉', shopping: '购物', petOk: '可带宠物', parkingOk: '有停车场', myMap: '我的地图', friends: '好友', world: '世界', openGoogleMaps: '🧭 使用 Google 地图导航', searchPlaceholder: '🔍 搜索城市、地点、#标签', countrySearchPlaceholder: '🔍 搜索国家名称', settings: '⚙️ 设置菜单', langSetting: '🌐 显示语言', mapColorSetting: '🎨 地图颜色', mapColorWhite: '⬜ 白色', mapColorDark: '⬛ 深色', mapColorBase: '🌿 自然色', baseCountrySetting: '📍 基础国家', close: '关闭', retryBtn: '🔄 重试',
  },
  zh_tw: {
    step1Title: 'Step 1: 選擇顯示語言', step1Desc: '請選擇您偏好的語言。', step2Title: 'Step 2: 選擇基礎國家', step2Desc: '請選擇初始地圖所在的國家。', step3Title: 'Step 3: 建立個人資料', step3TitleEula: 'Step 4: 服務條款與位置政策', next: '下一步', back: '返回', startApp: '🚀 開始使用 wap', eulaAgree: '同意服務條款與位置資訊政策（必填）', map: '地圖', feed: '動態', ranking: '排行榜', profile: '個人主頁', addPhoto: '新增照片 / 影片', exportMap: '儲存地圖', filterBtn: '篩選地標', selectedModesLabel: '已選模式', clearModesBtn: '清除', view: '風景', gourmet: '美食', rain: '雨天', cafe: '咖啡', onsen: '溫泉', shopping: '購物', petOk: '可帶寵物', parkingOk: '有停車場', myMap: '我的地圖', friends: '好友', world: '世界', openGoogleMaps: '🧭 使用 Google 地圖導航', searchPlaceholder: '🔍 搜尋城市、地點、#標籤', countrySearchPlaceholder: '🔍 搜尋國家名稱', settings: '⚙️ 設定選單', langSetting: '🌐 顯示語言', mapColorSetting: '🎨 地圖顏色', mapColorWhite: '⬜ 白色', mapColorDark: '⬛ 深色', mapColorBase: '🌿 自然色', baseCountrySetting: '📍 基礎國家', close: '關閉', retryBtn: '🔄 重試',
  },
  es: { map: 'Mapa', feed: 'Cronología', ranking: 'Ranking', profile: 'Perfil', addPhoto: 'Añadir foto / video', filterBtn: 'Filtrar pines', selectedModesLabel: 'Modos elegidos', clearModesBtn: 'Limpiar', view: 'Vista', gourmet: 'Gastronomía', rain: 'Lluvia', cafe: 'Café', onsen: 'Onsen', shopping: 'Compras', petOk: 'Mascotas OK', parkingOk: 'Parking', myMap: 'Mi Mapa', friends: 'Amigos', world: 'Mundo', openGoogleMaps: '🧭 Abrir en Google Maps', searchPlaceholder: '🔍 Buscar ciudad, lugar, #etiqueta', settings: '⚙️ Ajustes', langSetting: '🌐 Idioma', mapColorSetting: '🎨 Color del mapa', mapColorWhite: '⬜ Blanco', mapColorDark: '⬛ Oscuro', mapColorBase: '🌿 Natural', baseCountrySetting: '📍 País base', close: 'Cerrar', retryBtn: '🔄 Reintentar' },
  fr: { map: 'Carte', feed: 'Fil', ranking: 'Classement', profile: 'Profil', addPhoto: 'Ajouter photo / vidéo', filterBtn: 'Filtrer repères', selectedModesLabel: 'Modes choisis', clearModesBtn: 'Effacer', view: 'Paysage', gourmet: 'Gastronomie', rain: 'Pluie', cafe: 'Café', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Animaux OK', parkingOk: 'Parking', myMap: 'Ma Carte', friends: 'Amis', world: 'Monde', openGoogleMaps: '🧭 Itinéraire Google Maps', searchPlaceholder: '🔍 Rechercher ville, lieu, #tag', settings: '⚙️ Paramètres', langSetting: '🌐 Langue', mapColorSetting: '🎨 Couleur de la carte', mapColorWhite: '⬜ Blanc', mapColorDark: '⬛ Sombre', mapColorBase: '🌿 Naturel', baseCountrySetting: '📍 Pays de base', close: 'Fermer', retryBtn: '🔄 Réessayer' },
  de: { map: 'Karte', feed: 'Verlauf', ranking: 'Rangliste', profile: 'Profil', addPhoto: 'Foto / Video hinzufügen', filterBtn: 'Pins filtern', selectedModesLabel: 'Gewählte Modi', clearModesBtn: 'Zurücksetzen', view: 'Aussicht', gourmet: 'Kulinarik', rain: 'Regen', cafe: 'Café', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Haustiere OK', parkingOk: 'Parkplatz', myMap: 'Meine Karte', friends: 'Freunde', world: 'Welt', openGoogleMaps: '🧭 Mit Google Maps navigieren', searchPlaceholder: '🔍 Ort, Stadt, #Tag suchen', settings: '⚙️ Einstellungen', langSetting: '🌐 Sprache', mapColorSetting: '🎨 Kartenfarbe', mapColorWhite: '⬜ Weiß', mapColorDark: '⬛ Dunkel', mapColorBase: '🌿 Natürlich', baseCountrySetting: '📍 Basisland', close: 'Schließen', retryBtn: '🔄 Erneut versuchen' },
  pt: { map: 'Mapa', feed: 'Linha do tempo', ranking: 'Ranking', profile: 'Perfil', addPhoto: 'Adicionar foto / vídeo', filterBtn: 'Filtrar pinos', selectedModesLabel: 'Modos escolhidos', clearModesBtn: 'Limpar', view: 'Vista', gourmet: 'Gastronomia', rain: 'Chuva', cafe: 'Café', onsen: 'Onsen', shopping: 'Compras', petOk: 'Pets OK', parkingOk: 'Estacionamento', myMap: 'Meu Mapa', friends: 'Amigos', world: 'Mundo', openGoogleMaps: '🧭 Navegar no Google Maps', searchPlaceholder: '🔍 Buscar cidade, local, #tag', settings: '⚙️ Configurações', langSetting: '🌐 Idioma', mapColorSetting: '🎨 Cor do mapa', mapColorWhite: '⬜ Branco', mapColorDark: '⬛ Escuro', mapColorBase: '🌿 Natural', baseCountrySetting: '📍 País base', close: 'Fechar', retryBtn: '🔄 Tentar novamente' },
  it: { map: 'Mappa', feed: 'Feed', ranking: 'Classifica', profile: 'Profilo', addPhoto: 'Aggiungi foto / video', filterBtn: 'Filtra pin', selectedModesLabel: 'Modalità scelte', clearModesBtn: 'Pulisci', view: 'Panorama', gourmet: 'Gourmet', rain: 'Pioggia', cafe: 'Caffè', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Animali OK', parkingOk: 'Parcheggio', myMap: 'La Mia Mappa', friends: 'Amici', world: 'Mondo', openGoogleMaps: '🧭 Naviga con Google Maps', searchPlaceholder: '🔍 Cerca città, luogo, #tag', settings: '⚙️ Impostazioni', langSetting: '🌐 Lingua', mapColorSetting: '🎨 Colore mappa', mapColorWhite: '⬜ Bianco', mapColorDark: '⬛ Scuro', mapColorBase: '🌿 Naturale', baseCountrySetting: '📍 Paese base', close: 'Chiudi', retryBtn: '🔄 Riprova' },
  ru: { map: 'Карта', feed: 'Лента', ranking: 'Рейтинг', profile: 'Профиль', addPhoto: 'Добавить фото / видео', filterBtn: 'Фильтр меток', selectedModesLabel: 'Выбранные режимы', clearModesBtn: 'Сброс', view: 'Виды', gourmet: 'Еда', rain: 'Дождь', cafe: 'Кафе', onsen: 'Онсэн', shopping: 'Шоппинг', petOk: 'Можно с питомцами', parkingOk: 'Есть парковка', myMap: 'Моя карта', friends: 'Друзья', world: 'Мир', openGoogleMaps: '🧭 Маршрут в Google Картах', searchPlaceholder: '🔍 Поиск города, места, #тега', settings: '⚙️ Настройки', langSetting: '🌐 Язык', mapColorSetting: '🎨 Цвет карты', mapColorWhite: '⬜ Белый', mapColorDark: '⬛ Тёмный', mapColorBase: '🌿 Природный', baseCountrySetting: '📍 Базовая страна', close: 'Закрыть', retryBtn: '🔄 Повторить' },
  ar: { map: 'الخريطة', feed: 'الخلاصة', ranking: 'الترتيب', profile: 'الملف الشخصي', addPhoto: 'إضافة صورة / فيديو', filterBtn: 'تصفية الدبابيس', selectedModesLabel: 'الأوضاع المختارة', clearModesBtn: 'مسح', view: 'منظر', gourmet: 'طعام', rain: 'مطر', cafe: 'مقهى', onsen: 'ينابيع', shopping: 'تسوق', petOk: 'مسموح بالحيوانات', parkingOk: 'موقف سيارات', myMap: 'خريطتي', friends: 'الأصدقاء', world: 'العالم', openGoogleMaps: '🧭 الانتقال عبر خرائط Google', searchPlaceholder: '🔍 ابحث عن مدينة أو مكان أو #وسم', settings: '⚙️ الإعدادات', langSetting: '🌐 اللغة', mapColorSetting: '🎨 لون الخريطة', mapColorWhite: '⬜ أبيض', mapColorDark: '⬛ داكن', mapColorBase: '🌿 طبيعي', baseCountrySetting: '📍 البلد الأساسي', close: 'إغلاق', retryBtn: '🔄 إعادة المحاولة' },
  hi: { map: 'मानचित्र', feed: 'फ़ीड', ranking: 'रैंकिंग', profile: 'प्रोफ़ाइल', addPhoto: 'फ़ोटो / वीडियो जोड़ें', filterBtn: 'पिन फ़िल्टर करें', selectedModesLabel: 'चयनित मोड', clearModesBtn: 'साफ़ करें', view: 'दृश्य', gourmet: 'भोजन', rain: 'बारिश', cafe: 'कैफ़े', onsen: 'ऑनसेन', shopping: 'शॉपिंग', petOk: 'पालतू पशु अनुमति', parkingOk: 'पार्किंग उपलब्ध', myMap: 'मेरा मानचित्र', friends: 'मित्र', world: 'विश्व', openGoogleMaps: '🧭 Google Maps से नेविगेट करें', searchPlaceholder: '🔍 शहर, जगह या #टैग खोजें', settings: '⚙️ सेटिंग्स', langSetting: '🌐 भाषा', mapColorSetting: '🎨 मानचित्र का रंग', mapColorWhite: '⬜ सफ़ेद', mapColorDark: '⬛ डार्क', mapColorBase: '🌿 प्राकृतिक', baseCountrySetting: '📍 मुख्य देश', close: 'बंद करें', retryBtn: '🔄 पुनः प्रयास करें' },
  th: { map: 'แผนที่', feed: 'ไทม์ไลน์', ranking: 'อันดับ', profile: 'โปรไฟล์', addPhoto: 'เพิ่มรูป / วิดีโอ', filterBtn: 'กรองหมุด', selectedModesLabel: 'โหมดที่เลือก', clearModesBtn: 'ล้าง', view: 'วิว', gourmet: 'ของอร่อย', rain: 'วันฝนตก', cafe: 'คาเฟ่', onsen: 'ออนเซ็น', shopping: 'ช้อปปิ้ง', petOk: 'สัตว์เลี้ยงเข้าได้', parkingOk: 'มีที่จอดรถ', myMap: 'แผนที่ของฉัน', friends: 'เพื่อน', world: 'ทั่วโลก', openGoogleMaps: '🧭 นำทางด้วย Google Maps', searchPlaceholder: '🔍 ค้นหาเมือง สถานที่ หรือ #แท็ก', settings: '⚙️ ตั้งค่า', langSetting: '🌐 ภาษา', mapColorSetting: '🎨 สีแผนที่', mapColorWhite: '⬜ ขาว', mapColorDark: '⬛ มืด', mapColorBase: '🌿 ธรรมชาติ', baseCountrySetting: '📍 ประเทศหลัก', close: 'ปิด', retryBtn: '🔄 ลองอีกครั้ง' },
  vi: { map: 'Bản đồ', feed: 'Dòng thời gian', ranking: 'Xếp hạng', profile: 'Hồ sơ', addPhoto: 'Thêm ảnh / video', filterBtn: 'Lọc ghim', selectedModesLabel: 'Chế độ đã chọn', clearModesBtn: 'Xóa lọc', view: 'Cảnh đẹp', gourmet: 'Ẩm thực', rain: 'Ngày mưa', cafe: 'Cà phê', onsen: 'Suối nước nóng', shopping: 'Mua sắm', petOk: 'Cho phép thú cưng', parkingOk: 'Có bãi đỗ xe', myMap: 'Bản đồ của tôi', friends: 'Bạn bè', world: 'Thế giới', openGoogleMaps: '🧭 Chỉ đường bằng Google Maps', searchPlaceholder: '🔍 Tìm thành phố, địa điểm, #thẻ', settings: '⚙️ Cài đặt', langSetting: '🌐 Ngôn ngữ', mapColorSetting: '🎨 Màu bản đồ', mapColorWhite: '⬜ Trắng', mapColorDark: '⬛ Tối', mapColorBase: '🌿 Tự nhiên', baseCountrySetting: '📍 Quốc gia mặc định', close: 'Đóng', retryBtn: '🔄 Thử lại' },
  id: { map: 'Peta', feed: 'Linimasa', ranking: 'Peringkat', profile: 'Profil', addPhoto: 'Tambah foto / video', filterBtn: 'Filter pin', selectedModesLabel: 'Mode terpilih', clearModesBtn: 'Hapus', view: 'Pemandangan', gourmet: 'Kuliner', rain: 'Hari hujan', cafe: 'Kafe', onsen: 'Onsen', shopping: 'Belanja', petOk: 'Boleh bawa hewan', parkingOk: 'Ada parkir', myMap: 'Petaku', friends: 'Teman', world: 'Dunia', openGoogleMaps: '🧭 Navigasi dengan Google Maps', searchPlaceholder: '🔍 Cari kota, tempat, #tagar', settings: '⚙️ Pengaturan', langSetting: '🌐 Bahasa', mapColorSetting: '🎨 Warna peta', mapColorWhite: '⬜ Putih', mapColorDark: '⬛ Gelap', mapColorBase: '🌿 Alami', baseCountrySetting: '📍 Negara utama', close: 'Tutup', retryBtn: '🔄 Coba lagi' },
  ms: { map: 'Peta', feed: 'Garis masa', ranking: 'Kedudukan', profile: 'Profil', addPhoto: 'Tambah foto / video', filterBtn: 'Tapis pin', selectedModesLabel: 'Mod dipilih', clearModesBtn: 'Kosongkan', view: 'Pemandangan', gourmet: 'Makanan', rain: 'Hari hujan', cafe: 'Kafe', onsen: 'Onsen', shopping: 'Membeli-belah', petOk: 'Haiwan peliharaan OK', parkingOk: 'Ada parkir', myMap: 'Peta Saya', friends: 'Rakan', world: 'Dunia', openGoogleMaps: '🧭 Pandu arah dengan Google Maps', searchPlaceholder: '🔍 Cari bandar, tempat, #tag', settings: '⚙️ Tetapan', langSetting: '🌐 Bahasa', mapColorSetting: '🎨 Warna peta', mapColorWhite: '⬜ Putih', mapColorDark: '⬛ Gelap', mapColorBase: '🌿 Semula jadi', baseCountrySetting: '📍 Negara utama', close: 'Tutup', retryBtn: '🔄 Cuba semula' },
  tl: { map: 'Mapa', feed: 'Timeline', ranking: 'Ranking', profile: 'Profile', addPhoto: 'Magdagdag ng photo / video', filterBtn: 'I-filter ang pin', selectedModesLabel: 'Napiling mode', clearModesBtn: 'I-clear', view: 'Tanawin', gourmet: 'Pagkain', rain: 'Maulan', cafe: 'Cafe', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Pwede ang Pet', parkingOk: 'May Parking', myMap: 'Aking Mapa', friends: 'Mga Kaibigan', world: 'Mundo', openGoogleMaps: '🧭 Mag-navigate gamit ang Google Maps', searchPlaceholder: '🔍 Maghanap ng lungsod, lugar, #tag', settings: '⚙️ Mga Setting', langSetting: '🌐 Wika', mapColorSetting: '🎨 Kulay ng mapa', mapColorWhite: '⬜ Puti', mapColorDark: '⬛ Madilim', mapColorBase: '🌿 Natural', baseCountrySetting: '📍 Pangunahing bansa', close: 'Isara', retryBtn: '🔄 Subukan muli' },
  tr: { map: 'Harita', feed: 'Akış', ranking: 'Sıralama', profile: 'Profil', addPhoto: 'Fotoğraf / video ekle', filterBtn: 'Pin filtrele', selectedModesLabel: 'Seçili modlar', clearModesBtn: 'Temizle', view: 'Manzara', gourmet: 'Gurme', rain: 'Yağmurlu', cafe: 'Kafe', onsen: 'Kaplıca', shopping: 'Alışveriş', petOk: 'Evcil Hayvan OK', parkingOk: 'Otopark Var', myMap: 'Haritam', friends: 'Arkadaşlar', world: 'Dünya', openGoogleMaps: '🧭 Google Haritalar ile yol tarifi', searchPlaceholder: '🔍 Şehir, mekan, #etiket ara', settings: '⚙️ Ayarlar', langSetting: '🌐 Dil', mapColorSetting: '🎨 Harita rengi', mapColorWhite: '⬜ Beyaz', mapColorDark: '⬛ Koyu', mapColorBase: '🌿 Doğal', baseCountrySetting: '📍 Ana ülke', close: 'Kapat', retryBtn: '🔄 Tekrar dene' },
  nl: { map: 'Kaart', feed: 'Tijdlijn', ranking: 'Ranglijst', profile: 'Profiel', addPhoto: 'Foto / video toevoegen', filterBtn: 'Pins filteren', selectedModesLabel: 'Gekozen modi', clearModesBtn: 'Wissen', view: 'Uitzicht', gourmet: 'Gastronomie', rain: 'Regen', cafe: 'Café', onsen: 'Onsen', shopping: 'Shoppen', petOk: 'Huisdieren OK', parkingOk: 'Parkeerplaats', myMap: 'Mijn Kaart', friends: 'Vrienden', world: 'Wereld', openGoogleMaps: '🧭 Navigeren met Google Maps', searchPlaceholder: '🔍 Zoek stad, plek, #tag', settings: '⚙️ Instellingen', langSetting: '🌐 Taal', mapColorSetting: '🎨 Kaartkleur', mapColorWhite: '⬜ Wit', mapColorDark: '⬛ Donker', mapColorBase: '🌿 Natuurlijk', baseCountrySetting: '📍 Basisland', close: 'Sluiten', retryBtn: '🔄 Opnieuw proberen' },
  pl: { map: 'Mapa', feed: 'Oś czasu', ranking: 'Ranking', profile: 'Profil', addPhoto: 'Dodaj zdjęcie / wideo', filterBtn: 'Filtruj pinezki', selectedModesLabel: 'Wybrane tryby', clearModesBtn: 'Wyczyść', view: 'Widok', gourmet: 'Kulinaria', rain: 'Deszcz', cafe: 'Kawiarnia', onsen: 'Onsen', shopping: 'Zakupy', petOk: 'Zwierzęta OK', parkingOk: 'Parking', myMap: 'Moja Mapa', friends: 'Znajomi', world: 'Świat', openGoogleMaps: '🧭 Nawiguj w Google Maps', searchPlaceholder: '🔍 Szukaj miasta, miejsca, #tagu', settings: '⚙️ Ustawienia', langSetting: '🌐 Język', mapColorSetting: '🎨 Kolor mapy', mapColorWhite: '⬜ Biały', mapColorDark: '⬛ Ciemny', mapColorBase: '🌿 Naturalny', baseCountrySetting: '📍 Kraj bazowy', close: 'Zamknij', retryBtn: '🔄 Ponów' },
  sv: { map: 'Karta', feed: 'Flöde', ranking: 'Topplista', profile: 'Profil', addPhoto: 'Lägg till foto / video', filterBtn: 'Filtrera nålar', selectedModesLabel: 'Valda lägen', clearModesBtn: 'Rensa', view: 'Vy', gourmet: 'Mat', rain: 'Regn', cafe: 'Café', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Husdjur OK', parkingOk: 'Parkering', myMap: 'Min Karta', friends: 'Vänner', world: 'Världen', openGoogleMaps: '🧭 Navigera med Google Maps', searchPlaceholder: '🔍 Sök stad, plats, #tagg', settings: '⚙️ Inställningar', langSetting: '🌐 Språk', mapColorSetting: '🎨 Kartfärg', mapColorWhite: '⬜ Vit', mapColorDark: '⬛ Mörk', mapColorBase: '🌿 Naturlig', baseCountrySetting: '📍 Basland', close: 'Stäng', retryBtn: '🔄 Försök igen' },
  uk: { map: 'Карта', feed: 'Стрічка', ranking: 'Рейтинг', profile: 'Профіль', addPhoto: 'Додати фото / відео', filterBtn: 'Фільтр міток', selectedModesLabel: 'Обрані режими', clearModesBtn: 'Очистити', view: 'Краєвид', gourmet: 'Їжа', rain: 'Дощ', cafe: 'Кафе', onsen: 'Онсен', shopping: 'Шопінг', petOk: 'Можна з тваринами', parkingOk: 'Є парковка', myMap: 'Моя карта', friends: 'Друзі', world: 'Світ', openGoogleMaps: '🧭 Навігація в Google Картах', searchPlaceholder: '🔍 Пошук міста, місця, #тегу', settings: '⚙️ Налаштування', langSetting: '🌐 Мова', mapColorSetting: '🎨 Колір карти', mapColorWhite: '⬜ Білий', mapColorDark: '⬛ Темний', mapColorBase: '🌿 Природний', baseCountrySetting: '📍 Базова країна', close: 'Закрити', retryBtn: '🔄 Повторити' }
};

export const COUNTRIES: Record<string, { names: Record<string, string>; flag: string; region: string; lat: number; lon: number; zoom: number }> = {
  JP: { names: { ja: '日本', en: 'Japan', ko: '일본', zh: '日本' }, flag: '🇯🇵', region: '🌏 アジア', lat: 36.2048, lon: 138.2529, zoom: 5 },
  CN: { names: { ja: '中国', en: 'China', ko: '중국', zh: '中国' }, flag: '🇨🇳', region: '🌏 アジア', lat: 35.8617, lon: 104.1954, zoom: 4 },
  KR: { names: { ja: '韓国', en: 'South Korea', ko: '한국', zh: '한국' }, flag: '🇰🇷', region: '🌏 アジア', lat: 35.9078, lon: 127.7669, zoom: 7 },
  KP: { names: { ja: '北朝鮮', en: 'North Korea', ko: '북한', zh: '朝鲜' }, flag: '🇰🇵', region: '🌏 アジア', lat: 40.3399, lon: 127.5101, zoom: 6 },
  TW: { names: { ja: '台湾', en: 'Taiwan', ko: '대만', zh: '台湾' }, flag: '🇹🇼', region: '🌏 アジア', lat: 23.6978, lon: 120.9605, zoom: 7 },
  MN: { names: { ja: 'モンゴル', en: 'Mongolia', ko: '몽골', zh: '蒙古' }, flag: '🇲🇳', region: '🌏 アジア', lat: 46.8625, lon: 103.8467, zoom: 5 },
  HK: { names: { ja: '香港', en: 'Hong Kong', ko: '홍콩', zh: '香港' }, flag: '🇭🇰', region: '🌏 アジア', lat: 22.3193, lon: 114.1694, zoom: 11 },
  MO: { names: { ja: 'マカオ', en: 'Macau', ko: '마카오', zh: '澳门' }, flag: '🇲🇴', region: '🌏 アジア', lat: 22.1987, lon: 113.5439, zoom: 12 },
  TH: { names: { ja: 'タイ', en: 'Thailand', ko: '태국', zh: '泰国' }, flag: '🇹🇭', region: '🌴 東南アジア', lat: 15.8700, lon: 100.9925, zoom: 6 },
  VN: { names: { ja: 'ベトナム', en: 'Vietnam', ko: '베트남', zh: '越南' }, flag: '🇻🇳', region: '🌴 東南アジア', lat: 14.0583, lon: 108.2772, zoom: 6 },
  SG: { names: { ja: 'シンガポール', en: 'Singapore', ko: '싱가포르', zh: '新加坡' }, flag: '🇸🇬', region: '🌴 東南アジア', lat: 1.3521, lon: 103.8198, zoom: 11 },
  MY: { names: { ja: 'マレーシア', en: 'Malaysia', ko: '말레이시아', zh: '马来西亚' }, flag: '🇲🇾', region: '🌴 東南アジア', lat: 4.2105, lon: 101.9758, zoom: 6 },
  ID: { names: { ja: 'インドネシア', en: 'Indonesia', ko: '인도네시아', zh: '印度尼西亚' }, flag: '🇮🇩', region: '🌴 東南アジア', lat: -0.7893, lon: 113.9213, zoom: 5 },
  PH: { names: { ja: 'フィリピン', en: 'Philippines', ko: '필리핀', zh: '필리핀' }, flag: '🇵🇭', region: '🌴 東南アジア', lat: 12.8797, lon: 121.7740, zoom: 6 },
  KH: { names: { ja: 'カンボジア', en: 'Cambodia', ko: '캄보디아', zh: '柬埔寨' }, flag: '🇰🇭', region: '🌴 東南アジア', lat: 12.5657, lon: 104.9910, zoom: 7 },
  LA: { names: { ja: 'ラオス', en: 'Laos', ko: '라오스', zh: '老挝' }, flag: '🇱🇦', region: '🌴 東南アジア', lat: 19.8563, lon: 102.4955, zoom: 6 },
  MM: { names: { ja: 'ミャンマー', en: 'Myanmar', ko: '미얀마', zh: '缅甸' }, flag: '🇲🇲', region: '🌴 東南アジア', lat: 21.9162, lon: 95.9560, zoom: 5 },
  BN: { names: { ja: 'ブルネイ', en: 'Brunei', ko: '브루네이', zh: '文莱' }, flag: '🇧🇳', region: '🌴 東南アジア', lat: 4.5353, lon: 114.7277, zoom: 9 },
  TL: { names: { ja: '東ティモール', en: 'East Timor', ko: '동티모르', zh: '东帝汶' }, flag: '🇹🇱', region: '🌴 東南アジア', lat: -8.8742, lon: 125.7275, zoom: 9 },
  IN: { names: { ja: 'インド', en: 'India', ko: '인도', zh: '印度' }, flag: '🇮🇳', region: '🍛 南・中央アジア', lat: 20.5937, lon: 78.9629, zoom: 5 },
  PK: { names: { ja: 'パキスタン', en: 'Pakistan', ko: '파키스탄', zh: '파키스탄' }, flag: '🇵🇰', region: '🍛 南・中央アジア', lat: 30.3753, lon: 69.3451, zoom: 5 },
  BD: { names: { ja: 'バングラデシュ', en: 'Bangladesh', ko: '방글라데시', zh: '孟加拉国' }, flag: '🇧🇩', region: '🍛 南・中央アジア', lat: 23.6850, lon: 90.3563, zoom: 6 },
  LK: { names: { ja: 'スリランカ', en: 'Sri Lanka', ko: '스리랑카', zh: '斯里兰卡' }, flag: '🇱🇰', region: '🍛 南・中央アジア', lat: 7.8731, lon: 80.7718, zoom: 7 },
  NP: { names: { ja: 'ネパール', en: 'Nepal', ko: '네팔', zh: '尼泊尔' }, flag: '🇳🇵', region: '🍛 南・中央アジア', lat: 28.3949, lon: 84.1240, zoom: 6 },
  BT: { names: { ja: 'ブータン', en: 'Bhutan', ko: '부탄', zh: '不丹' }, flag: '🇧🇹', region: '🍛 南・中央アジア', lat: 27.5142, lon: 90.4336, zoom: 8 },
  MV: { names: { ja: 'モルディブ', en: 'Maldives', ko: '몰디브', zh: '马尔代夫' }, flag: '🇲🇻', region: '🍛 南・中央アジア', lat: 3.2028, lon: 73.2207, zoom: 7 },
  AF: { names: { ja: 'アフガニスタン', en: 'Afghanistan', ko: '아프가니스탄', zh: '阿富汗' }, flag: '🇦🇫', region: '🍛 南・中央アジア', lat: 33.9391, lon: 67.7100, zoom: 6 },
  KZ: { names: { ja: 'カザフスタン', en: 'Kazakhstan', ko: '카자흐스탄', zh: '哈萨克斯坦' }, flag: '🇰🇿', region: '🍛 南・中央アジア', lat: 48.0196, lon: 66.9237, zoom: 4 },
  UZ: { names: { ja: 'ウズベキスタン', en: 'Uzbekistan', ko: '우즈베키스탄', zh: '乌兹别克斯坦' }, flag: '🇺🇿', region: '🍛 南・中央アジア', lat: 41.3775, lon: 64.5853, zoom: 5 },
  TM: { names: { ja: 'トルクメニスタン', en: 'Turkmenistan', ko: '투르크메니스탄', zh: '土库曼斯坦' }, flag: '🇹🇲', region: '🍛 南・中央アジア', lat: 38.9697, lon: 59.5563, zoom: 6 },
  KG: { names: { ja: 'キルギス', en: 'Kyrgyzstan', ko: '키르기스스탄', zh: '吉尔吉斯斯坦' }, flag: '🇰🇬', region: '🍛 南・中央アジア', lat: 41.2044, lon: 74.7661, zoom: 7 },
  TJ: { names: { ja: 'タジキスタン', en: 'Tajikistan', ko: '타지키스탄', zh: '塔吉克斯坦' }, flag: '🇹🇯', region: '🍛 南・中央アジア', lat: 38.8610, lon: 71.2761, zoom: 7 },
  AE: { names: { ja: 'アラブ首長国連邦', en: 'UAE', ko: '아랍에미리트', zh: '阿联酋' }, flag: '🇦🇪', region: '🕌 中東', lat: 23.4241, lon: 53.8478, zoom: 7 },
  SA: { names: { ja: 'サウジアラビア', en: 'Saudi Arabia', ko: '사우디아라비아', zh: '沙特阿拉伯' }, flag: '🇸🇦', region: '🕌 中東', lat: 23.8859, lon: 45.0792, zoom: 5 },
  QA: { names: { ja: 'カタール', en: 'Qatar', ko: '카타르', zh: '卡塔尔' }, flag: '🇶🇦', region: '🕌 中東', lat: 25.3548, lon: 51.1839, zoom: 8 },
  OM: { names: { ja: 'オマーン', en: 'Oman', ko: '오만', zh: '阿曼' }, flag: '🇴🇲', region: '🕌 中東', lat: 21.4735, lon: 55.9754, zoom: 6 },
  BH: { names: { ja: 'バーレーン', en: 'Bahrain', ko: '바레인', zh: '巴林' }, flag: '🇧🇭', region: '🕌 中東', lat: 26.0667, lon: 50.5577, zoom: 10 },
  KW: { names: { ja: 'クウェート', en: 'Kuwait', ko: '쿠웨이트', zh: '科威特' }, flag: '🇰🇼', region: '🕌 中東', lat: 29.3117, lon: 47.4818, zoom: 9 },
  JO: { names: { ja: 'ヨルダン', en: 'Jordan', ko: '요르단', zh: '约旦' }, flag: '🇯🇴', region: '🕌 中東', lat: 30.5852, lon: 36.2384, zoom: 7 },
  IL: { names: { ja: 'イスラエル', en: 'Israel', ko: '이스라엘', zh: '이스라엘' }, flag: '🇮🇱', region: '🕌 中東', lat: 31.0461, lon: 34.8516, zoom: 7 },
  LB: { names: { ja: 'レバノン', en: 'Lebanon', ko: '레바논', zh: '黎巴嫩' }, flag: '🇱🇧', region: '🕌 中東', lat: 33.8547, lon: 35.8623, zoom: 8 },
  IQ: { names: { ja: 'イラク', en: 'Iraq', ko: '이라크', zh: '伊拉克' }, flag: '🇮🇶', region: '🕌 中東', lat: 33.2232, lon: 43.6793, zoom: 6 },
  IR: { names: { ja: 'イラン', en: 'Iran', ko: '이란', zh: '伊朗' }, flag: '🇮🇷', region: '🕌 中東', lat: 32.4279, lon: 53.6880, zoom: 5 },
  SY: { names: { ja: 'シリア', en: 'Syria', ko: '시리아', zh: '叙利亚' }, flag: '🇸🇾', region: '🕌 中東', lat: 34.8021, lon: 38.9968, zoom: 7 },
  YE: { names: { ja: 'イエメン', en: 'Yemen', ko: '예멘', zh: '也门' }, flag: '🇾🇪', region: '🕌 中東', lat: 15.5527, lon: 48.5164, zoom: 6 },
  AM: { names: { ja: 'アルメニア', en: 'Armenia', ko: '아르메니아', zh: '亚美尼亚' }, flag: '🇦🇲', region: '🕌 中東', lat: 40.0691, lon: 45.0382, zoom: 8 },
  AZ: { names: { ja: 'アゼルバイジャン', en: 'Azerbaijan', ko: '아제르바이잔', zh: '阿塞拜疆' }, flag: '🇦🇿', region: '🕌 中東', lat: 40.1431, lon: 47.5769, zoom: 7 },
  GE: { names: { ja: 'ジョージア', en: 'Georgia', ko: '조지아', zh: '格鲁吉亚' }, flag: '🇬🇪', region: '🕌 中東', lat: 42.3154, lon: 43.3569, zoom: 7 },
  FR: { names: { ja: 'フランス', en: 'France', ko: '프랑스', zh: '法国' }, flag: '🇫🇷', region: '🇪🇺 ヨーロッパ', lat: 46.6034, lon: 1.8883, zoom: 5 },
  ES: { names: { ja: 'スペイン', en: 'Spain', ko: '스페인', zh: '西班牙' }, flag: '🇪🇸', region: '🇪🇺 ヨーロッパ', lat: 40.4637, lon: -3.7492, zoom: 6 },
  IT: { names: { ja: 'イタリア', en: 'Italy', ko: '이탈리아', zh: '意大利' }, flag: '🇮🇹', region: '🇪🇺 ヨーロッパ', lat: 41.8719, lon: 12.5674, zoom: 6 },
  GB: { names: { ja: 'イギリス', en: 'UK', ko: '영국', zh: '영국' }, flag: '🇬🇧', region: '🇪🇺 ヨーロッパ', lat: 55.3781, lon: -3.4360, zoom: 5 },
  DE: { names: { ja: 'ドイツ', en: 'Germany', ko: '독일', zh: '德国' }, flag: '🇩🇪', region: '🇪🇺 ヨーロッパ', lat: 51.1657, lon: 10.4515, zoom: 5 },
  TR: { names: { ja: 'トルコ', en: 'Turkey', ko: '터키', zh: '土耳其' }, flag: '🇹🇷', region: '🇪🇺 ヨーロッパ', lat: 38.9637, lon: 35.2433, zoom: 6 },
  GR: { names: { ja: 'ギリシャ', en: 'Greece', ko: '그리스', zh: '希腊' }, flag: '🇬🇷', region: '🇪🇺 ヨーロッパ', lat: 39.0742, lon: 21.8243, zoom: 7 },
  AT: { names: { ja: 'オーストリア', en: 'Austria', ko: '오스트리아', zh: '奥地利' }, flag: '🇦🇹', region: '🇪🇺 ヨーロッパ', lat: 47.5162, lon: 14.5501, zoom: 7 },
  PT: { names: { ja: 'ポルトガル', en: 'Portugal', ko: '포르투갈', zh: '葡萄牙' }, flag: '🇵🇹', region: '🇪🇺 ヨーロッパ', lat: 39.3999, lon: -8.2245, zoom: 7 },
  NL: { names: { ja: 'オランダ', en: 'Netherlands', ko: '네덜란드', zh: '荷兰' }, flag: '🇳🇱', region: '🇪🇺 ヨーロッパ', lat: 52.1326, lon: 5.2913, zoom: 8 },
  CH: { names: { ja: 'スイス', en: 'Switzerland', ko: '스위스', zh: '瑞士' }, flag: '🇨🇭', region: '🇪🇺 ヨーロッパ', lat: 46.8182, lon: 8.2275, zoom: 8 },
  PL: { names: { ja: 'ポーランド', en: 'Poland', ko: '폴란드', zh: '波兰' }, flag: '🇵🇱', region: '🇪🇺 ヨーロッパ', lat: 51.9194, lon: 19.1451, zoom: 6 },
  CZ: { names: { ja: 'チェコ', en: 'Czech Republic', ko: '체코', zh: '捷克' }, flag: '🇨🇿', region: '🇪🇺 ヨーロッパ', lat: 49.8175, lon: 15.4730, zoom: 7 },
  HU: { names: { ja: 'ハンガリー', en: 'Hungary', ko: '헝가리', zh: '匈牙利' }, flag: '🇭🇺', region: '🇪🇺 ヨーロッパ', lat: 47.1625, lon: 19.5033, zoom: 7 },
  IE: { names: { ja: 'アイルランド', en: 'Ireland', ko: '아이슬란드', zh: '爱尔兰' }, flag: '🇮🇪', region: '🇪🇺 ヨーロッパ', lat: 53.1424, lon: -7.6921, zoom: 7 },
  BE: { names: { ja: 'ベルギー', en: 'Belgium', ko: '벨기에', zh: '比利时' }, flag: '🇧🇪', region: '🇪🇺 ヨーロッパ', lat: 50.5039, lon: 4.4699, zoom: 8 },
  HR: { names: { ja: 'クロアチア', en: 'Croatia', ko: '크로아티아', zh: '克罗地亚' }, flag: '🇭🇷', region: '🇪🇺 ヨーロッパ', lat: 45.1000, lon: 15.2000, zoom: 7 },
  RO: { names: { ja: 'ルーマニア', en: 'Romania', ko: '루마니아', zh: '罗马尼亚' }, flag: '🇷🇴', region: '🇪🇺 ヨーロッパ', lat: 45.9432, lon: 24.9668, zoom: 6 },
  UA: { names: { ja: 'ウクライナ', en: 'Ukraine', ko: '우크라이나', zh: '乌克兰' }, flag: '🇺🇦', region: '🇪🇺 ヨーロッパ', lat: 48.3794, lon: 31.1656, zoom: 6 },
  BG: { names: { ja: 'ブルガリア', en: 'Bulgaria', ko: '불가리아', zh: '保加利亚' }, flag: '🇧🇬', region: '🇪🇺 ヨーロッパ', lat: 42.7339, lon: 25.4858, zoom: 7 },
  RS: { names: { ja: 'セルビア', en: 'Serbia', ko: '세르비아', zh: '塞尔维亚' }, flag: '🇷🇸', region: '🇪🇺 ヨーロッパ', lat: 44.0165, lon: 21.0059, zoom: 7 },
  SK: { names: { ja: 'スロバキア', en: 'Slovakia', ko: '슬로바키아', zh: '斯洛伐克' }, flag: '🇸🇰', region: '🇪🇺 ヨーロッパ', lat: 48.6690, lon: 19.6990, zoom: 7 },
  SI: { names: { ja: 'スロベニア', en: 'Slovenia', ko: '슬로베니아', zh: '斯洛文尼亚' }, flag: '🇸🇮', region: '🇪🇺 ヨーロッパ', lat: 46.1512, lon: 14.9955, zoom: 8 },
  EE: { names: { ja: 'エストニア', en: 'Estonia', ko: '에스토니아', zh: '爱沙尼亚' }, flag: '🇪🇪', region: '🇪🇺 ヨーロッパ', lat: 58.5953, lon: 25.0136, zoom: 7 },
  LV: { names: { ja: 'ラトビア', en: 'Latvia', ko: '라트비아', zh: '拉脱维亚' }, flag: '🇱🇻', region: '🇪🇺 ヨーロッパ', lat: 56.8796, lon: 24.6032, zoom: 7 },
  LT: { names: { ja: 'リトアニア', en: 'Lithuania', ko: '리투아니아', zh: '立陶宛' }, flag: '🇱🇹', region: '🇪🇺 ヨーロッパ', lat: 55.1694, lon: 23.8813, zoom: 7 },
  LU: { names: { ja: 'ルクセンブルク', en: 'Luxembourg', ko: '룩셈부르크', zh: '卢森堡' }, flag: '🇱🇺', region: '🇪🇺 ヨーロッパ', lat: 49.8153, lon: 6.1296, zoom: 10 },
  MC: { names: { ja: 'モナコ', en: 'Monaco', ko: '모나코', zh: '摩纳哥' }, flag: '🇲🇨', region: '🇪🇺 ヨーロッパ', lat: 43.7384, lon: 7.4246, zoom: 14 },
  VA: { names: { ja: 'バチカン市国', en: 'Vatican City', ko: '바티칸', zh: '梵蒂冈' }, flag: '🇻🇦', region: '🇪🇺 ヨーロッパ', lat: 41.9029, lon: 12.4534, zoom: 15 },
  SM: { names: { ja: 'サンマリノ', en: 'San Marino', ko: '산마리노', zh: '圣马力诺' }, flag: '🇸🇲', region: '🇪🇺 ヨーロッパ', lat: 43.9424, lon: 12.4578, zoom: 12 },
  AD: { names: { ja: 'アンドラ', en: 'Andorra', ko: '안도라', zh: '安道尔' }, flag: '🇦🇩', region: '🇪🇺 ヨーロッパ', lat: 42.5063, lon: 1.5218, zoom: 10 },
  LI: { names: { ja: 'リヒテンシュタイン', en: 'Liechtenstein', ko: '리히텐슈타인', zh: '列支敦士登' }, flag: '🇱🇮', region: '🇪🇺 ヨーロッパ', lat: 47.1660, lon: 9.5550, zoom: 11 },
  CY: { names: { ja: 'キプロス', en: 'Cyprus', ko: '키프로스', zh: '塞浦路斯' }, flag: '🇨🇾', region: '🇪🇺 ヨーロッパ', lat: 35.1264, lon: 33.4299, zoom: 8 },
  MT: { names: { ja: 'マルタ', en: 'Malta', ko: '몰타', zh: '马耳他' }, flag: '🇲🇹', region: '🇪🇺 ヨーロッパ', lat: 35.9375, lon: 14.3754, zoom: 11 },
  AL: { names: { ja: 'アルバニア', en: 'Albania', ko: '알바니아', zh: '阿尔巴尼亚' }, flag: '🇦🇱', region: '🇪🇺 ヨーロッパ', lat: 41.1533, lon: 20.1683, zoom: 7 },
  BA: { names: { ja: 'ボスニア・ヘルツェゴビナ', en: 'Bosnia and Herzegovina', ko: '보스니아 헤르체고비나', zh: '波黑' }, flag: '🇧🇦', region: '🇪🇺 ヨーロッパ', lat: 43.9159, lon: 17.6791, zoom: 7 },
  ME: { names: { ja: 'モンテネグロ', en: 'Montenegro', ko: '몬테네그로', zh: '黑山' }, flag: '🇲🇪', region: '🇪🇺 ヨーロッパ', lat: 42.7087, lon: 19.3744, zoom: 8 },
  MK: { names: { ja: '北マケドニア', en: 'North Macedonia', ko: '북마케도니아', zh: '北马其顿' }, flag: '🇲🇰', region: '🇪🇺 ヨーロッパ', lat: 41.6086, lon: 21.7453, zoom: 8 },
  MD: { names: { ja: 'モルドバ', en: 'Moldova', ko: '몰도바', zh: '摩尔多瓦' }, flag: '🇲🇩', region: '🇪🇺 ヨーロッパ', lat: 47.4116, lon: 28.3699, zoom: 7 },
  BY: { names: { ja: 'ベラルーシ', en: 'Belarus', ko: '벨라루스', zh: '白俄罗斯' }, flag: '🇧🇾', region: '🇪🇺 ヨーロッパ', lat: 53.7098, lon: 27.9534, zoom: 6 },
  RU: { names: { ja: 'ロシア', en: 'Russia', ko: '러시아', zh: '俄罗斯' }, flag: '🇷🇺', region: '🇪🇺 ヨーロッパ', lat: 61.5240, lon: 105.3188, zoom: 3 },
  SE: { names: { ja: 'スウェーデン', en: 'Sweden', ko: '스베덴', zh: '瑞典' }, flag: '🇸🇪', region: '🇪🇺 北欧', lat: 60.1282, lon: 18.6435, zoom: 5 },
  NO: { names: { ja: 'ノルウェー', en: 'Norway', ko: '노르웨이', zh: '挪威' }, flag: '🇳🇴', region: '🇪🇺 北欧', lat: 60.4720, lon: 8.4689, zoom: 5 },
  DK: { names: { ja: 'デンマーク', en: 'Denmark', ko: '덴마크', zh: '丹麦' }, flag: '🇩🇰', region: '🇪🇺 北欧', lat: 56.2639, lon: 9.5018, zoom: 7 },
  FI: { names: { ja: 'フィンランド', en: 'Finland', ko: '핀란드', zh: '芬兰' }, flag: '🇫🇮', region: '🇪🇺 北欧', lat: 61.9241, lon: 25.7482, zoom: 5 },
  IS: { names: { ja: 'アイスランド', en: 'Iceland', ko: '아이슬란드', zh: '冰岛' }, flag: '🇮🇸', region: '🇪🇺 北欧', lat: 64.9631, lon: -19.0208, zoom: 6 },
  US: { names: { ja: 'アメリカ', en: 'USA', ko: '미국', zh: '美国' }, flag: '🇺🇸', region: '🗽 北米', lat: 37.0902, lon: -95.7129, zoom: 4 },
  CA: { names: { ja: 'カナダ', en: 'Canada', ko: '캐나다', zh: '加拿大' }, flag: '🇨🇦', region: '🗽 北米', lat: 56.1304, lon: -106.3468, zoom: 3 },
  MX: { names: { ja: 'メキシコ', en: 'Mexico', ko: '멕시코', zh: '墨西哥' }, flag: '🇲🇽', region: '🗽 北米', lat: 23.6345, lon: 102.5528, zoom: 5 },
  BR: { names: { ja: 'ブラジル', en: 'Brazil', ko: '브라질', zh: '巴西' }, flag: '🇧🇷', region: '🗽 中南米', lat: -14.2350, lon: -51.9253, zoom: 4 },
  AR: { names: { ja: 'アルゼンチン', en: 'Argentina', ko: '아르헨티나', zh: '阿根廷' }, flag: '🇦🇷', region: '🗽 中南米', lat: -38.4161, lon: -63.6167, zoom: 4 },
  CL: { names: { ja: 'チリ', en: 'Chile', ko: '칠레', zh: '智利' }, flag: '🇨🇱', region: '🗽 中南米', lat: -35.6751, lon: -71.5430, zoom: 4 },
  PE: { names: { ja: 'ペルー', en: 'Peru', ko: '페루', zh: '秘鲁' }, flag: '🇵🇪', region: '🗽 中南米', lat: -9.1900, lon: -75.0152, zoom: 5 },
  CO: { names: { ja: 'コロンビア', en: 'Colombia', ko: '콜롬비아', zh: '哥伦比亚' }, flag: '🇨🇴', region: '🗽 中南米', lat: 4.5709, lon: -74.2973, zoom: 5 },
  CU: { names: { ja: 'キューバ', en: 'Cuba', ko: '쿠바', zh: '古巴' }, flag: '🇨🇺', region: '🗽 中南米', lat: 21.5218, lon: -77.7812, zoom: 7 },
  CR: { names: { ja: 'コスタリカ', en: 'Costa Rica', ko: '코스타리카', zh: '哥斯达黎加' }, flag: '🇨🇷', region: '🗽 中南米', lat: 9.7489, lon: -83.7534, zoom: 8 },
  DO: { names: { ja: 'ドミニカ共和国', en: 'Dominican Republic', ko: '도미니카 공화국', zh: '多米尼加' }, flag: '🇩🇴', region: '🗽 中南米', lat: 18.7357, lon: -70.1627, zoom: 8 },
  PA: { names: { ja: 'パナマ', en: 'Panama', ko: '파나마', zh: '巴拿马' }, flag: '🇵🇦', region: '🗽 中南米', lat: 8.5380, lon: -80.7821, zoom: 8 },
  JM: { names: { ja: 'ジャマイカ', en: 'Jamaica', ko: '자메이카', zh: '牙买加' }, flag: '🇯🇲', region: '🗽 中南米', lat: 18.1096, lon: -77.2975, zoom: 9 },
  UY: { names: { ja: 'ウルグアイ', en: 'Uruguay', ko: '우루과이', zh: '乌拉圭' }, flag: '🇺🇾', region: '🗽 中南米', lat: -32.5228, lon: -55.7658, zoom: 7 },
  EC: { names: { ja: 'エクアドル', en: 'Ecuador', ko: '에콰도르', zh: '厄瓜多尔' }, flag: '🇪🇨', region: '🗽 中南米', lat: -1.8312, lon: -78.1834, zoom: 6 },
  VE: { names: { ja: 'ベネズエラ', en: 'Venezuela', ko: '베네수엘라', zh: '委内瑞拉' }, flag: '🇻🇪', region: '🗽 中南米', lat: 6.4238, lon: -66.5897, zoom: 5 },
  BO: { names: { ja: 'ボリビア', en: 'Bolivia', ko: '볼리비아', zh: '玻利维亚' }, flag: '🇧🇴', region: '🗽 中南米', lat: -16.2902, lon: -63.5887, zoom: 5 },
  PY: { names: { ja: 'パラグアイ', en: 'Paraguay', ko: '파라과이', zh: '巴拉圭' }, flag: '🇵🇾', region: '🗽 中南米', lat: -23.4425, lon: -58.4438, zoom: 6 },
  GT: { names: { ja: 'グアテマラ', en: 'Guatemala', ko: '과테말라', zh: '危地马拉' }, flag: '🇬🇹', region: '🗽 中南米', lat: 15.7835, lon: -90.2308, zoom: 8 },
  HN: { names: { ja: 'ホンジュラス', en: 'Honduras', ko: '온두라스', zh: '洪都拉斯' }, flag: '🇭🇳', region: '🗽 中南米', lat: 15.1999, lon: -86.2419, zoom: 7 },
  NI: { names: { ja: 'ニカラグア', en: 'Nicaragua', ko: '니카라과', zh: '尼加拉瓜' }, flag: '🇳🇮', region: '🗽 中南米', lat: 12.8654, lon: -85.2072, zoom: 7 },
  SV: { names: { ja: 'エルサルバドル', en: 'El Salvador', ko: '엘살바도르', zh: '萨尔瓦多' }, flag: '🇸🇻', region: '🗽 中南米', lat: 13.7942, lon: -88.8965, zoom: 8 },
  BS: { names: { ja: 'バハマ', en: 'Bahamas', ko: '바하마', zh: '巴哈马' }, flag: '🇧🇸', region: '🗽 中南米', lat: 25.0343, lon: -77.3963, zoom: 7 },
  PR: { names: { ja: 'プエルトリコ', en: 'Puerto Rico', ko: '푸에르토리코', zh: '波多黎各' }, flag: '🇵🇷', region: '🗽 中南米', lat: 18.2208, lon: -66.5901, zoom: 9 },
  BZ: { names: { ja: 'ベリーズ', en: 'Belize', ko: '벨리즈', zh: '伯利兹' }, flag: '🇧🇿', region: '🗽 中南米', lat: 17.1899, lon: -88.4976, zoom: 8 },
  TT: { names: { ja: 'トリニダード・トバゴ', en: 'Trinidad and Tobago', ko: '트리니다드 토바고', zh: '特立尼达和多巴哥' }, flag: '🇹🇹', region: '🗽 中南米', lat: 10.6918, lon: -61.2225, zoom: 9 },
  HT: { names: { ja: 'ハイチ', en: 'Haiti', ko: '아이티', zh: '海地' }, flag: '🇭🇹', region: '🗽 中南米', lat: 18.9712, lon: -72.2852, zoom: 8 },
  GY: { names: { ja: 'ガイアナ', en: 'Guyana', ko: '가이아나', zh: '圭亚那' }, flag: '🇬🇾', region: '🗽 中南米', lat: 4.8604, lon: -58.9302, zoom: 6 },
  SR: { names: { ja: 'スリナム', en: 'Suriname', ko: '수리남', zh: '苏里南' }, flag: '🇸🇷', region: '🗽 中南米', lat: 3.9193, lon: -56.0278, zoom: 7 },
  AG: { names: { ja: 'アンティグア・バーブーダ', en: 'Antigua and Barbuda', ko: '앤티가 바부다', zh: '安提瓜和巴布达' }, flag: '🇦🇬', region: '🗽 中南米', lat: 17.0608, lon: -61.7964, zoom: 9 },
  BB: { names: { ja: 'バルバドス', en: 'Barbados', ko: '바베이도스', zh: '巴巴多斯' }, flag: '🇧🇧', region: '🗽 中南米', lat: 13.1939, lon: -59.5432, zoom: 11 },
  DM: { names: { ja: 'ドミニカ国', en: 'Dominica', ko: '도미니카 연방', zh: '多米尼克' }, flag: '🇩🇲', region: '🗽 中南米', lat: 15.4150, lon: -61.3710, zoom: 10 },
  GD: { names: { ja: 'グレナダ', en: 'Grenada', ko: '그레나다', zh: '格林纳达' }, flag: '🇬🇩', region: '🗽 中南米', lat: 12.1165, lon: -61.6790, zoom: 10 },
  KN: { names: { ja: 'セントクリストファー・ネイビス', en: 'Saint Kitts and Nevis', ko: '세인트키츠 네비스', zh: '圣基茨和尼维斯' }, flag: '🇰🇳', region: '🗽 中南米', lat: 17.3578, lon: -62.7829, zoom: 10 },
  LC: { names: { ja: 'セントルシア', en: 'Saint Lucia', ko: '세인트루시아', zh: '圣卢西亚' }, flag: '🇱🇨', region: '🗽 中南米', lat: 13.9094, lon: -60.9789, zoom: 10 },
  VC: { names: { ja: 'セントビンセントおよびグレナディーン諸島', en: 'Saint Vincent and the Grenadines', ko: '세인트빈센트 그레나딘', zh: '圣文森特和格林纳丁斯' }, flag: '🇻🇨', region: '🗽 中南米', lat: 12.9843, lon: -61.2872, zoom: 10 },
  AU: { names: { ja: 'オーストラリア', en: 'Australia', ko: '호주', zh: '澳大利亚' }, flag: '🇦🇺', region: '🦘 オセアニア', lat: -25.2744, lon: 133.7751, zoom: 4 },
  NZ: { names: { ja: 'ニュージーランド', en: 'New Zealand', ko: '뉴질랜드', zh: '新西兰' }, flag: '🇳🇿', region: '🦘 オセアニア', lat: -40.9006, lon: 174.8860, zoom: 5 },
  FJ: { names: { ja: 'フィジー', en: 'Fiji', ko: '피지', zh: '斐济' }, flag: '🇫🇯', region: '🦘 オセアニア', lat: -17.7134, lon: 178.0650, zoom: 8 },
  PG: { names: { ja: 'パプアニューギニア', en: 'Papua New Guinea', ko: '파푸아뉴기니', zh: '巴布亚新几内亚' }, flag: '🇵🇬', region: '🦘 オセアニア', lat: -6.3149, lon: 143.9555, zoom: 6 },
  VU: { names: { ja: 'ヴァヌアツ', en: 'Vanuatu', ko: '바누아투', zh: '瓦努阿图' }, flag: '🇻🇺', region: '🦘 オセアニア', lat: -15.3767, lon: 166.9592, zoom: 7 },
  WS: { names: { ja: 'サモア', en: 'Samoa', ko: '사모아', zh: '萨摩亚' }, flag: '🇼🇸', region: '🦘 オセアニア', lat: -13.7590, lon: -172.1046, zoom: 9 },
  GU: { names: { ja: 'グアム', en: 'Guam', ko: '괌', zh: '关岛' }, flag: '🇬🇺', region: '🦘 オセアニア', lat: 13.4443, lon: 144.7937, zoom: 10 },
  NC: { names: { ja: 'ニューカレドニア', en: 'New Caledonia', ko: '누벨칼레도니', zh: '新喀里多尼亚' }, flag: '🇳🇨', region: '🦘 オセアニア', lat: -20.9043, lon: 165.6180, zoom: 7 },
  PF: { names: { ja: 'タヒチ / フランス領ポリネシア', en: 'French Polynesia', ko: '프랑스령 폴리네시아', zh: '法属波利尼西亚' }, flag: '🇵🇫', region: '🦘 オセアニア', lat: -17.6797, lon: -149.4068, zoom: 7 },
  SB: { names: { ja: 'ソロモン諸島', en: 'Solomon Islands', ko: '솔로몬 제도', zh: '所罗门群岛' }, flag: '🇸🇧', region: '🦘 オセアニア', lat: -9.6457, lon: 160.1562, zoom: 7 },
  TO: { names: { ja: 'トンガ', en: 'Tonga', ko: '통가', zh: '汤加' }, flag: '🇹🇴', region: '🦘 オセアニア', lat: -21.1789, lon: -175.1982, zoom: 9 },
  KI: { names: { ja: 'キリバス', en: 'Kiribati', ko: '키리바시', zh: '基里巴斯' }, flag: '🇰🇮', region: '🦘 オセアニア', lat: -3.3704, lon: -168.7340, zoom: 7 },
  FM: { names: { ja: 'ミクロネシア連邦', en: 'Micronesia', ko: '미크로네시아', zh: '密克罗尼西亚' }, flag: '🇫🇲', region: '🦘 オセアニア', lat: 7.4256, lon: 150.5508, zoom: 8 },
  MH: { names: { ja: 'マーシャル諸島', en: 'Marshall Islands', ko: '마셜 제도', zh: '马绍尔群岛' }, flag: '🇲🇭', region: '🦘 オセアニア', lat: 7.1315, lon: 171.1845, zoom: 8 },
  NR: { names: { ja: 'ナウル', en: 'Nauru', ko: '나우루', zh: '瑙鲁' }, flag: '🇳🇷', region: '🦘 オセアニア', lat: -0.5228, lon: 166.9315, zoom: 13 },
  PW: { names: { ja: 'パラオ', en: 'Palau', ko: '팔라우', zh: '帕劳' }, flag: '🇵🇼', region: '🦘 オセアニア', lat: 7.5150, lon: 134.5825, zoom: 9 },
  TV: { names: { ja: 'ツバル', en: 'Tuvalu', ko: '투발루', zh: '图瓦卢' }, flag: '🇹🇻', region: '🦘 オセアニア', lat: -7.1095, lon: 177.6493, zoom: 11 },
  ZA: { names: { ja: '南アフリカ', en: 'South Africa', ko: '남아프리카', zh: '南非' }, flag: '🇿🇦', region: '🦁 アフリカ', lat: -30.5595, lon: 22.9375, zoom: 5 },
  EG: { names: { ja: 'エジプト', en: 'Egypt', ko: '이집트', zh: '埃及' }, flag: '🇪🇬', region: '🦁 アフリカ', lat: 26.8206, lon: 30.8025, zoom: 6 },
  MA: { names: { ja: 'モロッコ', en: 'Morocco', ko: '모로코', zh: '摩洛哥' }, flag: '🇲🇦', region: '🦁 アフリカ', lat: 31.7917, lon: -7.0926, zoom: 6 },
  TN: { names: { ja: 'チュニジア', en: 'Tunisia', ko: '튀니지', zh: '突尼斯' }, flag: '🇹🇳', region: '🦁 アフリカ', lat: 33.8869, lon: 9.5375, zoom: 6 },
  KE: { names: { ja: 'ケニア', en: 'Kenya', ko: '케냐', zh: '肯尼亚' }, flag: '🇰🇪', region: '🦁 アフリカ', lat: -0.0236, lon: 37.9062, zoom: 6 },
  TZ: { names: { ja: 'タンザニア', en: 'Tanzania', ko: '탄자니아', zh: '坦桑尼亚' }, flag: '🇹🇿', region: '🦁 アフリカ', lat: -6.3690, lon: 34.8888, zoom: 6 },
  MU: { names: { ja: 'モーリシャス', en: 'Mauritius', ko: '모리셔스', zh: '毛里求斯' }, flag: '🇲🇺', region: '🦁 アフリカ', lat: -20.3484, lon: 57.5522, zoom: 9 },
  SC: { names: { ja: 'セーシェル', en: 'Seychelles', ko: '세이셸', zh: '塞舌尔' }, flag: '🇸🇨', region: '🦁 アフリカ', lat: -4.6796, lon: 55.4920, zoom: 10 },
  GH: { names: { ja: 'ガーナ', en: 'Ghana', ko: '가나', zh: '加纳' }, flag: '🇬🇭', region: '🦁 アフリカ', lat: 7.9465, lon: -1.0232, zoom: 7 },
  NG: { names: { ja: 'ナイジェリア', en: 'Nigeria', ko: '나이지리아', zh: '尼日利亚' }, flag: '🇳🇬', region: '🦁 アフリカ', lat: 9.0820, lon: 8.6753, zoom: 6 },
  ET: { names: { ja: 'エチオピア', en: 'Ethiopia', ko: '에티오피아', zh: '埃塞俄比亚' }, flag: '🇪🇹', region: '🦁 アフリカ', lat: 9.1450, lon: 40.4897, zoom: 6 },
  SN: { names: { ja: 'セネガル', en: 'Senegal', ko: '세네갈', zh: '塞内加尔' }, flag: '🇸🇳', region: '🦁 アフリカ', lat: 14.4974, lon: -14.4524, zoom: 7 },
  MG: { names: { ja: 'マダガスカル', en: 'Madagascar', ko: '마다가스카르', zh: '马达加斯加' }, flag: '🇲🇬', region: '🦁 アフリカ', lat: -18.7669, lon: 46.8691, zoom: 6 },
  RW: { names: { ja: 'ルワンダ', en: 'Rwanda', ko: '르완다', zh: '卢旺达' }, flag: '🇷🇼', region: '🦁 アフリカ', lat: -1.9403, lon: 29.8739, zoom: 8 },
  UG: { names: { ja: 'ウガンダ', en: 'Uganda', ko: '우간다', zh: '乌干达' }, flag: '🇺🇬', region: '🦁 アフリカ', lat: 1.3733, lon: 32.2903, zoom: 7 },
  ZM: { names: { ja: 'ザンビア', en: 'Zambia', ko: '잠비아', zh: '赞比亚' }, flag: '🇿🇲', region: '🦁 アフリカ', lat: -13.1339, lon: 27.8493, zoom: 6 },
  ZW: { names: { ja: 'ジンバブエ', en: 'Zimbabwe', ko: '짐바브웨', zh: '津巴布韦' }, flag: '🇿🇼', region: '🦁 アフリカ', lat: -19.0154, lon: 29.1549, zoom: 6 },
  BW: { names: { ja: 'ボツワナ', en: 'Botswana', ko: '보츠와나', zh: '博茨瓦纳' }, flag: '🇧🇼', region: '🦁 アフリカ', lat: -22.3285, lon: 24.6849, zoom: 6 },
  NA: { names: { ja: 'ナミビア', en: 'Namibia', ko: '나미비아', zh: '纳米比亚' }, flag: '🇳🇦', region: '🦁 アフリカ', lat: -22.9576, lon: 18.4904, zoom: 6 },
  DZ: { names: { ja: 'アルジェリア', en: 'Algeria', ko: '알제리', zh: '阿尔及利亚' }, flag: '🇩🇿', region: '🦁 アフリカ', lat: 28.0339, lon: 1.6596, zoom: 5 },
  AO: { names: { ja: 'アンゴラ', en: 'Angola', ko: '앙골라', zh: '安哥拉' }, flag: '🇦🇴', region: '🦁 アフリカ', lat: -11.2027, lon: 17.8739, zoom: 5 },
  CM: { names: { ja: 'カメルーン', en: 'Cameroon', ko: '카메룬', zh: '喀麦隆' }, flag: '🇨🇲', region: '🦁 アフリカ', lat: 3.8480, lon: 11.5021, zoom: 6 },
  CI: { names: { ja: 'コートジボワール', en: 'Ivory Coast', ko: '코트디부아르', zh: '科特迪瓦' }, flag: '🇨🇮', region: '🦁 アフリカ', lat: 7.5400, lon: -5.5471, zoom: 6 },
  MZ: { names: { ja: 'モザンビーク', en: 'Mozambique', ko: '모잠비크', zh: '莫桑比克' }, flag: '🇲🇿', region: '🦁 アフリカ', lat: -18.6657, lon: 35.5296, zoom: 5 },
  SD: { names: { ja: 'スーダン', en: 'Sudan', ko: '수단', zh: '苏丹' }, flag: '🇸🇩', region: '🦁 アフリカ', lat: 12.8628, lon: 30.2176, zoom: 5 },
  LY: { names: { ja: 'リビア', en: 'Libya', ko: '리비아', zh: '利比亚' }, flag: '🇱🇾', region: '🦁 アフリカ', lat: 26.3351, lon: 17.2283, zoom: 5 },
  ML: { names: { ja: 'マリ', en: 'Mali', ko: '말리', zh: '马里' }, flag: '🇲🇱', region: '🦁 アフリカ', lat: 17.5707, lon: -3.9962, zoom: 5 },
  NE: { names: { ja: 'ニジェール', en: 'Niger', ko: '니제르', zh: '尼日尔' }, flag: '🇳🇪', region: '🦁 アフリカ', lat: 17.6078, lon: 8.0817, zoom: 5 },
  SO: { names: { ja: 'ソマリア', en: 'Somalia', ko: '소말리아', zh: '索马里' }, flag: '🇸🇴', region: '🦁 アフリカ', lat: 5.1521, lon: 46.1996, zoom: 6 },
  BJ: { names: { ja: 'ベナン', en: 'Benin', ko: '베닌', zh: '贝宁' }, flag: '🇧🇯', region: '🦁 アフリカ', lat: 9.3077, lon: 2.3158, zoom: 7 },
  BF: { names: { ja: 'ブルキナファソ', en: 'Burkina Faso', ko: '부르키나파소', zh: '布基纳法索' }, flag: '🇧🇫', region: '🦁 アフリカ', lat: 12.2383, lon: -1.5616, zoom: 6 },
  BI: { names: { ja: 'ブルンジ', en: 'Burundi', ko: '부룬디', zh: '布隆迪' }, flag: '🇧🇮', region: '🦁 アフリカ', lat: -3.3731, lon: 29.9189, zoom: 8 },
  CV: { names: { ja: 'カーボベルデ', en: 'Cape Verde', ko: '카보베르데', zh: '佛得角' }, flag: '🇨🇻', region: '🦁 アフリカ', lat: 16.5388, lon: -23.0418, zoom: 8 },
  CF: { names: { ja: '中央アフリカ共和国', en: 'Central African Republic', ko: '중앙아프리카 공화국', zh: '中非共和国' }, flag: '🇨🇫', region: '🦁 アフリカ', lat: 6.6111, lon: 20.9394, zoom: 6 },
  TD: { names: { ja: 'チャド', en: 'Chad', ko: '차드', zh: '乍得' }, flag: '🇹🇩', region: '🦁 アフリカ', lat: 15.4542, lon: 18.7322, zoom: 5 },
  KM: { names: { ja: 'コモロ', en: 'Comoros', ko: '코모로', zh: '科摩罗' }, flag: '🇰🇲', region: '🦁 アフリカ', lat: -11.8750, lon: 43.8722, zoom: 9 },
  CG: { names: { ja: 'コンゴ共和国', en: 'Republic of the Congo', ko: '콩고공화국', zh: '刚果共和国' }, flag: '🇨🇬', region: '🦁 アフリカ', lat: -0.2280, lon: 15.8277, zoom: 6 },
  CD: { names: { ja: 'コンゴ民主共和国', en: 'Democratic Republic of the Congo', ko: '콩고민주공화국', zh: '刚果民主共和国' }, flag: '🇨🇩', region: '🦁 アフリカ', lat: -4.0383, lon: 21.7587, zoom: 5 },
  DJ: { names: { ja: 'ジブチ', en: 'Djibouti', ko: '지부티', zh: '吉布提' }, flag: '🇩🇯', region: '🦁 アフリカ', lat: 11.8251, lon: 42.5903, zoom: 8 },
  GQ: { names: { ja: '赤道ギニア', en: 'Equatorial Guinea', ko: '적도 기니', zh: '赤道几内亚' }, flag: '🇬🇶', region: '🦁 アフリカ', lat: 1.6508, lon: 10.2679, zoom: 8 },
  ER: { names: { ja: 'エリトリア', en: 'Eritrea', ko: '에리트레아', zh: '厄立特里亚' }, flag: '🇪🇷', region: '🦁 アフリカ', lat: 15.1794, lon: 39.7823, zoom: 7 },
  GA: { names: { ja: 'ガボン', en: 'Gabon', ko: '가봉', zh: '加蓬' }, flag: '🇬🇦', region: '🦁 アフリカ', lat: -0.8037, lon: 11.6094, zoom: 6 },
  GM: { names: { ja: 'ガンビア', en: 'Gambia', ko: '감비아', zh: '冈比亚' }, flag: '🇬🇲', region: '🦁 アフリカ', lat: 13.4432, lon: -15.3101, zoom: 8 },
  GN: { names: { ja: 'ギニア', en: 'Guinea', ko: '기니', zh: '几内亚' }, flag: '🇬🇳', region: '🦁 アフリカ', lat: 9.9456, lon: -9.6966, zoom: 7 },
  GW: { names: { ja: 'ギニアビサウ', en: 'Guinea-Bissau', ko: '기니비사우', zh: '几内亚比绍' }, flag: '🇬🇼', region: '🦁 アフリカ', lat: 11.8037, lon: -15.1804, zoom: 8 },
  LS: { names: { ja: 'レソト', en: 'Lesotho', ko: '레소토', zh: '莱索托' }, flag: '🇱🇸', region: '🦁 アフリカ', lat: -29.6100, lon: 28.2336, zoom: 8 },
  LR: { names: { ja: 'リベリア', en: 'Liberia', ko: '라이베리아', zh: '利比里亚' }, flag: '🇱🇷', region: '🦁 アフリカ', lat: 6.4281, lon: -9.4295, zoom: 7 },
  MW: { names: { ja: 'マラウイ', en: 'Malawi', ko: '말라위', zh: '马拉维' }, flag: '🇲🇼', region: '🦁 アフリカ', lat: -13.2543, lon: 34.3015, zoom: 6 },
  MR: { names: { ja: 'モーリタニア', en: 'Mauritania', ko: '모리타니', zh: '毛里塔尼亚' }, flag: '🇲🇷', region: '🦁 アフリカ', lat: 21.0079, lon: -10.9408, zoom: 5 },
  ST: { names: { ja: 'サントメ・プリンシペ', en: 'Sao Tome and Principe', ko: '상투메 프린시페', zh: '圣多美和普林西比' }, flag: '🇸🇹', region: '🦁 アフリカ', lat: 0.1864, lon: 6.6131, zoom: 9 },
  SL: { names: { ja: 'シエラレオネ', en: 'Sierra Leone', ko: '시에라리온', zh: '塞拉利昂' }, flag: '🇸🇱', region: '🦁 アフリカ', lat: 8.4606, lon: -11.7799, zoom: 7 },
  SS: { names: { ja: '南スーダン', en: 'South Sudan', ko: '남수단', zh: '南苏丹' }, flag: '🇸🇸', region: '🦁 アフリカ', lat: 6.8770, lon: 31.3070, zoom: 6 },
  TG: { names: { ja: 'トーゴ', en: 'Togo', ko: '토고', zh: '多哥' }, flag: '🇹🇬', region: '🦁 アフリカ', lat: 8.6195, lon: 0.8248, zoom: 7 }
};

const INITIAL_SPOTS: Spot[] = [
  {
    id: 'spot-tokyo-1',
    userId: 'user-official',
    userName: 'wap 公式',
    userAvatar: '',
    isOfficial: true,
    isFeatured: true,
    viewsCount: 1250,
    savedCount: 430,
    title: '渋谷スクランブル交差点＆SHIBUYA SKY',
    description: 'wap公式がおすすめする東京の代表的スポット✨ #東京 #公式スポット #イルミネーション',
    fileName: 'shibuya.jpg',
    fileUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=1200&auto=format&fit=crop',
    thumbUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=300&h=300&auto=format&fit=crop',
    fileType: 'image',
    mediaList: [
      { fileUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=1200&auto=format&fit=crop', thumbUrl: 'https://images.unsplash.com/photo-1542051841857-5f90071e7989?w=300&h=300&auto=format&fit=crop', fileType: 'image', fileName: 'shibuya.jpg', createdAt: '2026/08/12' }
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

function generateVideoThumbnail(file: File): Promise<string> {
  return new Promise((resolve) => {
    try {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.src = URL.createObjectURL(file);
      video.muted = true;
      video.playsInline = true;
      video.currentTime = 0.5;

      video.onloadeddata = () => {
        setTimeout(() => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 240;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL('image/jpeg', 0.9));
            } else {
              resolve('');
            }
          } catch {
            resolve('');
          }
        }, 200);
      };
      video.onerror = () => resolve('');
    } catch {
      resolve('');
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
// 2. タイムライン動画専用プレイヤー（画面内のみ再生＆ミュート切替対応）
// ==========================================
const TimelineAutoVideo = ({
  src,
  isMuted,
  onToggleMute,
}: {
  src: string;
  isMuted: boolean;
  onToggleMute: () => void;
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            vid.play().catch(() => {});
          } else {
            vid.pause();
          }
        });
      },
      { threshold: [0.25, 0.6, 0.9] }
    );

    observer.observe(vid);
    return () => {
      observer.disconnect();
      vid.pause();
    };
  }, [src]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <video
        ref={videoRef}
        src={src}
        loop
        muted={isMuted}
        playsInline
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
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
          top: '60px',
          right: '16px',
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
  onMoveEnd,
  onSelectSpot,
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
  onMoveEnd: (center: [number, number], zoom: number) => void;
  onSelectSpot: (s: Spot) => void;
  onDoubleTap: (lat: number, lon: number) => void;
}) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const tileLayerRef = useRef<any>(null);
  const labelLayerRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);
  const leafletLibRef = useRef<any>(null);
  const thumbCacheRef = useRef<Record<string, string>>({});
  const onMoveEndRef = useRef(onMoveEnd);
  const onSelectSpotRef = useRef(onSelectSpot);
  const onDoubleTapRef = useRef(onDoubleTap);

  onMoveEndRef.current = onMoveEnd;
  onSelectSpotRef.current = onSelectSpot;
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
      const url = resolveMediaSrc(spot.thumbUrl, spot.fileUrl);
      if (!url || thumbCacheRef.current[url]) return;

      const img = new Image();
      img.crossOrigin = 'anonymous';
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
        setThumbCache((prev) => (prev[url] ? prev : { ...prev, [url]: url }));
      };
      img.src = url;
    });
  }, [spots]);

  useEffect(() => {
    if (typeof window === 'undefined' || !mapRef.current) return;

    let isCancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let rafId: number | null = null;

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
        }
      }, 80);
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
    const precision = activeZoom < 6 ? 1 : activeZoom < 9 ? 2 : 3;

    const locationMap = new Map<string, Spot[]>();
    spots.forEach((spot) => {
      const key = `${spot.lat.toFixed(precision)},${spot.lon.toFixed(precision)}`;
      if (!locationMap.has(key)) locationMap.set(key, []);
      locationMap.get(key)!.push(spot);
    });

    locationMap.forEach((groupSpots) => {
      const spot = groupSpots[0];
      const count = groupSpots.length;
      const rawUrl = resolveMediaSrc(spot.thumbUrl, spot.fileUrl);
      const imgUrl = escapeHtmlAttr(thumbCache[rawUrl] || rawUrl);
      const safeTitle = escapeHtmlAttr(spot.title || '');

      const badgeSvg =
        count > 1
          ? `
<circle cx="37" cy="10" r="9.5" fill="#ef4444" stroke="#ffffff" stroke-width="2" />
<text x="37" y="13.8" fill="#ffffff" font-size="10.5" font-weight="bold" text-anchor="middle">+${count}</text>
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

      const marker = L.marker([spot.lat, spot.lon], { icon });
      marker.on('click', () => {
        onSelectSpotRef.current(spot);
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

// ==========================================
// 4. メインコンポーネント
// ==========================================
export default function WapApp() {
  const [isClient, setIsClient] = useState<boolean>(false);
  const [isOnboarding, setIsOnboarding] = useState<boolean>(true);
  const [onboardingStep, setOnboardingStep] = useState<1 | 2 | 3 | 4>(1);

  const [currentUserId, setCurrentUserId] = useState<string>('me');

  const [userLangCode, setUserLangCode] = useState<string>('ja');
  const [userCountry, setUserCountry] = useState<string>('JP');
  const [countrySearchQuery, setCountrySearchQuery] = useState<string>('');

  const [userName, setUserName] = useState<string>(() => `traveler_${Math.floor(1000 + Math.random() * 9000)}`);
  const [userBio, setUserBio] = useState<string>('世界中を旅して記録中 🌏✈️');
  const [userAvatar, setUserAvatar] = useState<string>('');

  const [eulaChecked, setEulaChecked] = useState<boolean>(false);
  const [hasScrolledToBottom, setHasScrolledToBottom] = useState<boolean>(false);

  const [currentTab, setCurrentTab] = useState<TabType>('map');
  const [selectedCategories, setSelectedCategories] = useState<ViewCategory[]>(['view', 'gourmet', 'rain', 'cafe', 'onsen', 'shopping']);
  const [filterPetOk, setFilterPetOk] = useState<boolean>(false);
  const [filterParkingOk, setFilterParkingOk] = useState<boolean>(false);
  const [matchBaseMapSeason, setMatchBaseMapSeason] = useState<boolean>(false);
  const [isModeSelectScreenOpen, setIsModeSelectScreenOpen] = useState<boolean>(false);
  const [mapTheme, setMapTheme] = useState<MapThemeType>('light');
  const [displayScope, setDisplayScope] = useState<DisplayScope>('world');
  const [mapSearchKeyword, setMapSearchKeyword] = useState<string>('');
  const [timelineSearchKeyword, setTimelineSearchKeyword] = useState<string>('');
  const [isSearchingLocation, setIsSearchingLocation] = useState<boolean>(false);
  const [mapSearchSuggestions, setMapSearchSuggestions] = useState<PlaceSuggestion[]>([]);

  // タイムライン動画ミュート切替ステート
  const [isTimelineMuted, setIsTimelineMuted] = useState<boolean>(true);

  const nowDateObj = useMemo(() => new Date(), []);
  const currentActualYear = nowDateObj.getFullYear();
  const currentActualMonth = nowDateObj.getMonth() + 1;
  const currentCountrySeason = useMemo(
    () => getSeasonFromMonth(currentActualMonth, userCountry),
    [currentActualMonth, userCountry]
  );
  const [showOtherSeasons, setShowOtherSeasons] = useState<boolean>(false);
  const [activeFilterSeason, setActiveFilterSeason] = useState<SeasonKey>(currentCountrySeason);
  const [selectedSeasonalTagLabels, setSelectedSeasonalTagLabels] = useState<string[]>([]);

  useEffect(() => {
    setActiveFilterSeason(currentCountrySeason);
  }, [currentCountrySeason]);

  const availableFilterSeasonTags = useMemo(() => {
    const targetSeason = showOtherSeasons ? activeFilterSeason : currentCountrySeason;
    return getTagsForCountryAndSeason(userCountry, targetSeason);
  }, [userCountry, showOtherSeasons, activeFilterSeason, currentCountrySeason]);

  const [postSeasonKey, setPostSeasonKey] = useState<SeasonKey>(currentCountrySeason);
  const [postShowAllSeasons, setPostShowAllSeasons] = useState<boolean>(false);
  const [selectedPostSeasonalTags, setSelectedPostSeasonalTags] = useState<string[]>([]);

  useEffect(() => {
    setPostSeasonKey(currentCountrySeason);
  }, [currentCountrySeason]);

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

  // 機種変更・削除時のデータ引き継ぎモーダル
  const [isTransferModalOpen, setIsTransferModalOpen] = useState<boolean>(false);
  const [backupCodeText, setBackupCodeText] = useState<string>('');
  const [restoreCodeInput, setRestoreCodeInput] = useState<string>('');

  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [networkErrorNotice, setNetworkErrorNotice] = useState<string | null>(null);
  const [isRetryingNetwork, setIsRetryingNetwork] = useState<boolean>(false);

  const [isLocationGuideOpen, setIsLocationGuideOpen] = useState<boolean>(false);

  const [isMyQrOpen, setIsMyQrOpen] = useState<boolean>(false);
  const [isScanQrOpen, setIsScanQrOpen] = useState<boolean>(false);
  const [scannerError, setScannerError] = useState<string>('');
  const [manualFriendIdInput, setManualFriendIdInput] = useState<string>('');

  const [selectedFriend, setSelectedFriend] = useState<FriendUser | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const [calendarYear, setCalendarYear] = useState<number>(currentActualYear);
  const [calendarMonth, setCalendarMonth] = useState<number>(currentActualMonth);

  const isViewingPastMonth = useMemo(() => {
    if (calendarYear < currentActualYear) return true;
    if (calendarYear === currentActualYear && calendarMonth < currentActualMonth) return true;
    return false;
  }, [calendarYear, calendarMonth, currentActualYear, currentActualMonth]);

  const [isMultiPostsModalOpen, setIsMultiPostsModalOpen] = useState<boolean>(false);
  const [multiPostsList, setMultiPostsList] = useState<Spot[]>([]);
  const [multiPostSearchKeyword, setMultiPostSearchKeyword] = useState<string>('');
  const [multiPostSortType, setMultiPostSortType] = useState<MultiPostSortType>('newest');

  const [replyTargetUser, setReplyTargetUser] = useState<string | null>(null);
  const [openCommentsForSpot, setOpenCommentsForSpot] = useState<Record<string, boolean>>({});

  // 通報モーダル（投稿 & 個別コメント共用）
  const [reportTargetInfo, setReportTargetInfo] = useState<{
    spotId: string;
    commentId?: string;
    targetTitle: string;
    targetUserName: string;
  } | null>(null);
  const [selectedReportReason, setSelectedReportReason] = useState<ReportReasonId>('spam_scam');
  const [reportDetailNote, setReportDetailNote] = useState<string>('');

  // 自分の投稿編集モーダル用ステート
  const [editingSpot, setEditingSpot] = useState<Spot | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editDescription, setEditDescription] = useState<string>('');
  const [editCategory, setEditCategory] = useState<ViewCategory>('view');
  const [editHasParking, setEditHasParking] = useState<boolean>(false);
  const [editIsPetFriendly, setEditIsPetFriendly] = useState<boolean>(false);
  const [editSeasonalTags, setEditSeasonalTags] = useState<string[]>([]);

  // ユーザーの現在地GPS座標（未取得時はマップ中心を基準に距離算出）
  const [userGpsCoords, setUserGpsCoords] = useState<[number, number] | null>(null);

  const lastPostTimestampRef = useRef<number>(0);
  const lastCommentTimestampRef = useRef<number>(0);
  const lastCommentTextRef = useRef<string>('');

  const scannerRef = useRef<HTMLDivElement>(null);
  const html5QrCodeRef = useRef<any>(null);

  const currentConfig = COUNTRIES[userCountry] || COUNTRIES.JP;
  const dict = useMemo(() => {
    return DICTIONARIES[userLangCode] || DICTIONARIES.ja;
  }, [userLangCode]);

  const t = (key: string) => dict[key] || DICTIONARIES.ja[key] || key;

  const [currentMapCenter, setCurrentMapCenter] = useState<[number, number]>([currentConfig.lat, currentConfig.lon]);
  const [currentMapZoom, setCurrentMapZoom] = useState<number>(currentConfig.zoom);

  const [targetCenter, setTargetCenter] = useState<[number, number] | null>(null);
  const [targetZoom, setTargetZoom] = useState<number | null>(null);

  const [likedSpotIds, setLikedSpotIds] = useState<string[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);
  const [reportedSpotIds, setReportedSpotIds] = useState<string[]>([]);
  const [reportedCommentIds, setReportedCommentIds] = useState<string[]>([]);

  const [spots, setSpots] = useState<Spot[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('wap_local_spots_v13');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {}
    }
    return INITIAL_SPOTS;
  });

  const [friendsList, setFriendsList] = useState<FriendUser[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('wap_friends_v13');
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const myOwnerIds = useMemo(() => {
    return new Set<string>(['me', currentUserId]);
  }, [currentUserId]);

  const isMyOwnedSpot = (s: Spot) => {
    return myOwnerIds.has(s.userId);
  };

  const buildBackupPayloadString = (): string => {
    return JSON.stringify(
      {
        app: 'wap',
        version: 1,
        exportedAt: new Date().toISOString(),
        profile: {
          userId: currentUserId,
          userName,
          userBio,
          userAvatar,
          userLangCode,
          userCountry,
          mapTheme,
        },
        spots,
        friendsList,
        likedSpotIds,
        blockedUsers,
      },
      null,
      2
    );
  };

  const handleOpenDataTransferModal = () => {
    setBackupCodeText(buildBackupPayloadString());
    setIsTransferModalOpen(true);
  };

  const handleDownloadBackupJson = () => {
    try {
      const code = buildBackupPayloadString();
      setBackupCodeText(code);
      const blob = new Blob([code], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wap-backup-${userName}-${formatZeroPaddedDate(new Date()).replace(/\//g, '')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('💾 バックアップJSONファイルを保存しました！');
    } catch {
      showWarning('⚠️ ファイル保存に失敗しました。コードをコピーして保存してください。');
    }
  };

  const handleRestoreFromBackupCode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      showWarning('⚠️ 引き継ぎコードを貼り付けるか、ファイルを選択してください。');
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object') {
        showWarning('⚠️ 引き継ぎコードの形式が正しくありません。');
        return;
      }

      if (parsed.profile) {
        if (parsed.profile.userId) {
          setCurrentUserId(String(parsed.profile.userId));
          localStorage.setItem('wap_device_user_id_v1', String(parsed.profile.userId));
        }
        if (parsed.profile.userName) setUserName(String(parsed.profile.userName));
        if (typeof parsed.profile.userBio === 'string') setUserBio(parsed.profile.userBio);
        if (typeof parsed.profile.userAvatar === 'string') setUserAvatar(parsed.profile.userAvatar);
        if (parsed.profile.userLangCode) setUserLangCode(String(parsed.profile.userLangCode));
        if (parsed.profile.userCountry && COUNTRIES[String(parsed.profile.userCountry)]) {
          setUserCountry(String(parsed.profile.userCountry));
        }
        if (parsed.profile.mapTheme) setMapTheme(parsed.profile.mapTheme as MapThemeType);
      }

      if (Array.isArray(parsed.spots) && parsed.spots.length > 0) {
        setSpots(parsed.spots);
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(parsed.spots));
        if (supabase) {
          for (const sp of parsed.spots) {
            try {
              await supabase.from('spots').upsert(spotToSupabaseRow(sp), { onConflict: 'id' });
            } catch {}
          }
        }
      }

      if (Array.isArray(parsed.friendsList)) {
        setFriendsList(parsed.friendsList);
        localStorage.setItem('wap_friends_v13', JSON.stringify(parsed.friendsList));
      }
      if (Array.isArray(parsed.likedSpotIds)) {
        setLikedSpotIds(parsed.likedSpotIds);
      }
      if (Array.isArray(parsed.blockedUsers)) {
        setBlockedUsers(parsed.blockedUsers);
      }

      localStorage.setItem('wap_onboarded_v1', 'true');
      setIsOnboarding(false);
      setIsTransferModalOpen(false);
      setRestoreCodeInput('');
      showToast('✅ データを復元しました！機種変更・再インストール後も引き継がれます。');
    } catch {
      showWarning('⚠️ 引き継ぎコードを読み込めませんでした。コピーしたJSON全体を確認してください。');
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

  useEffect(() => {
    setIsClient(true);
    let storedDeviceUserId = localStorage.getItem('wap_device_user_id_v1');
    if (!storedDeviceUserId) {
      storedDeviceUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      localStorage.setItem('wap_device_user_id_v1', storedDeviceUserId);
    }
    setCurrentUserId(storedDeviceUserId);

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

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('現在オフラインです。電波の良い場所で再試行してください。');
    }

    const handleOnline = () => {
      setIsOffline(false);
      setNetworkErrorNotice(null);
      flushPendingSpotsQueue();
      flushPendingReportsQueue();
    };

    const handleOffline = () => {
      setIsOffline(true);
      setNetworkErrorNotice('現在オフラインです。通信環境を確認して再試行してください。');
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
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const initialPinchDistRef = useRef<number | null>(null);
  const initialScaleRef = useRef<number>(1);

  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState<boolean>(false);
  const [isEulaModalOpen, setIsEulaModalOpen] = useState<boolean>(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [translatedDescriptions, setTranslatedDescriptions] = useState<Record<string, string>>({});

  const exportRef = useRef<HTMLDivElement>(null);
  const profileAvatarInputRef = useRef<HTMLInputElement>(null);
  const onboardingAvatarInputRef = useRef<HTMLInputElement>(null);
  const appendMoreMediaInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const showWarning = (msg: string) => {
    setWarningMessage(msg);
    setTimeout(() => setWarningMessage(null), 5000);
  };

  const getSpotDistanceBadgeText = (spot: Spot): string => {
    const [refLat, refLon] = userGpsCoords || currentMapCenter;
    const km = calculateDistanceKm(refLat, refLon, spot.lat, spot.lon);
    const distStr = formatDistanceLabel(km);
    if (!distStr) return '';
    return userGpsCoords ? `現在地から約${distStr}` : `マップ中心から約${distStr}`;
  };

  const handleAddFriendById = (rawId: string) => {
    const trimmed = rawId.trim().normalize('NFKC');
    if (!trimmed) {
      showWarning('⚠️ フレンドID（ユーザー名）を入力してください。');
      return;
    }
    const spamCheck = checkSpamAndInappropriateContent(trimmed);
    if (spamCheck.isViolating) {
      showWarning(spamCheck.reason);
      return;
    }
    if (trimmed.toLowerCase() === userName.trim().normalize('NFKC').toLowerCase()) {
      showWarning('⚠️ 自分自身のIDは追加できません。');
      return;
    }
    if (friendsList.some((f) => f.name.trim().normalize('NFKC').toLowerCase() === trimmed.toLowerCase())) {
      showToast(`ℹ️ ${trimmed}さんは既にフレンドです`);
      setManualFriendIdInput('');
      return;
    }
    setFriendsList((prev) => [
      ...prev,
      {
        id: 'f-' + Date.now(),
        name: trimmed,
        avatar: '',
        bio: 'ID検索で追加したフレンド',
        postsCount: 1,
      },
    ]);
    setManualFriendIdInput('');
    setIsScanQrOpen(false);
    showToast(`🎉 ${trimmed}さんとフレンドになりました！🤝`);
  };

  const handleSaveProfileWithValidation = (closeModalOnSuccess: boolean): boolean => {
    const checkBio = checkSpamAndInappropriateContent(userBio);
    if (checkBio.isViolating) {
      showWarning(checkBio.reason);
      return false;
    }

    const nameValidation = validateUniqueUserName(userName, spots, friendsList, myOwnerIds);
    if (!nameValidation.ok) {
      showWarning(nameValidation.reason);
      return false;
    }

    setUserName(nameValidation.normalizedName);
    if (closeModalOnSuccess) {
      setIsEditProfileOpen(false);
      showToast('✨ プロフィールを更新しました！');
    }
    return true;
  };

  const isSpotVisibleForUser = (s: Spot) => {
    if (blockedUsers.includes(s.userId) || blockedUsers.includes(s.userName)) return false;
    if (reportedSpotIds.includes(s.id)) return false;
    if ((s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD) return false;
    return true;
  };

  const isCommentVisibleForUser = (c: CommentItem) => {
    if (reportedCommentIds.includes(c.id)) return false;
    if (c.userId && blockedUsers.includes(c.userId)) return false;
    if (c.userName && blockedUsers.includes(c.userName)) return false;
    return true;
  };

  const resetPreviewToSafeCenter = () => {
    setPreviewScale(1);
    setPreviewOffset({ x: 0, y: 0 });
  };

  const applySafePreviewMove = (nextScale: number, rawOffset: { x: number; y: number }) => {
    const rect = previewBoxRef.current?.getBoundingClientRect();
    const w = rect?.width || 360;
    const h = rect?.height || 180;
    const clamped = clampPreviewTransform(nextScale, rawOffset, w, h);
    setPreviewScale(clamped.scale);
    setPreviewOffset(clamped.offset);
  };

  const handleStepCalendarMonth = (delta: number) => {
    const targetDate = new Date(calendarYear, calendarMonth - 1 + delta, 1);
    setCalendarYear(targetDate.getFullYear());
    setCalendarMonth(targetDate.getMonth() + 1);
  };

  const sortedAndFilteredMultiPosts = useMemo(() => {
    const kw = multiPostSearchKeyword.trim().toLowerCase();

    const baseSorted = [...multiPostsList]
      .filter((s) => isSpotVisibleForUser(s))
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
  }, [multiPostsList, multiPostSearchKeyword, multiPostSortType, blockedUsers, reportedSpotIds]);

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

  const fetchSpots = async () => {
    if (!supabase) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('現在オフラインです。電波の良い場所で再試行してください。');
      return;
    }
    try {
      await flushPendingSpotsQueue();
      await flushPendingReportsQueue();
      const fetchPromise = supabase.from('spots').select('*').order('created_at', { ascending: false });
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000));
      const res: any = await Promise.race([fetchPromise, timeoutPromise]);

      if (res && !res.error && Array.isArray(res.data)) {
        setIsOffline(false);
        setNetworkErrorNotice(null);
        const dbSpots: Spot[] = res.data.map((d: any) => ({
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
          cityName: d.city_name || '日本',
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
        }));

        if (dbSpots.length > 0) {
          setSpots((prev) => {
            const map = new Map<string, Spot>();
            prev.forEach((s) => map.set(s.id, s));
            dbSpots.forEach((s) => {
              map.set(s.id, s);
            });
            return Array.from(map.values());
          });
        }
      }
    } catch (err) {
      console.log('Supabase sync fallback used:', err);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOffline(true);
        setNetworkErrorNotice('現在オフラインです。通信環境を確認して再試行してください。');
      } else {
        setNetworkErrorNotice('通信が不安定です。ローカルデータを表示中ですが、再試行できます。');
      }
    }
  };

  const handleRetryNetwork = async () => {
    setIsRetryingNetwork(true);
    const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
    setIsOffline(!onlineNow);
    await fetchSpots();
    if (mapSearchKeyword.trim() && !mapSearchKeyword.startsWith('#')) {
      try {
        const data = await searchPlacesByQuery(mapSearchKeyword);
        setMapSearchSuggestions(data);
        setNetworkErrorNotice(null);
      } catch {
        setNetworkErrorNotice('検索通信に失敗しました。電波の良い場所で再試行してください。');
      }
    } else if (onlineNow) {
      setNetworkErrorNotice(null);
      showToast('✅ 通信状態を確認しました');
    } else {
      setNetworkErrorNotice('まだオフライン状態です。電波やWi-Fiを確認してください。');
    }
    setIsRetryingNetwork(false);
  };

  useEffect(() => {
    fetchSpots();
  }, []);

  useEffect(() => {
    if (!isScanQrOpen) {
      if (html5QrCodeRef.current) {
        html5QrCodeRef.current.stop().catch(() => {});
        html5QrCodeRef.current = null;
      }
      return;
    }

    let isMounted = true;
    const loadScanner = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!isMounted) return;

        const scannerId = 'real-qr-reader-container';
        if (scannerRef.current) {
          scannerRef.current.innerHTML = `<div id="${scannerId}" style="width:100%; height:100%;"></div>`;
        }

        const html5QrCode = new Html5Qrcode(scannerId);
        html5QrCodeRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (decodedText) => {
            let friendName = decodedText;
            if (decodedText.startsWith('wap-friend://')) {
              friendName = decodedText.replace('wap-friend://', '');
            }
            setFriendsList(prev => {
              if (prev.some(f => f.name === friendName)) return prev;
              return [...prev, { id: 'f-' + Date.now(), name: friendName, avatar: '', bio: 'QRコードで追加したフレンド', postsCount: 1 }];
            });
            setIsScanQrOpen(false);
            showToast(`🎉 ${friendName}さんとフレンドになりました！🤝`);
            html5QrCode.stop().catch(() => {});
          },
          () => {}
        );
      } catch (err) {
        console.error('Camera scan init error:', err);
        setScannerError('⚠️ カメラのアクセス権が拒否されているか、ブラウザがサポートしていません。下のファイル読み込み・ID手入力をご利用ください。');
      }
    };

    setTimeout(loadScanner, 300);

    return () => {
      isMounted = false;
      if (html5QrCodeRef.current) {
        html5QrCodeRef.current.stop().catch(() => {});
        html5QrCodeRef.current = null;
      }
    };
  }, [isScanQrOpen]);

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
          showToast('⚠️ 最低1つのモードを選択してください');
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
    setMatchBaseMapSeason(false);
    setSelectedSeasonalTagLabels([]);
    setShowOtherSeasons(false);
    setActiveFilterSeason(currentCountrySeason);
    showToast('✓ すべてのピンを表示します');
  };

  const searchPlacesByQuery = async (rawQuery: string): Promise<PlaceSuggestion[]> => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return [];
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setNetworkErrorNotice('オフライン中のため地名検索ができません。再試行してください。');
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
        setNetworkErrorNotice('地名検索の通信に失敗しました。電波の良い場所で再試行してください。');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [mapSearchKeyword, userLangCode]);

  const handleSelectMapSuggestion = (item: PlaceSuggestion) => {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);
    setTargetCenter([lat, lon]);
    setTargetZoom(14);
    setMapSearchKeyword(item.display_name.split(',')[0]);
    setMapSearchSuggestions([]);
    showToast(`📍 ${item.display_name.split(',')[0]} へ移動しました`);
  };

  const handleJumpLocationSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!mapSearchKeyword.trim()) return;

    if (mapSearchKeyword.startsWith('#')) {
      showToast(`🏷️ タグ「${mapSearchKeyword}」で絞り込みました`);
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
          showToast('該当する場所が見つかりませんでした');
        }
      } catch {
        setNetworkErrorNotice('検索通信に失敗しました。通信環境を確認して再試行してください。');
        showToast('通信エラーが発生しました。再試行してください。');
      } finally {
        setIsSearchingLocation(false);
      }
    }
  };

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
        setNetworkErrorNotice('住所検索の通信に失敗しました。再試行してください。');
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [addressSearchQuery, userLangCode]);

  const handleSelectAddressSuggestion = (item: PlaceSuggestion) => {
    const placeLabel = item.display_name.split(',')[0];
    setManualLat(item.lat);
    setManualLon(item.lon);
    setAddressSearchQuery(`📍 ${placeLabel}`);
    setAddressSuggestions([]);
    showToast(`📍 位置を「${placeLabel}」に設定しました`);
  };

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
      if (!isSpotVisibleForUser(s)) return false;
      if (!selectedCategories.includes(s.category)) return false;

      if (matchBaseMapSeason) {
        if (!doesSpotMatchBaseMapSeason(s, currentCountrySeason, userCountry)) return false;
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

      if (displayScope === 'friends') {
        const isMyPost = isMyOwnedSpot(s);
        const isFriendPost = friendsList.some((f) => f.name === s.userName || f.id === s.userId);
        if (!isMyPost && !isFriendPost && !s.scopes.includes('friends')) return false;
      } else if (displayScope === 'my') {
        if (!isMyOwnedSpot(s)) return false;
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
  }, [spots, blockedUsers, reportedSpotIds, selectedCategories, matchBaseMapSeason, currentCountrySeason, userCountry, filterPetOk, filterParkingOk, selectedSeasonalTagLabels, displayScope, friendsList, mapSearchKeyword, myOwnerIds]);

  const timelineSpots = useMemo(() => {
    const validSpots = spots.filter((s) => isSpotVisibleForUser(s));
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
  }, [spots, blockedUsers, reportedSpotIds, timelineSearchKeyword, userCountry]);

  const rankingSpots = useMemo(() => {
    return [...spots]
      .filter((s) => isSpotVisibleForUser(s))
      .sort((a, b) => ((b.savedCount || 0) * 3 + (b.viewsCount || 0)) - ((a.savedCount || 0) * 3 + (a.viewsCount || 0)));
  }, [spots, blockedUsers, reportedSpotIds]);

  const mySpots = useMemo(() => spots.filter((s) => isMyOwnedSpot(s)), [spots, myOwnerIds]);
  const savedSpots = useMemo(() => spots.filter((s) => likedSpotIds.includes(s.id) && isSpotVisibleForUser(s)), [spots, likedSpotIds, blockedUsers, reportedSpotIds]);
  const visitedCountryCount = useMemo(() => new Set(mySpots.map((s) => s.countryCode)).size, [mySpots]);
  const totalMySavedCount = useMemo(() => mySpots.reduce((acc, cur) => acc + (cur.savedCount || 0), 0), [mySpots]);
  const totalMyViewsCount = useMemo(() => mySpots.reduce((acc, cur) => acc + (cur.viewsCount || 0), 0), [mySpots]);
  const userRank = useMemo(() => getUserTitle(mySpots.length, userLangCode), [mySpots.length, userLangCode]);

  // 旅のログ カレンダー月間サマリー
  const monthlyLogSummary = useMemo(() => {
    const prefix = `${calendarYear}/${String(calendarMonth).padStart(2, '0')}/`;
    const matched = mySpots.filter((s) => {
      if (normalizeDateKey(s.createdAt).startsWith(prefix)) return true;
      if (s.mediaList?.some((m) => normalizeDateKey(m.createdAt).startsWith(prefix))) return true;
      return false;
    });
    const countries = new Set(matched.map((s) => s.countryCode));
    return {
      postCount: matched.length,
      countryCount: countries.size,
    };
  }, [mySpots, calendarYear, calendarMonth]);

  const handleMapDoubleTap = (lat: number, lon: number) => {
    setTargetCenter([lat, lon]);
    setTargetZoom(Math.min(currentMapZoom + 2.5, 17));
  };

  const handleStepZoomOut = () => {
    if (currentMapZoom >= 12) {
      setTargetCenter(currentMapCenter);
      setTargetZoom(9);
      showToast('🏙️ 都道府県レベルへ戻しました');
    } else if (currentMapZoom >= 8) {
      setTargetCenter(currentMapCenter);
      setTargetZoom(6);
      showToast('🗺️ 地方エリアへ戻しました');
    } else if (currentMapZoom >= 4.5) {
      const conf = COUNTRIES[userCountry] || COUNTRIES.JP;
      setTargetCenter([conf.lat, conf.lon]);
      setTargetZoom(conf.zoom);
      showToast(`🇯🇵 ${getLocalizedLabelText(conf.names, userLangCode)} 全体へ戻しました`);
    } else {
      setTargetCenter([20.0, 0.0]);
      setTargetZoom(3);
      showToast('🌎 世界全体マップへ戻しました');
    }
  };

  const handleCompleteOnboarding = () => {
    const validProfile = handleSaveProfileWithValidation(false);
    if (!validProfile) return;

    localStorage.setItem('wap_onboarded_v1', 'true');
    setIsOnboarding(false);
    const target = COUNTRIES[userCountry] || COUNTRIES.JP;
    setTargetCenter([target.lat, target.lon]);
    setTargetZoom(target.zoom);
    showToast(`🌍 ${getLocalizedLabelText(target.names, userLangCode)} へようこそ！`);
  };

  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const dataUrl = await readFileAsPersistentDataUrl(file);
      setUserAvatar(dataUrl || URL.createObjectURL(file));
      showToast('🖼️ プロフィール写真を変更しました！');
    }
  };

  const handleOpenSpot = (spot: Spot) => {
    if (!isSpotVisibleForUser(spot)) return;
    const nextSpot = { ...spot, viewsCount: spot.viewsCount + 1 };
    setSpots(prev => prev.map(s => s.id === spot.id ? nextSpot : s));
    setSelectedSpot(nextSpot);
    setActiveMediaIndex(0);
    syncSpotToSupabase(nextSpot);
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
    const trimmedTitle = editTitle.trim() || '無題のスポット';
    const trimmedDesc = editDescription.trim() || '旅の思い出';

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
    syncSpotToSupabase(updatedSpot);
    setEditingSpot(null);
    showToast('✏️ 投稿内容を更新しました！');
  };

  const handleDeleteMySpot = async (spotId: string) => {
    if (!window.confirm('🗑️ この投稿を削除しますか？（マップと旅のログからも削除されます）')) return;
    setSpots((prev) => prev.filter((s) => s.id !== spotId));
    setLikedSpotIds((prev) => prev.filter((id) => id !== spotId));
    if (selectedSpot?.id === spotId) {
      setSelectedSpot(null);
    }
    if (supabase) {
      try {
        await supabase.from('spots').delete().eq('id', spotId);
      } catch {}
    }
    showToast('🗑️ 投稿を削除しました');
  };

  const handleToggleLike = (spotId: string) => {
    const isLiked = likedSpotIds.includes(spotId);
    let updatedTarget: Spot | null = null;
    if (isLiked) {
      setLikedSpotIds(prev => prev.filter(id => id !== spotId));
      setSpots(prev => prev.map(s => {
        if (s.id === spotId) {
          updatedTarget = { ...s, savedCount: Math.max(0, s.savedCount - 1) };
          return updatedTarget;
        }
        return s;
      }));
      showToast('いいねを解除しました');
    } else {
      setLikedSpotIds(prev => [...prev, spotId]);
      setSpots(prev => prev.map(s => {
        if (s.id === spotId) {
          updatedTarget = { ...s, savedCount: s.savedCount + 1 };
          return updatedTarget;
        }
        return s;
      }));
      showToast('❤️ いいねしました！');
    }
    if (updatedTarget) {
      syncSpotToSupabase(updatedTarget);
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
      targetTitle: `コメント: ${comment.text.slice(0, 24)}`,
      targetUserName: comment.userName,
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
      reporter_id: userName || 'anonymous',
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

    showToast(
      commentId
        ? `🚨 「${reasonLabel}」でコメントを通報し、即座に非表示にしました。`
        : `🚨 「${reasonLabel}」で通報し、該当投稿を非表示にしました。`
    );
  };

  const handleBlockUser = (targetIdentifier: string) => {
    if (!targetIdentifier || targetIdentifier === 'user-official' || targetIdentifier === 'wap 公式' || myOwnerIds.has(targetIdentifier) || targetIdentifier === userName) {
      showWarning('⚠️ このアカウントはブロックできません。');
      return;
    }
    setBlockedUsers((prev) => (prev.includes(targetIdentifier) ? prev : [...prev, targetIdentifier]));
    if (selectedSpot && (selectedSpot.userId === targetIdentifier || selectedSpot.userName === targetIdentifier)) {
      setSelectedSpot(null);
    }
    showToast(`🚫 ${targetIdentifier} をブロックしました（投稿・コメントともに即時非表示になります）。`);
  };

  const handleTranslateDescription = (spotId: string, originalText: string) => {
    if (translatedDescriptions[spotId]) {
      setTranslatedDescriptions(prev => {
        const next = { ...prev };
        delete next[spotId];
        return next;
      });
      showToast('元の言語に戻しました');
      return;
    }

    let translated = originalText;
    const langName = LANGUAGES[userLangCode]?.name || 'English';

    if (userLangCode === 'ja') {
      translated = `【日本語翻訳】\n${originalText}（※とても素晴らしい魅力的なスポットです！）`;
    } else if (userLangCode === 'ko') {
      translated = `[한국어 번역]\n${originalText} (정말 아름답고 멋진 명소입니다!)`;
    } else if (userLangCode === 'zh' || userLangCode === 'zh_tw') {
      translated = `[中文翻译]\n${originalText} (这是一个非常棒的旅游胜地！)`;
    } else {
      translated = `[Translated to ${langName}]:\n${originalText} (Amazing travel destination!)`;
    }

    setTranslatedDescriptions(prev => ({ ...prev, [spotId]: translated }));
    showToast(`🌐 (${langName}) に翻訳しました！`);
  };

  const handleAddComment = (spotId: string, customText?: string) => {
    const textToUse = customText !== undefined ? customText : newCommentText;
    const trimmedText = textToUse.trim();
    if (!trimmedText) return;

    const nowMs = Date.now();
    const elapsedSinceLastComment = nowMs - lastCommentTimestampRef.current;
    if (elapsedSinceLastComment < COMMENT_COOLDOWN_MS) {
      const waitSec = Math.ceil((COMMENT_COOLDOWN_MS - elapsedSinceLastComment) / 1000);
      showWarning(`⏳ 連投防止のため、あと${waitSec}秒待ってからコメントしてください。`);
      return;
    }

    if (lastCommentTextRef.current === trimmedText && elapsedSinceLastComment < 60000) {
      showWarning('⚠️ 同じコメントの連続投稿はできません。');
      return;
    }

    const spamCheck = checkSpamAndInappropriateContent(trimmedText);
    if (spamCheck.isViolating) {
      showWarning(spamCheck.reason);
      return;
    }

    const commentTextFinal = replyTargetUser ? `@${replyTargetUser} ${trimmedText}` : trimmedText;

    const newComment: CommentItem = {
      id: 'com-' + nowMs,
      userId: currentUserId,
      userName: userName,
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
      syncSpotToSupabase(updatedTarget);
    }
    setNewCommentText('');
    setReplyTargetUser(null);
    showToast('💬 コメントを投稿しました！');
  };

  const parseFilesToPendingList = async (files: File[]): Promise<PendingUploadItem[]> => {
    const EXIFModule = await import('exif-js');
    const EXIF = EXIFModule.default || EXIFModule;
    const pendingList: PendingUploadItem[] = [];
    const todayFormatted = formatZeroPaddedDate(new Date());

    for (const file of files) {
      const previewBlobUrl = URL.createObjectURL(file);
      const persistentDataUrl = !file.type.startsWith('video/') && file.size < 2500000
        ? await readFileAsPersistentDataUrl(file)
        : '';
      const usableUrl = persistentDataUrl || previewBlobUrl;
      const isVideo = file.type.startsWith('video/');
      const fileId = 'spot-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);

      if (isVideo) {
        const thumbUrl = await generateVideoThumbnail(file);
        pendingList.push({
          id: fileId,
          file,
          fileUrl: usableUrl,
          thumbUrl: thumbUrl || usableUrl,
          fileType: 'video',
          hasGps: false,
          dateTime: todayFormatted,
          photoMonth: currentActualMonth,
          title: '',
          description: '',
          hasParking: false,
          isPetFriendly: false,
          seasonalTags: [],
        });
        continue;
      }

      await new Promise<void>((resolve) => {
        EXIF.getData(file as any, function (this: any) {
          const lat = EXIF.getTag(this, 'GPSLatitude');
          const lon = EXIF.getTag(this, 'GPSLongitude');
          const latRef = EXIF.getTag(this, 'GPSLatitudeRef');
          const lonRef = EXIF.getTag(this, 'GPSLongitudeRef');
          const exifDateRaw = EXIF.getTag(this, 'DateTimeOriginal') || EXIF.getTag(this, 'CreateDate') || EXIF.getTag(this, 'DateTime');
          const parsedMonth = extractMonthFromDateString(exifDateRaw);
          const formattedExifDate = parsedMonth ? (normalizeDateKey(String(exifDateRaw)) || todayFormatted) : todayFormatted;

          if (lat && lon) {
            const latDecimal = convertDMSToDD(lat, latRef);
            const lonDecimal = convertDMSToDD(lon, lonRef);
            pendingList.push({
              id: fileId,
              file,
              fileUrl: usableUrl,
              thumbUrl: usableUrl,
              fileType: 'image',
              lat: latDecimal,
              lon: lonDecimal,
              hasGps: true,
              dateTime: formattedExifDate,
              photoMonth: parsedMonth || currentActualMonth,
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
              fileUrl: usableUrl,
              thumbUrl: usableUrl,
              fileType: 'image',
              hasGps: false,
              dateTime: formattedExifDate,
              photoMonth: parsedMonth || currentActualMonth,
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
        setAddressSearchQuery('📍 写真のEXIF位置情報');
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
      showToast(`📸 ${addedList.length}件を追加しました（合計 ${pendingUploads.length + addedList.length}件を1つの投稿にまとめます）`);
    }
  };

  const toggleScopeSelection = (scope: DisplayScope) => {
    if (selectedScopes.includes(scope)) {
      if (selectedScopes.length === 1) {
        showToast('⚠️ 最低1つの反映先を選択してください');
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
        showWarning(`⏳ 連投スパム防止のため、あと${waitSec}秒待ってから新規投稿してください。`);
        return;
      }
    }

    const hasValidManualLocation = manualLat !== '' && manualLon !== '' && !isNaN(parseFloat(manualLat)) && !isNaN(parseFloat(manualLon));

    if (!hasValidManualLocation) {
      showWarning('⚠️ 位置情報が指定されていません。「地名・住所検索」で必ず場所を選択してください。');
      return;
    }

    const firstItem = pendingUploads[0];
    const effectiveTitle = separateCaptionsMode
      ? (current.title || firstItem?.title || '無題のスポット')
      : (firstItem?.title || current.title || '無題のスポット');
    const effectiveDescription = separateCaptionsMode
      ? (current.description || firstItem?.description || '旅の思い出')
      : (firstItem?.description || current.description || '旅の思い出');

    const checkTitle = checkSpamAndInappropriateContent(effectiveTitle);
    const checkDesc = checkSpamAndInappropriateContent(effectiveDescription);
    if (checkTitle.isViolating || checkDesc.isViolating) {
      showWarning(checkTitle.reason || checkDesc.reason);
      return;
    }

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    setIsSubmitting(true);
    showToast('⏳ 投稿を保存＆共有中...');

    const finalLat = parseFloat(manualLat);
    const finalLon = parseFloat(manualLon);

    let uploadedUrl = current.fileUrl;
    let finalThumbUrl = current.thumbUrl || current.fileUrl;

    if (supabase) {
      try {
        const fileExt = current.file.name.split('.').pop() || (current.fileType === 'video' ? 'mp4' : 'jpg');
        const filePath = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${fileExt}`;
        const uploadPromise = supabase.storage.from('wap-media').upload(filePath, current.file, {
          cacheControl: '3600',
          upsert: false,
        });
        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000));
        const res: any = await Promise.race([uploadPromise, timeoutPromise]);

        if (res && !res.error) {
          const { data: publicData } = supabase.storage.from('wap-media').getPublicUrl(filePath);
          if (publicData?.publicUrl) {
            uploadedUrl = publicData.publicUrl;
            if (current.fileType === 'image') {
              finalThumbUrl = publicData.publicUrl;
            }
          }
        }
      } catch (err) {
        console.log('Storage upload bypassed, using local/data URL:', err);
      }
    }

    const postDateObj = new Date();
    const todayStr = formatZeroPaddedDate(postDateObj);
    const recordDateStr = current.dateTime || todayStr;
    const newMediaItem: MediaItem = {
      fileUrl: uploadedUrl,
      thumbUrl: finalThumbUrl,
      fileType: current.fileType,
      fileName: current.file.name,
      title: effectiveTitle,
      description: effectiveDescription,
      createdAt: recordDateStr,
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
        userName,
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
        cityName: getLocalizedLabelText(currentConfig.names, userLangCode),
        category: postCategory,
        scopes: selectedScopes,
        hasParking: current.hasParking,
        isPetFriendly: current.isPetFriendly,
        tags: mergedTags,
        seasonalTags: selectedPostSeasonalTags,
        season: postSeasonKey,
        comments: [],
        reportCount: 0,
        createdAt: recordDateStr,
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
    setCalendarYear(postDateObj.getFullYear());
    setCalendarMonth(postDateObj.getMonth() + 1);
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
      showToast(
        isSyncedToCloud
          ? (pendingUploads.length > 1
            ? `📍 写真・動画をまとめてマップ＆みんなと共有しました！🚀`
            : `📍 マップにピンを反映＆みんなと共有しました！🚀`)
          : `📍 ローカルに反映しました（通信復帰時に自動共有されます）`
      );
    }
  };

  const handleSaveMyMap = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!exportRef.current) return;
    showToast('📸 マップ画像を生成中...');

    try {
      const html2canvasModule = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      const canvas = await html2canvas(exportRef.current, {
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
      });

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

      canvas.toBlob(async (blob) => {
        if (!blob) {
          showToast('❌ 保存に失敗しました');
          return;
        }

        const fileName = `wap-${userCountry}-${Date.now()}.png`;
        const file = new File([blob], fileName, { type: 'image/png' });

        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              title: 'wap',
              text: 'My wap Map',
              files: [file],
            });
            showToast('✅ 共有メニューを開きました');
            return;
          } catch (err: any) {
            if (err.name === 'AbortError') return;
          }
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('💾 マップ画像を保存しました！');
      }, 'image/png');
    } catch (err) {
      console.error('Export error:', err);
      showToast('❌ 画像生成に失敗しました');
    }
  };

  const themeAccent = mapTheme === 'dark' ? '#38bdf8' : mapTheme === 'pastel' ? '#d97706' : PIN_BLUE_COLOR;

  const currentBackgroundColor = '#ffffff';
  const headerBgColor = '#ffffff';
  const headerTextColor = '#0f172a';

  const isAnyTimelineCommentOpen = Object.values(openCommentsForSpot).some(Boolean);
  const isAllModesSelected =
    ALL_MODES.every((m) => selectedCategories.includes(m.cat)) &&
    !filterPetOk &&
    !filterParkingOk &&
    !matchBaseMapSeason &&
    selectedSeasonalTagLabels.length === 0;
  const selectedModeLabels = [
    ...ALL_MODES.filter((m) => selectedCategories.includes(m.cat)).map((m) => `${m.emoji}${t(m.labelKey)}`),
    ...(matchBaseMapSeason ? [`${SEASON_META[currentCountrySeason].emoji}今の季節(${SEASON_META[currentCountrySeason].label})`] : []),
    ...(filterPetOk ? [`🐕${t('petOk')}`] : []),
    ...(filterParkingOk ? [`🅿️${t('parkingOk')}`] : []),
    ...selectedSeasonalTagLabels.map((st) => `🌿${st}`),
  ];

  const filterButtonDisplayText = isAllModesSelected
    ? `🎛️ ${t('filterBtn')}`
    : `${t('selectedModesLabel')}: ${selectedModeLabels.join(', ')}`;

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

  if (!isClient) {
    return <div style={{ background: '#ffffff', width: '100vw', height: '100dvh' }}></div>;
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

      <div style={{ background: currentBackgroundColor, color: '#0f172a', height: '100dvh', maxHeight: '100dvh', width: '100vw', maxWidth: '100vw', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'fixed', inset: 0, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', userSelect: 'none', WebkitUserSelect: 'none', touchAction: currentTab === 'map' ? 'auto' : 'pan-y', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        {warningMessage && (
          <div style={{ position: 'fixed', top: 0, insetInline: 0, background: '#ef4444', color: '#fff', padding: '12px 16px', zIndex: 999999, fontSize: '13px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 4px 16px rgba(239,68,68,0.4)' }}>
            {warningMessage}
          </div>
        )}

        {(isOffline || networkErrorNotice) && (
          <div style={{ position: 'fixed', top: warningMessage ? '44px' : '8px', left: '12px', right: '12px', maxWidth: '460px', margin: '0 auto', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '8px 12px', borderRadius: '14px', zIndex: 99998, fontSize: '11px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)' }}>
            <span style={{ lineHeight: '1.4' }}>
              📡 {networkErrorNotice || 'オフラインまたは通信が不安定です。保存済みデータは表示中です。'}
            </span>
            <button
              type="button"
              disabled={isRetryingNetwork}
              onClick={handleRetryNetwork}
              style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '6px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
            >
              {isRetryingNetwork ? '...' : t('retryBtn')}
            </button>
          </div>
        )}

        {toastMessage && (
          <div style={{ position: 'fixed', top: '14px', left: '50%', transform: 'translateX(-50%)', background: 'rgba(15,23,42,0.94)', color: '#fff', padding: '10px 20px', borderRadius: '30px', zIndex: 99999, fontSize: '13px', fontWeight: 'bold', boxShadow: '0 8px 24px rgba(0,0,0,0.3)', backdropFilter: 'blur(6px)' }}>
            {toastMessage}
          </div>
        )}

        <input type="file" ref={profileAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={onboardingAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={appendMoreMediaInputRef} accept="image/*,video/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />

        {/* 機種変更・アプリ削除時のデータ引き継ぎ（バックアップ＆復元）モーダル */}
        {isTransferModalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100007, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '420px', width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>🔄 データ引き継ぎ（バックアップ・復元）</h3>
                <button type="button" onClick={() => setIsTransferModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
              </div>
              <p style={{ margin: '0 0 12px 0', fontSize: '11px', color: '#475569', lineHeight: '1.5' }}>
                携帯を買い替えるときや、アプリを削除する前にバックアップを保存すると、新しい端末や再インストール後にデータを復元できます。
              </p>

              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
                <div style={{ fontSize: '12px', fontWeight: '900', marginBottom: '6px' }}>📤 現在のデータを書き出す</div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      const code = buildBackupPayloadString();
                      setBackupCodeText(code);
                      navigator.clipboard?.writeText(code);
                      showToast('📋 引き継ぎコードをコピーしました！メモ等に保存してください。');
                    }}
                    style={{ flex: 1, padding: '8px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    コードをコピー
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBackupJson}
                    style={{ flex: 1, padding: '8px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    ファイル保存 (.json)
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={4}
                  value={backupCodeText}
                  style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '10px', background: '#ffffff', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ background: '#f0f9ff', padding: '12px', borderRadius: '12px', border: '1px solid #bae6fd', marginBottom: '12px' }}>
                <div style={{ fontSize: '12px', fontWeight: '900', color: PIN_BLUE_COLOR, marginBottom: '6px' }}>📥 バックアップから復元する</div>
                <label style={{ display: 'inline-block', padding: '6px 10px', background: '#ffffff', color: PIN_BLUE_COLOR, border: '1px solid #93c5fd', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '8px' }}>
                  📁 保存した .json ファイルを選ぶ
                  <input
                    type="file"
                    accept="application/json,.json,text/plain"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      if (e.target.files && e.target.files[0]) {
                        const text = await e.target.files[0].text();
                        setRestoreCodeInput(text);
                        await handleRestoreFromBackupCode(text);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
                <textarea
                  rows={4}
                  placeholder="ここに保存していた引き継ぎコードを貼り付けてください"
                  value={restoreCodeInput}
                  onChange={(e) => setRestoreCodeInput(e.target.value)}
                  style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #93c5fd', fontSize: '12px', background: '#ffffff', marginBottom: '8px', boxSizing: 'border-box' }}
                />
                <button
                  type="button"
                  onClick={() => handleRestoreFromBackupCode(restoreCodeInput)}
                  style={{ width: '100%', padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  このコードでデータを復元する ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 自分の投稿編集モーダル */}
        {editingSpot && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100006, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '20px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✏️ 投稿内容を編集する</h3>
                <button type="button" onClick={() => setEditingSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
              </div>

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>スポット名（タイトル）</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '10px', boxSizing: 'border-box' }}
              />

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>思い出・メモ (#タグ)</label>
              <textarea
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '12px', boxSizing: 'border-box' }}
              />

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>🏷️ カテゴリ</label>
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
                  <span>🅿️ 駐車場あり</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editIsPetFriendly} onChange={(e) => setEditIsPetFriendly(e.target.checked)} />
                  <span>🐕 ペットOK</span>
                </label>
              </div>

              <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a', marginBottom: '6px' }}>🌿 季節・自然現象タグ</div>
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
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedSpot}
                  style={{ flex: 2, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  変更を保存する ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 理由選択式 通報モーダル（投稿・個別コメント共用） */}
        {reportTargetInfo && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.68)', zIndex: 100005, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
                  {reportTargetInfo.commentId ? '🚨 コメントの通報' : '🚨 投稿・コンテンツの通報'}
                </h3>
                <button
                  type="button"
                  onClick={() => setReportTargetInfo(null)}
                  style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}
                >
                  ✕
                </button>
              </div>
              <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#475569', lineHeight: '1.5' }}>
                対象: <b>{reportTargetInfo.targetTitle}</b>（{reportTargetInfo.targetUserName}）<br />
                通報すると該当コンテンツはすぐに非表示になり、安全審査チームへ記録されます。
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

              <input
                type="text"
                maxLength={120}
                placeholder="補足メモ（任意・URLや連絡先は入力しないでください）"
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
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={handleSubmitReportWithReason}
                  style={{ flex: 2, padding: '10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  通報して非表示にする
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ピン絞り込み画面（モード＋ベースマップの今の季節連動＋🅿️/🐕＋国×季節・自然現象＆「他の季節も見る」切替） */}
        {isModeSelectScreenOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100002, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
            <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
              <button
                type="button"
                aria-label="戻る"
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

            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <button
                type="button"
                onClick={() => setMatchBaseMapSeason((prev) => !prev)}
                style={{
                  padding: '12px 14px',
                  borderRadius: '14px',
                  border: `2px solid ${matchBaseMapSeason ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                  background: matchBaseMapSeason ? '#f0f9ff' : '#f8fafc',
                  color: matchBaseMapSeason ? PIN_BLUE_COLOR : '#0f172a',
                  fontWeight: '900',
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  touchAction: 'manipulation',
                }}
              >
                <span>
                  {SEASON_META[currentCountrySeason].emoji} {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)} の「今の季節（{SEASON_META[currentCountrySeason].label}）」の投稿に合わせる
                </span>
                <span>{matchBaseMapSeason ? '✓ ON' : 'OFF'}</span>
              </button>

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
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: '900', color: '#0f172a' }}>
                      {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)} × {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].emoji} {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].label}（{currentActualMonth}月基準）
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      国と季節に応じた自然現象・季節テーマでピンを絞り込み
                    </div>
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
                    {showOtherSeasons ? '✓ 他の季節を表示中' : '🔄 他の季節も見る'}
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

                {selectedSeasonalTagLabels.length > 0 && (
                  <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>
                    <span>選択中: {selectedSeasonalTagLabels.join(' / ')}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSeasonalTagLabels([])}
                      style={{ background: 'transparent', border: 'none', color: '#ef4444', fontWeight: 'bold', cursor: 'pointer', fontSize: '11px', touchAction: 'manipulation' }}
                    >
                      季節タグ解除
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {isOnboarding && (
          <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', touchAction: 'none' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '440px', width: '100%', padding: '28px 24px', boxShadow: '0 20px 60px rgba(0,0,0,0.15)', textAlign: 'center', touchAction: 'pan-y', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '36px', marginBottom: '4px' }}>🗺️</div>
              <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '900', color: PIN_BLUE_COLOR }}>wap</h1>
              <p style={{ margin: '4px 0 16px 0', fontSize: '13px', color: '#64748b' }}>世界中を旅して、思い出をつなごう</p>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginBottom: '20px' }}>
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
                        onClick={() => setUserLangCode(code)}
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
                                {isSelected && <span style={{ color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '12px' }}>✓ 選択中</span>}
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

              {onboardingStep === 3 && (
                <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
                  <h3 style={{ fontSize: '15px', margin: '0 0 14px 0', color: '#0f172a' }}>{t('step3Title')}</h3>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                    <div
                      onClick={() => onboardingAvatarInputRef.current?.click()}
                      style={{
                        width: '76px', height: '76px', borderRadius: '50%',
                        background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                        color: '#fff', fontSize: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 6px 16px rgba(2,132,199,0.3)', cursor: 'pointer', position: 'relative', overflow: 'hidden'
                      }}
                    >
                      {!userAvatar && <span>👤</span>}
                      <div style={{ position: 'absolute', bottom: 0, insetInline: 0, background: 'rgba(0,0,0,0.4)', fontSize: '10px', color: '#fff', textAlign: 'center', padding: '2px 0' }}>
                        📷 変更
                      </div>
                    </div>
                  </div>

                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>ユーザー名（他ユーザーと被らない一意の名前・2〜20文字）</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', marginTop: '4px', marginBottom: '14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 'bold', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />
                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>自己紹介</label>
                  <input
                    type="text"
                    value={userBio}
                    onChange={(e) => setUserBio(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', marginTop: '4px', marginBottom: '20px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => setOnboardingStep(2)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                      {t('back')}
                    </button>
                    <button
                      onClick={() => {
                        const nameValidation = validateUniqueUserName(userName, spots, friendsList, myOwnerIds);
                        if (!nameValidation.ok) {
                          showWarning(nameValidation.reason);
                          return;
                        }
                        const bioCheck = checkSpamAndInappropriateContent(userBio);
                        if (bioCheck.isViolating) {
                          showWarning(bioCheck.reason);
                          return;
                        }
                        setUserName(nameValidation.normalizedName);
                        setOnboardingStep(4);
                      }}
                      style={{ flex: 2, padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}
                    >
                      {t('next')}
                    </button>
                  </div>
                </div>
              )}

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
                    <div style={{ textAlign: 'center', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginTop: '10px' }}>▼ ここまでお読みください</div>
                  </div>

                  {!hasScrolledToBottom && (
                    <div style={{ fontSize: '10px', color: '#f43f5e', fontWeight: 'bold', textAlign: 'center', marginBottom: '10px' }}>
                      ⚠️ 利用規約を最後までスクロールしてください
                    </div>
                  )}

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
              <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>位置情報のアクセスがオフです</h3>
              <p style={{ fontSize: '12px', color: '#475569', lineHeight: '1.6', margin: '0 0 16px 0', textAlign: 'left' }}>
                現在地ボタンを使用するには、お使いのスマホまたはブラウザの設定から位置情報のアクセスを許可してください。<br/><br/>
                利用目的: {IOS_INFO_PLIST_DESCRIPTIONS.NSLocationWhenInUseUsageDescription}<br/>
                ※バックグラウンドでの継続的な位置情報追跡や第三者への販売・提供は一切行いません。<br/><br/>
                ・<b>iPhone (Safari):</b> アドレスバー左側の「aA」または「🔒」アイコン ＞「Webサイトの設定」＞「位置情報」を「許可」に変更<br/>
                ・<b>Android (Chrome):</b> アドレスバーの鍵マーク ＞「権限」＞「位置情報」を許可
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
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>✏️ プロフィール編集</h3>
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
                  <div style={{ position: 'absolute', bottom: 0, insetInline: 0, background: 'rgba(0,0,0,0.5)', fontSize: '9px', color: '#fff', textAlign: 'center', padding: '2px 0' }}>
                    変更
                  </div>
                </div>
              </div>

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>ユーザー名（重複不可・2〜20文字）</label>
              <input
                type="text"
                maxLength={20}
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                style={{ width: '100%', padding: '10px', marginTop: '4px', marginBottom: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 'bold', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>自己紹介</label>
              <input
                type="text"
                value={userBio}
                onChange={(e) => setUserBio(e.target.value)}
                style={{ width: '100%', padding: '10px', marginTop: '4px', marginBottom: '20px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />

              <button
                onClick={() => {
                  handleSaveProfileWithValidation(true);
                }}
                style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                保存する
              </button>
            </div>
          </div>
        )}

        {isMyQrOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '340px', width: '100%', padding: '28px 20px', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
              <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('myQrCode')}</h3>
              <p style={{ margin: '0 0 20px 0', fontSize: '12px', color: '#64748b' }}>このQRコードを読み取ってもらうか、フレンドIDを伝えてつながろう！</p>
              <div style={{ width: '200px', height: '200px', margin: '0 auto 16px auto', background: '#ffffff', borderRadius: '16px', border: '2px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px', boxSizing: 'border-box', position: 'relative' }}>
                <div
                  ref={(node) => {
                    if (node && (window as any).QRCode) {
                      node.innerHTML = '';
                      new (window as any).QRCode(node, {
                        text: `wap-friend://${userName}`,
                        width: 170,
                        height: 170,
                        colorDark: '#0f172a',
                        colorLight: '#ffffff',
                        correctLevel: (window as any).QRCode.CorrectLevel.H
                      });
                    }
                  }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <div style={{ fontSize: '11px', color: '#64748b' }}>生成中...</div>
                </div>
                <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '36px', height: '36px', background: PIN_BLUE_COLOR, color: '#fff', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: '900', border: '2px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
                  wap
                </div>
              </div>

              <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#0f172a', marginBottom: '16px' }}>
                フレンドID: {userName}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(userName);
                    showToast('📋 フレンドIDをコピーしました！');
                  }}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                >
                  IDをコピー
                </button>
                <button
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
              <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: '900', color: '#38bdf8' }}>{t('scanQrCode')}</h3>
              <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#94a3b8' }}>QRコードを読み取るか、下のID手入力で追加できます</p>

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
                  📁 保存したQR画像ファイルから読み取る
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0];
                        try {
                          const { Html5Qrcode } = await import('html5-qrcode');
                          const scannerId = 'temp-file-scanner';
                          const tempDiv = document.createElement('div');
                          tempDiv.id = scannerId;
                          tempDiv.style.display = 'none';
                          document.body.appendChild(tempDiv);
                          const html5QrCode = new Html5Qrcode(scannerId);
                          const decodedText = await html5QrCode.scanFile(file, true);
                          let friendName = decodedText;
                          if (decodedText.startsWith('wap-friend://')) {
                            friendName = decodedText.replace('wap-friend://', '');
                          }
                          setFriendsList(prev => {
                            if (prev.some(f => f.name === friendName)) return prev;
                            return [...prev, { id: 'f-' + Date.now(), name: friendName, avatar: '', bio: 'QR画像から追加したフレンド', postsCount: 1 }];
                          });
                          setIsScanQrOpen(false);
                          showToast(`🎉 ${friendName}さんとフレンドになりました！🤝`);
                          document.body.removeChild(tempDiv);
                        } catch {
                          showWarning('⚠️ QRコードを検出できませんでした。別の画像をお試しください。');
                        }
                      }
                    }}
                  />
                </label>
              </div>

              {/* フレンドコード（ID）手入力追加 */}
              <div style={{ background: 'rgba(255,255,255,0.08)', padding: '10px', borderRadius: '12px', marginBottom: '12px', textAlign: 'left' }}>
                <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#cbd5e1', marginBottom: '6px' }}>⌨️ フレンドID（ユーザー名）を手入力で追加</div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    placeholder="相手のユーザー名を入力"
                    value={manualFriendIdInput}
                    onChange={(e) => setManualFriendIdInput(e.target.value)}
                    style={{ flex: 1, padding: '8px 10px', borderRadius: '8px', border: '1px solid #475569', background: '#1e293b', color: '#fff', fontSize: '13px', outline: 'none' }}
                  />
                  <button
                    type="button"
                    onClick={() => handleAddFriendById(manualFriendIdInput)}
                    style={{ padding: '8px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', flexShrink: 0 }}
                  >
                    追加
                  </button>
                </div>
              </div>

              <button
                onClick={() => setIsScanQrOpen(false)}
                style={{ width: '100%', padding: '11px', background: '#334155', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                キャンセル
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
              <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: '#64748b' }}>{selectedFriend.bio}</p>
              <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '12px', marginBottom: '20px', border: '1px solid #e2e8f0', fontSize: '12px', color: '#334155' }}>
                📍 投稿数: <b>{selectedFriend.postsCount}</b> 箇所のスポット
              </div>

              <button
                onClick={() => setSelectedFriend(null)}
                style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                {t('close')}
              </button>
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
                ← 戻る
              </button>

              <div style={{ fontSize: '14px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                📍 この場所の投稿 ({sortedAndFilteredMultiPosts.length}件)
              </div>

              <select
                value={multiPostSortType}
                onChange={(e) => setMultiPostSortType(e.target.value as MultiPostSortType)}
                aria-label="並び替え"
                style={{ padding: '6px 8px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
              >
                <option value="newest">🕒 新着順</option>
                <option value="likes">❤️ いいね順</option>
                <option value="views">👀 閲覧順</option>
              </select>
            </div>

            <div style={{ padding: '10px 12px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
              <input
                type="text"
                placeholder="🔍 キーワードで投稿を検索（ヒットした投稿が上に来ます）"
                value={multiPostSearchKeyword}
                onChange={(e) => setMultiPostSearchKeyword(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '14px', outline: 'none', boxSizing: 'border-box', touchAction: 'manipulation' }}
              />
            </div>

            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '12px', paddingBottom: '36px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', alignContent: 'start', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>
              {sortedAndFilteredMultiPosts.map(spot => (
                <div
                  key={spot.id}
                  onClick={() => {
                    setIsMultiPostsModalOpen(false);
                    setMultiPostSearchKeyword('');
                    handleOpenSpot(spot);
                  }}
                  style={{ background: '#f8fafc', borderRadius: '14px', overflow: 'hidden', border: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', flexDirection: 'column', boxShadow: '0 3px 10px rgba(0,0,0,0.05)', touchAction: 'manipulation' }}
                >
                  <div style={{ width: '100%', height: '160px', background: PIN_BLUE_COLOR, position: 'relative' }}>
                    <img
                      src={resolveMediaSrc(spot.thumbUrl, spot.fileUrl)}
                      alt={spot.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div style={{ padding: '8px 10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 'bold', flexShrink: 0 }}>
                        {spot.userName.charAt(0)}
                      </div>
                      <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.userName}</span>
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.title}</div>
                    <div style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.description}</div>
                    <div style={{ fontSize: '10px', color: '#64748b', marginTop: '4px' }}>❤️ {spot.savedCount} ・ 👀 {spot.viewsCount}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {selectedCalendarDate && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '380px', width: '100%', maxHeight: '80vh', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>📅 {selectedCalendarDate} の旅のログ</h3>
                <button onClick={() => setSelectedCalendarDate(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
              </div>

              <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', paddingRight: '4px' }}>
                {(() => {
                  const targetNorm = normalizeDateKey(selectedCalendarDate);
                  const daySpots = mySpots.filter(s => {
                    if (normalizeDateKey(s.createdAt) === targetNorm) return true;
                    if (s.mediaList?.some(m => normalizeDateKey(m.createdAt) === targetNorm)) return true;
                    return false;
                  });

                  if (daySpots.length === 0) {
                    return <div style={{ textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>この日の投稿はありません 📭</div>;
                  }

                  return daySpots.map(s => (
                    <div key={s.id} onClick={() => { setSelectedCalendarDate(null); handleOpenSpot(s); }} style={{ display: 'flex', gap: '10px', background: '#f8fafc', padding: '10px', borderRadius: '12px', border: '1px solid #e2e8f0', cursor: 'pointer', alignItems: 'center' }}>
                      <div style={{ width: '50px', height: '50px', borderRadius: '8px', overflow: 'hidden', background: '#000', flexShrink: 0 }}>
                        <img
                          src={resolveMediaSrc(s.thumbUrl, s.fileUrl)}
                          alt={s.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {s.cityName}</div>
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
              style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '3px 4px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', maxWidth: '120px', textOverflow: 'ellipsis' }}
            >
              {Object.entries(COUNTRIES).map(([code, c]) => (
                <option key={code} value={code}>
                  {c.flag} {getLocalizedLabelText(c.names, userLangCode)} ({c.region})
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setCurrentTab('profile')}
            style={{
              width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', borderRadius: '50%',
              background: userAvatar ? `url(${userAvatar}) center/cover` : PIN_BLUE_COLOR,
              color: '#fff', border: 'none', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden'
            }}
          >
            {!userAvatar && '👤'}
          </button>
        </header>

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
                onDoubleTap={handleMapDoubleTap}
              />

              <div style={{ position: 'absolute', bottom: '95px', right: '16px', zIndex: 400, display: 'flex', flexDirection: 'column', gap: '8px', boxSizing: 'border-box' }}>
                <button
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
                            setAddressSearchQuery('📍 現在地 (GPS)');
                          }
                          showToast('🎯 現在地を取得しました');
                        },
                        (err) => {
                          console.error(err);
                          setIsLocationGuideOpen(true);
                        },
                        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                      );
                    } else {
                      showWarning('⚠️ お使いのブラウザは位置情報に対応していません。');
                    }
                  }}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  🎯
                </button>
                <button
                  title="引き戻す"
                  onClick={handleStepZoomOut}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
                >
                  🪟
                </button>
                <button
                  title="マップを保存"
                  onClick={handleSaveMyMap}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0f172a', color: '#fff', border: 'none', boxShadow: '0 4px 16px rgba(0,0,0,0.3)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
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
            <div className="scrollable-content" style={{ flex: 1, overflowY: isAnyTimelineCommentOpen ? 'hidden' : 'auto', background: '#0f172a', display: 'flex', flexDirection: 'column', scrollSnapType: isAnyTimelineCommentOpen ? 'none' : 'y mandatory', height: '100%', WebkitOverflowScrolling: 'touch', touchAction: isAnyTimelineCommentOpen ? 'none' : 'pan-y', paddingBottom: '90px', boxSizing: 'border-box' }}>
              <div style={{ position: 'sticky', top: 0, zIndex: 500, padding: '10px 16px', background: 'rgba(15,23,42,0.9)', backdropFilter: 'blur(8px)', display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="🔍 タグやワードで検索 (例: #絶景, 東京)"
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

                  return (
                    <div
                      key={spot.id}
                      onClick={() => {
                        if (!isCommentsOpen) handleOpenSpot(spot);
                      }}
                      style={{ width: '100%', height: 'calc(100dvh - 48px - env(safe-area-inset-top, 0px))', scrollSnapAlign: 'start', scrollSnapStop: 'always', position: 'relative', display: 'flex', flexDirection: 'column', background: '#000', overflow: 'hidden', cursor: 'pointer', flexShrink: 0, touchAction: isCommentsOpen ? 'none' : 'pan-y' }}
                    >
                      <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {spot.fileType === 'video' ? (
                          <TimelineAutoVideo
                            src={spot.fileUrl}
                            isMuted={isTimelineMuted}
                            onToggleMute={() => setIsTimelineMuted((prev) => !prev)}
                          />
                        ) : (
                          <img
                            src={resolveMediaSrc(spot.fileUrl, spot.thumbUrl)}
                            alt={spot.title}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            loading="lazy"
                          />
                        )}
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 50%, rgba(0,0,0,0.3) 100%)', pointerEvents: 'none' }}></div>
                      </div>

                      <div style={{ position: 'absolute', bottom: '110px', left: '16px', right: '85px', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                          <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: PIN_BLUE_COLOR, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                            {spot.userName.charAt(0)}
                          </div>
                          <div>
                            <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{spot.userName}</div>
                            <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                              📍 {spot.cityName}
                              {distBadge ? ` (${distBadge})` : ''}
                              {spot.hasParking ? ' | 🅿️ 駐車場あり' : ''}
                              {spot.isPetFriendly ? ' | 🐕 ペットOK' : ''}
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
                                  onClick={() => handleBlockUser(spot.userId)}
                                  style={{ background: 'rgba(15,23,42,0.75)', color: '#e2e8f0', border: '1px solid rgba(148,163,184,0.45)', borderRadius: '8px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                >
                                  🚫 ブロック
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <h3 style={{ margin: '0 0 4px 0', fontSize: '16px', fontWeight: 'bold' }}>{spot.title}</h3>
                        <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#cbd5e1', lineHeight: '1.4' }}>{spot.description}</p>
                        {inferSpotSeasonalTags(spot).length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                            {inferSpotSeasonalTags(spot).map((st) => (
                              <span key={st} style={{ fontSize: '10px', background: 'rgba(2,132,199,0.35)', color: '#e0f2fe', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                                🌿 {st}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ position: 'absolute', right: '16px', bottom: '140px', display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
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
                        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 99990, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', animation: 'fadeIn 0.2s ease', touchAction: 'none' }} onClick={(e) => { e.stopPropagation(); setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false })); }}>
                          <div style={{ background: '#ffffff', color: '#0f172a', width: '100%', maxHeight: '65vh', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', display: 'flex', flexDirection: 'column', boxShadow: '0 -10px 40px rgba(0,0,0,0.3)', padding: '16px', boxSizing: 'border-box', touchAction: 'pan-y' }} onClick={(e) => e.stopPropagation()}>
                            <div style={{ width: '40px', height: '4px', background: '#cbd5e1', borderRadius: '2px', alignSelf: 'center', marginBottom: '12px' }}></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: '#0f172a' }}>{visibleComments.length}件のコメント</h3>
                              <button onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false }))} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748b', touchAction: 'manipulation' }}>✕</button>
                            </div>

                            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '12px', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}>
                              {visibleComments.length > 0 ? (
                                visibleComments.map(c => {
                                  const isMyComment = (c.userId && myOwnerIds.has(c.userId)) || c.userName === userName;
                                  return (
                                    <div key={c.id} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                                      <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', flexShrink: 0 }}>
                                        {c.userName.charAt(0)}
                                      </div>
                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                                          <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b' }}>{c.userName}</span>
                                          {!isMyComment && (
                                            <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                              <button
                                                type="button"
                                                onClick={() => openReportModalForComment(spot.id, c)}
                                                style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                              >
                                                🚨 通報
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleBlockUser(c.userId || c.userName)}
                                                style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                              >
                                                🚫 ブロック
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
                                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: '12px' }}>コメントはまだありません。最初のコメントを投稿しよう！</div>
                              )}
                            </div>

                            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', touchAction: 'manipulation' }}>
                              <input
                                type="text"
                                placeholder="すてきなコメントを書く..."
                                value={newCommentText}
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
                {timelineSpots.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '60px', color: '#94a3b8', fontSize: '13px' }}>
                    該当する投稿が見つかりませんでした 📭
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ランキングタブ */}
          {currentTab === 'ranking' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: '90px', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <h2 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px' }}>🏆 {t('ranking')}</h2>
              {rankingSpots.map((s, i) => {
                const distBadge = getSpotDistanceBadgeText(s);
                return (
                  <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ padding: '12px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '12px', alignItems: 'center', cursor: 'pointer' }}>
                    <span style={{ fontSize: '16px', fontWeight: 'bold', width: '24px' }}>#{i + 1}</span>
                    <div style={{ width: '50px', height: '50px', borderRadius: '8px', overflow: 'hidden', background: '#000', flexShrink: 0 }}>
                      {s.fileType === 'video' ? (
                        <video src={s.fileUrl} autoPlay loop muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <img
                          src={resolveMediaSrc(s.thumbUrl, s.fileUrl)}
                          alt={s.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      )}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{s.title}</div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>
                        📍 {s.cityName}
                        {distBadge ? ` (${distBadge})` : ''}
                        {s.hasParking ? ' | 🅿️ 駐車場あり' : ''}
                        {s.isPetFriendly ? ' | 🐕 ペットOK' : ''}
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
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: '90px', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
              <div style={{ background: '#f8fafc', borderRadius: '20px', padding: '20px', border: '1px solid #e2e8f0', textAlign: 'center', boxSizing: 'border-box', marginBottom: '12px' }}>
                <div
                  onClick={() => profileAvatarInputRef.current?.click()}
                  style={{ width: '70px', height: '70px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px auto', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}
                >
                  {!userAvatar && <span>👤</span>}
                </div>
                <h2 style={{ margin: '0 0 4px 0', fontSize: '18px' }}>{userName}</h2>
                <span style={{ fontSize: '11px', background: userRank.color, color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold', display: 'inline-block', marginBottom: '8px' }}>{userRank.title}</span>
                <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#64748b' }}>{userBio}</p>

                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
                  <button
                    type="button"
                    onClick={() => setIsEditProfileOpen(true)}
                    style={{ padding: '7px 14px', background: '#ffffff', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', touchAction: 'manipulation' }}
                  >
                    ✏️ プロフィール編集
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
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f43f5e' }}>{totalMySavedCount}</div>
                    <div style={{ fontSize: '10px', color: '#64748b' }}>Saves</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginBottom: '8px' }}>
                  <button
                    onClick={() => setIsMyQrOpen(true)}
                    style={{ flex: 1, padding: '10px 12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    <span>📱</span>
                    <span>{t('myQrCode')}</span>
                  </button>
                  <button
                    onClick={() => setIsScanQrOpen(true)}
                    style={{ flex: 1, padding: '10px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    <span>📷</span>
                    <span>{t('scanQrCode')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleOpenDataTransferModal}
                  style={{ width: '100%', padding: '9px 12px', background: '#ffffff', color: PIN_BLUE_COLOR, border: `1px solid ${PIN_BLUE_COLOR}`, borderRadius: '10px', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}
                >
                  🔄 機種変更・削除時のデータ引き継ぎ（バックアップ・復元）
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
                    }}
                  >
                    {tab === 'posts' ? t('tabPosts') : tab === 'timeline' ? t('tabTimeline') : tab === 'saved' ? t('tabSaved') : tab === 'badges' ? t('tabBadges') : t('tabFriends')}
                  </button>
                ))}
              </div>

              {profileSubTab === 'posts' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '6px' }}>
                  {mySpots.map((s) => (
                    <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ height: '100px', borderRadius: '10px', overflow: 'hidden', cursor: 'pointer', background: '#000', position: 'relative' }}>
                      {s.fileType === 'video' ? (
                        <video src={s.fileUrl} autoPlay loop muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <img
                          src={resolveMediaSrc(s.thumbUrl, s.fileUrl)}
                          alt={s.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          loading="lazy"
                        />
                      )}
                    </div>
                  ))}
                  {mySpots.length === 0 && (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>
                      投稿したスポットがありません 📸
                    </div>
                  )}
                </div>
              )}

              {profileSubTab === 'timeline' && (
                <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0', position: 'relative' }}>
                  {/* 旅のログ カレンダー月間サマリー */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '12px' }}>
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>📸 {calendarYear}年{calendarMonth}月の投稿数</div>
                      <div style={{ fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{monthlyLogSummary.postCount}件</div>
                    </div>
                    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>🌍 記録した国・エリア数</div>
                      <div style={{ fontSize: '16px', fontWeight: '900', color: '#10b981' }}>{monthlyLogSummary.countryCount}カ国</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => handleStepCalendarMonth(-1)}
                      aria-label="前の月へ"
                      style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                    >
                      ◀
                    </button>
                    <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 'bold', textAlign: 'center' }}>🗓️ 旅のログ カレンダー</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                      {(calendarYear !== currentActualYear || calendarMonth !== currentActualMonth) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCalendarYear(currentActualYear);
                            setCalendarMonth(currentActualMonth);
                          }}
                          style={{ padding: '4px 8px', borderRadius: '8px', border: `1px solid ${PIN_BLUE_COLOR}`, background: '#f0f9ff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '10px', cursor: 'pointer' }}
                        >
                          今月
                        </button>
                      )}
                      {isViewingPastMonth ? (
                        <button
                          type="button"
                          onClick={() => handleStepCalendarMonth(1)}
                          aria-label="次の月へ"
                          style={{ width: '32px', height: '32px', borderRadius: '8px', border: `1px solid ${PIN_BLUE_COLOR}`, background: '#f0f9ff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          ▶
                        </button>
                      ) : (
                        <div style={{ width: '32px', height: '32px' }} />
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginBottom: '14px' }}>
                    <select
                      value={calendarYear}
                      onChange={(e) => setCalendarYear(Number(e.target.value))}
                      style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 'bold', fontSize: '13px' }}
                    >
                      {[2024, 2025, 2026, 2027, 2028].map(y => (
                        <option key={y} value={y}>{y}年</option>
                      ))}
                    </select>
                    <select
                      value={calendarMonth}
                      onChange={(e) => setCalendarMonth(Number(e.target.value))}
                      style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 'bold', fontSize: '13px' }}
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                        <option key={m} value={m}>{m}月</option>
                      ))}
                    </select>
                  </div>

                  {(() => {
                    const year = calendarYear;
                    const month = calendarMonth - 1;
                    const firstDayIndex = new Date(year, month, 1).getDay();
                    const daysInMonth = new Date(year, month + 1, 0).getDate();

                    const postMap = new Map<string, Spot>();
                    mySpots.forEach(s => {
                      const normMain = normalizeDateKey(s.createdAt);
                      if (normMain) postMap.set(normMain, s);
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
                      <div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', textAlign: 'center', marginBottom: '6px', fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>
                          <div>日</div><div>月</div><div>火</div><div>水</div><div>木</div><div>金</div><div>土</div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
                          {daysArray.map((item, idx) => {
                            if (!item) return <div key={idx} style={{ height: '44px' }}></div>;
                            return (
                              <div
                                key={idx}
                                onClick={() => {
                                  if (item.spot) {
                                    setSelectedCalendarDate(item.dateStr);
                                  } else {
                                    showToast('この日の投稿はありません');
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
                                      src={resolveMediaSrc(item.spot.thumbUrl, item.spot.fileUrl)}
                                      alt="thumb"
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
                      </div>
                    );
                  })()}
                </div>
              )}

              {profileSubTab === 'saved' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '6px' }}>
                  {savedSpots.map((s) => (
                    <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ height: '100px', borderRadius: '10px', overflow: 'hidden', cursor: 'pointer', background: '#000', position: 'relative' }}>
                      {s.fileType === 'video' ? (
                        <video src={s.fileUrl} autoPlay loop muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <img
                          src={resolveMediaSrc(s.thumbUrl, s.fileUrl)}
                          alt={s.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          loading="lazy"
                        />
                      )}
                    </div>
                  ))}
                  {savedSpots.length === 0 && (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>
                      保存したスポットがありません ❤️
                    </div>
                  )}
                </div>
              )}

              {profileSubTab === 'badges' && (
                <div style={{ padding: '16px', background: '#f8fafc', borderRadius: '12px', textAlign: 'center', color: '#64748b', fontSize: '12px', border: '1px solid #e2e8f0' }}>
                  🏅 獲得称号: {userRank.title}
                </div>
              )}

              {profileSubTab === 'friends' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 'bold' }}>👥 フレンド ({friendsList.length})</span>
                    <button onClick={() => setIsScanQrOpen(true)} style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                      📷 QR / ID追加
                    </button>
                  </div>

                  {/* フレンドコード（ID）手入力フォーム */}
                  <div style={{ display: 'flex', gap: '6px', background: '#f8fafc', padding: '8px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                    <input
                      type="text"
                      placeholder="⌨️ フレンドID（ユーザー名）を入力して追加"
                      value={manualFriendIdInput}
                      onChange={(e) => setManualFriendIdInput(e.target.value)}
                      style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '13px', outline: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => handleAddFriendById(manualFriendIdInput)}
                      style={{ padding: '7px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', flexShrink: 0 }}
                    >
                      追加
                    </button>
                  </div>

                  {friendsList.map((f) => (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFriend(f)}
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', cursor: 'pointer' }}
                    >
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '14px', flexShrink: 0 }}>
                        {f.name.charAt(0)}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '13px', fontWeight: 'bold' }}>{f.name}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{f.bio}</div>
                      </div>
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>›</span>
                    </div>
                  ))}
                  {friendsList.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '12px' }}>
                      まだフレンドがいません。QRコードまたはID手入力で追加しよう！ 📱
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ボトムナビゲーション */}
        {!isMultiPostsModalOpen && !isModeSelectScreenOpen && (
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
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('profile'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'profile' ? 'bold' : 'normal', color: currentTab === 'profile' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
              <span style={{ fontSize: '20px' }}>👤</span><span>{t('profile')}</span>
            </button>
          </nav>
        )}

        {isSettingsOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 6000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', borderRadius: '20px', maxWidth: '400px', width: '100%', maxHeight: '85vh', overflowY: 'auto', touchAction: 'pan-y' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>{t('settings')}</h3>
                <button onClick={() => setIsSettingsOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsSettingsOpen(false);
                  handleOpenDataTransferModal();
                }}
                style={{ width: '100%', padding: '10px 12px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '12px', textAlign: 'left' }}
              >
                🔄 データ引き継ぎ（機種変更・削除時のバックアップ/復元）
              </button>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('langSetting')}</label>
                <select
                  value={userLangCode}
                  onChange={(e) => setUserLangCode(e.target.value)}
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
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('baseCountrySetting')}</label>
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
                        <span>ID: {uid}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setBlockedUsers((prev) => prev.filter((id) => id !== uid));
                            showToast('ブロックを解除しました');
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
                  📖 {t('guideTitle')}
                </button>
                <button
                  onClick={() => setIsEulaModalOpen(true)}
                  style={{ padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'left' }}
                >
                  📜 {t('eulaTitle')}
                </button>
                <a
                  href="mailto:wap.support.official@gmail.com?subject=【wap】お問い合わせ"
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
                  onClick={() => {
                    if (window.confirm('⚠️ 本当にアカウントおよびすべてのデータを削除しますか？')) {
                      localStorage.clear();
                      setSpots([]);
                      setBlockedUsers([]);
                      setReportedSpotIds([]);
                      setReportedCommentIds([]);
                      setIsOnboarding(true);
                      setIsSettingsOpen(false);
                      showToast('🗑️ アカウントを削除しました');
                    }
                  }}
                  style={{ padding: '10px', background: '#fef2f2', color: '#ef4444', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'center' }}
                >
                  {t('deleteAccountBtn')}
                </button>
              </div>

              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  showToast('⚙️ 設定を保存しました！');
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
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y' }}>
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
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y', whiteSpace: 'pre-line', fontSize: '13px', lineHeight: '1.6' }}>
              {t('guideFullText')}
              <button onClick={() => setIsGuideModalOpen(false)} style={{ width: '100%', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', marginTop: '16px' }}>
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {/* 詳細モーダル */}
        {selectedSpot && (
          <div className="scrollable-content" style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 2000, display: 'flex', flexDirection: 'column', overflowY: 'auto', boxSizing: 'border-box', touchAction: 'pan-y', paddingBottom: '90px' }}>
            <div style={{ height: '48px', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, background: '#ffffff', zIndex: 10, boxSizing: 'border-box', gap: '6px' }}>
              <button onClick={() => setSelectedSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}>
                ← 戻る
              </button>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {isMyOwnedSpot(selectedSpot) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStartEditMySpot(selectedSpot)}
                      style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      ✏️ 編集
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMySpot(selectedSpot.id)}
                      style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      🗑️ 削除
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
                        onClick={() => handleBlockUser(selectedSpot.userId)}
                        style={{ background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        {t('blockUser')}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div style={{ padding: '16px', maxWidth: '600px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
              <div
                onClick={() => {
                  if (selectedSpot.mediaList && selectedSpot.mediaList.length > 1) {
                    setActiveMediaIndex((prev) => (prev + 1) % selectedSpot.mediaList!.length);
                  }
                }}
                style={{ width: '100%', height: '280px', background: '#000', borderRadius: '16px', overflow: 'hidden', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', cursor: selectedSpot.mediaList && selectedSpot.mediaList.length > 1 ? 'pointer' : 'default' }}
              >
                {(() => {
                  const currentMedia = selectedSpot.mediaList && selectedSpot.mediaList[activeMediaIndex]
                    ? selectedSpot.mediaList[activeMediaIndex]
                    : { fileUrl: selectedSpot.fileUrl, fileType: selectedSpot.fileType };
                  return currentMedia.fileType === 'video' ? (
                    <video src={currentMedia.fileUrl} controls autoPlay loop muted={false} playsInline style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  ) : (
                    <img
                      src={resolveMediaSrc(currentMedia.fileUrl, selectedSpot.fileUrl)}
                      alt={selectedSpot.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  );
                })()}

                {selectedSpot.mediaList && selectedSpot.mediaList.length > 1 && (
                  <div style={{ position: 'absolute', bottom: '10px', background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold' }}>
                    📷 {activeMediaIndex + 1} / {selectedSpot.mediaList.length} (タップして次の写真へ)
                  </div>
                )}
              </div>

              {/* 現在地・マップ中心からの距離＆場所バッジ */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', background: '#f8fafc', padding: '8px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '10px', fontSize: '12px' }}>
                <span style={{ fontWeight: 'bold', color: '#0f172a' }}>
                  📍 {selectedSpot.cityName} ・ 投稿者: {selectedSpot.userName}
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
                    padding: '12px',
                    background: '#10b981',
                    color: '#fff',
                    borderRadius: '12px',
                    fontWeight: 'bold',
                    fontSize: '13px',
                    textDecoration: 'none',
                    boxSizing: 'border-box'
                  }}
                >
                  <span>🧭</span>
                  <span>{t('openGoogleMaps')}</span>
                </a>

                <button
                  onClick={() => handleToggleLike(selectedSpot.id)}
                  style={{
                    flex: 1,
                    padding: '12px',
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
                  <span style={{ color: '#f43f5e' }}>❤️</span>
                  <span>{selectedSpot.savedCount}</span>
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold' }}>
                  {selectedSpot.mediaList && selectedSpot.mediaList[activeMediaIndex]?.title ? selectedSpot.mediaList[activeMediaIndex].title : selectedSpot.title}
                </h2>
                <button
                  onClick={() => handleTranslateDescription(selectedSpot.id, selectedSpot.mediaList?.[activeMediaIndex]?.description || selectedSpot.description)}
                  style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, border: 'none', borderRadius: '16px', padding: '6px 14px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  {t('translate')}
                </button>
              </div>

              <p style={{ fontSize: '13px', color: '#334155', lineHeight: '1.6', whiteSpace: 'pre-wrap', marginBottom: '12px' }}>
                {translatedDescriptions[selectedSpot.id] || (selectedSpot.mediaList?.[activeMediaIndex]?.description || selectedSpot.description)}
              </p>

              {inferSpotSeasonalTags(selectedSpot).length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
                  {inferSpotSeasonalTags(selectedSpot).map((st) => (
                    <span key={st} style={{ fontSize: '11px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', padding: '4px 10px', borderRadius: '14px', fontWeight: 'bold' }}>
                      🌿 {st}
                    </span>
                  ))}
                </div>
              )}

              {(selectedSpot.hasParking || selectedSpot.isPetFriendly) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
                  {selectedSpot.hasParking && (
                    <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                      🅿️ 駐車場ありスポット
                    </div>
                  )}
                  {selectedSpot.isPetFriendly && (
                    <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                      🐕 ペットOKスポット
                    </div>
                  )}
                </div>
              )}

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '16px', marginBottom: '20px' }}>
                {(() => {
                  const visibleDetailComments = (selectedSpot.comments || []).filter((c) => isCommentVisibleForUser(c));
                  return (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                        <h3 style={{ fontSize: '14px', fontWeight: 'bold', margin: 0 }}>
                          💬 コメント ({visibleDetailComments.length})
                        </h3>
                        {replyTargetUser && (
                          <span onClick={() => setReplyTargetUser(null)} style={{ color: '#ef4444', fontSize: '11px', cursor: 'pointer' }}>返信先: @{replyTargetUser} (解除 ✕)</span>
                        )}
                      </div>

                      <div className="scrollable-content" style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px', touchAction: 'pan-y' }}>
                        {visibleDetailComments.map((c) => {
                          const isMyComment = (c.userId && myOwnerIds.has(c.userId)) || c.userName === userName;
                          return (
                            <div
                              key={c.id}
                              style={{ background: replyTargetUser === c.userName ? '#e0f2fe' : '#f8fafc', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                                <span
                                  onClick={() => setReplyTargetUser(c.userName)}
                                  style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, cursor: 'pointer' }}
                                >
                                  {c.userName} (タップして返信)
                                </span>
                                {!isMyComment && (
                                  <div style={{ display: 'flex', gap: '4px' }}>
                                    <button
                                      type="button"
                                      onClick={() => openReportModalForComment(selectedSpot.id, c)}
                                      style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                    >
                                      🚨 通報
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleBlockUser(c.userId || c.userName)}
                                      style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                    >
                                      🚫 ブロック
                                    </button>
                                  </div>
                                )}
                              </div>
                              <div
                                onClick={() => setReplyTargetUser(c.userName)}
                                style={{ fontSize: '12px', color: '#334155', cursor: 'pointer' }}
                              >
                                {c.text}
                              </div>
                            </div>
                          );
                        })}
                        {visibleDetailComments.length === 0 && (
                          <div style={{ fontSize: '11px', color: '#64748b' }}>コメントはまだありません</div>
                        )}
                      </div>
                    </>
                  );
                })()}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder={replyTargetUser ? `@${replyTargetUser} への返信...` : t('commentPlaceholder')}
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    style={{ flex: 1, padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation' }}
                  />
                  <button
                    onClick={() => handleAddComment(selectedSpot.id)}
                    style={{ padding: '8px 16px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                  >
                    {t('commentSend')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 投稿作成モーダル */}
        {pendingUploads.length > 0 && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 4000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '20px', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '82vh', overflowY: 'auto', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box', marginBottom: '40px' }}>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold' }}>
                  📷 投稿の作成 ({currentUploadIndex + 1}/{pendingUploads.length})
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px 10px', borderRadius: '20px' }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {!userAvatar && userName.charAt(0)}
                  </div>
                  <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a' }}>{userName}</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px', touchAction: 'manipulation' }}>
                <button
                  type="button"
                  onClick={() => appendMoreMediaInputRef.current?.click()}
                  style={{ flex: 1, padding: '7px 10px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  ＋ 写真・動画を追加する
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
                    {separateCaptionsMode ? '✓ キャプションを分けて入力中' : '✏️ キャプションを分けて入力する'}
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
                style={{ width: '100%', height: '180px', borderRadius: '12px', overflow: 'hidden', background: '#ffffff', border: '1px solid #e2e8f0', marginBottom: '8px', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none' }}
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
                <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>🔍 2本指でピンチ＆ドラッグ調整（枠外は自動復帰）</span>
                <button
                  type="button"
                  onClick={resetPreviewToSafeCenter}
                  style={{ background: '#e2e8f0', border: 'none', borderRadius: '6px', padding: '0 8px', height: '28px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  位置をリセット
                </button>
              </div>

              {(currentUploadIndex === 0 || separateCaptionsMode) && (
                <>
                  {currentUploadIndex === 0 && (
                    <>
                      <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                        🏷️ スポットのカテゴリを選択
                      </label>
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
                            🌿 {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)}（撮影日: {pendingUploads[currentUploadIndex].dateTime || formatZeroPaddedDate(nowDateObj)}）の季節・自然現象タグ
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
                            {postShowAllSeasons ? '✓ 全季節表示中' : '🔄 他の季節も見る'}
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

                      <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                        🌐 反映させるマップモードを選択
                      </label>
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
                              <span>{scope === 'world' ? `🌎 ${t('world')}` : scope === 'friends' ? `👥 ${t('friends')}` : `📍 ${t('myMap')}`}</span>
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
                        <span>🅿️ 駐車場あり</span>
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
                        <span>🐕 ペットOK</span>
                      </label>
                    </div>
                    <div style={{ fontSize: '10px', color: PIN_BLUE_COLOR, marginTop: '4px', fontWeight: 'bold' }}>
                      💡 ここを記入することで、ドライブ・ペット連れユーザーからの「いいね」がつきやすくなります！
                    </div>
                  </div>

                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>スポット名（タイトル）</label>
                  <input
                    type="text"
                    placeholder="例: 絶景の展望台カフェ"
                    value={pendingUploads[currentUploadIndex].title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, title: val } : item));
                    }}
                    style={{ width: '100%', padding: '8px 10px', marginTop: '3px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                  />

                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>思い出・メモ (#タグ)</label>
                  <textarea
                    rows={2}
                    placeholder="思い出や感想を自由に入力 (#絶景)"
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
                  <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#15803d', marginBottom: '6px' }}>
                    📍 住所・場所名を検索
                  </div>
                  <input
                    type="text"
                    placeholder="住所・場所名を入力"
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
                    <input type="number" step="any" placeholder="緯度" value={manualLat} onChange={(e) => setManualLat(e.target.value)} style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }} />
                    <input type="number" step="any" placeholder="経度" value={manualLon} onChange={(e) => setManualLon(e.target.value)} style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }} />
                  </div>
                </div>
              )}

              {currentUploadIndex > 0 && !separateCaptionsMode && (
                <div style={{ background: '#f0fdf4', padding: '10px 12px', borderRadius: '10px', border: '1px solid #bbf7d0', marginBottom: '12px', fontSize: '12px', color: '#15803d', fontWeight: 'bold' }}>
                  ✓ 1枚目の場所・キャプション・モード設定を引き継ぎます（上で2枚目以降も微調整できます）
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', touchAction: 'manipulation' }}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setPendingUploads([])}
                  style={{ flex: 1, padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '10px', color: '#0f172a', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', touchAction: 'manipulation' }}
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmPost}
                  style={{ flex: 2, padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: isSubmitting ? 'not-allowed' : 'pointer', touchAction: 'manipulation' }}
                >
                  {isSubmitting
                    ? '保存中...'
                    : currentUploadIndex + 1 < pendingUploads.length
                      ? (separateCaptionsMode ? '次の写真のキャプションへ ➡️' : '次の写真の微調整へ ➡️')
                      : 'マップに反映する 🚀'}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </>
  );
}
