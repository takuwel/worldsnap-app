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

// 国ごとに実際に見られる季節・自然現象のタグID定義（日本にはオーロラを含めない）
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

function doesSpotMatchBaseSeason(spot: Spot, targetSeason: SeasonKey, countryCode: string): boolean {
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
    visited: '訪問国',
    posts: '投稿',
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
2. 各投稿や個別コメント、タイムライン・詳細画面には理由選択式の「通報」機能および悪質ユーザーの「ブロック（🚫）」機能、設定画面からの「アカウント削除（退会）」機能、ならびにお問い合わせ窓口（wap.support.official@gmail.com）を完備しています。`,
    guideFullText: `📖【wap（ワップ）アップグレード操作ガイド】

1️⃣ **マップの探索・ピン絞り込み・国×季節フィルター**
- 「ピンを絞り込む」から全6モード（景色・グルメ・雨の日・カフェ・温泉・ショッピング）や「🐕 ペットOK」「🅿️ 駐車場あり」に加え、**選択中の国×撮影日/現在の季節に応じた自然現象タグ**や**ベースマップの今の季節に合わせる**フィルタリングができます。
- 日本で春に撮った写真なら「桜・お花見」「新緑」「蛍（ほたる）」などの候補が表示され、その国で見えない現象は表示されません。

2️⃣ **写真・動画の投稿・編集・削除**
- 「📷＋ 写真/動画を追加」から写真や動画を選ぶと、撮影日（EXIF）と国に応じた季節・自然現象タグが自動で選ばれます。
- 自分の投稿は詳細画面の「✏️ 編集」「🗑️ 削除」からいつでも修正や削除ができます。

3️⃣ **機種変更・アプリ削除時のデータ引き継ぎ**
- 設定メニュー（☰）またはマイページの「データ引き継ぎ（バックアップ・復元）」から、全データをコード（JSON）としてコピー・保存し、新しい端末や再インストール後に貼り付けて復元できます。`
  },
  en: {
    step1Title: 'Step 1: Select Language', step1Desc: 'Choose your preferred language.', step2Title: 'Step 2: Select Base Country', step2Desc: 'Choose your main country for the initial map.', step3Title: 'Step 3: Create Profile', step3TitleEula: 'Step 4: Terms & Location Policy', next: 'Next', back: 'Back', startApp: '🚀 Start wap', eulaAgree: 'I agree to the Terms & Location Policy (Required)', map: 'Map', feed: 'Timeline', ranking: 'Ranking', profile: 'Profile', addPhoto: 'Add Photo / Video', exportMap: 'Save Map', filterBtn: 'Filter Pins', selectedModesLabel: 'Selected Modes', clearModesBtn: 'Clear', view: 'View', gourmet: 'Gourmet', rain: 'Rainy', cafe: 'Cafe', onsen: 'Onsen', shopping: 'Shopping', petOk: 'Pets OK', parkingOk: 'Parking', myMap: 'My Map', friends: 'Friends', world: 'World', openGoogleMaps: '🧭 Navigate with Google Maps', visited: 'Countries', posts: 'Posts', searchPlaceholder: '🔍 Search city, place, #tag', countrySearchPlaceholder: '🔍 Search country name', settings: '⚙️ Settings', langSetting: '🌐 Display Language', mapColorSetting: '🎨 Map Color', mapColorWhite: '⬜ White', mapColorDark: '⬛ Dark', mapColorBase: '🌿 Natural', baseCountrySetting: '📍 Base Country', blockListTitle: '🚫 Blocked Users', eulaTitle: '📜 Terms & Policy (EULA)', guideTitle: '📖 How to Use', translate: '🌐 Translate', close: 'Close', tabPosts: '📸 Posts', tabTimeline: '📅 Log', tabSaved: '❤️ Saved', tabBadges: '🏅 Badges', tabFriends: '👥 Friends', reportSpot: '🚨 Report post', blockUser: '🚫 Block user', supportContactBtn: '✉️ Contact Support (wap.support.official@gmail.com)', scopeWorld: '🌎 World', scopeFriends: '👥 Friends', scopeMy: '📍 My Map', deleteAccountBtn: '⚠️ Delete Account', commentPlaceholder: '💬 Write a comment...', commentSend: 'Send', myQrCode: '📱 My QR Code', scanQrCode: '📷 Scan QR Code', retryBtn: '🔄 Retry', eulaFullText: `[wap Terms of Service & Location Policy]\nZero tolerance for objectionable UGC. Contact: wap.support.official@gmail.com`, guideFullText: `[wap User Guide]`
  },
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
  AU: { names: { ja: 'オーストラリア', en: 'Australia', ko: '호주', zh: '澳大利亚' }, flag: '🇦🇺', region: '🦘 オセアニア', lat: -25.2744, lon: 133.7751, zoom: 4 },
  NZ: { names: { ja: 'ニュージーランド', en: 'New Zealand', ko: '뉴질랜드', zh: '新西兰' }, flag: '🇳🇿', region: '🦘 オセアニア', lat: -40.9006, lon: 174.8860, zoom: 5 },
  ZA: { names: { ja: '南アフリカ', en: 'South Africa', ko: '남아프리카', zh: '南非' }, flag: '🇿🇦', region: '🦁 アフリカ', lat: -30.5595, lon: 22.9375, zoom: 5 },
  EG: { names: { ja: 'エジプト', en: 'Egypt', ko: '이집트', zh: '埃及' }, flag: '🇪🇬', region: '🦁 アフリカ', lat: 26.8206, lon: 30.8025, zoom: 6 },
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

  const [reportTargetInfo, setReportTargetInfo] = useState<{
    spotId: string;
    commentId?: string;
    targetTitle: string;
    targetUserName: string;
  } | null>(null);
  const [selectedReportReason, setSelectedReportReason] = useState<ReportReasonId>('spam_scam');
  const [reportDetailNote, setReportDetailNote] = useState<string>('');

  const [editingSpot, setEditingSpot] = useState<Spot | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editDescription, setEditDescription] = useState<string>('');
  const [editCategory, setEditCategory] = useState<ViewCategory>('view');
  const [editHasParking, setEditHasParking] = useState<boolean>(false);
  const [editIsPetFriendly, setEditIsPetFriendly] = useState<boolean>(false);
  const [editSeasonalTags, setEditSeasonalTags] = useState<string[]>([]);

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
        if (!doesSpotMatchBaseSeason(s, currentCountrySeason, userCountry)) return false;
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
        }
      } catch {}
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
      showToast(`📸 ${addedList.length}件を追加しました`);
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
          ? '📍 マップにピンを反映＆みんなと共有しました！🚀'
          : '📍 ローカルに反映しました（通信復帰時に自動共有されます）'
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
      });

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(24, canvas.height - 64, 120, 40);
        ctx.fillStyle = PIN_BLUE_COLOR;
        ctx.textBaseline = 'middle';
        ctx.fillText('🗺️ wap', 42, canvas.height - 43);
      }

      canvas.toBlob((blob) => {
        if (!blob) {
          showToast('❌ 保存に失敗しました');
          return;
        }
        const fileName = `wap-${userCountry}-${Date.now()}.png`;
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
    } catch {
      showToast('❌ 画像生成に失敗しました');
    }
  };

  const themeAccent = mapTheme === 'dark' ? '#38bdf8' : mapTheme === 'pastel' ? '#d97706' : PIN_BLUE_COLOR;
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
        <meta name="theme-color" content="#ffffff" />
        <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js" async></script>
      </head>

      <div style={{ background: '#ffffff', color: '#0f172a', height: '100dvh', maxHeight: '100dvh', width: '100vw', maxWidth: '100vw', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'fixed', inset: 0, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', userSelect: 'none', WebkitUserSelect: 'none', touchAction: currentTab === 'map' ? 'auto' : 'pan-y', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        {warningMessage && (
          <div style={{ position: 'fixed', top: 0, insetInline: 0, background: '#ef4444', color: '#fff', padding: '12px 16px', zIndex: 999999, fontSize: '13px', fontWeight: 'bold', textAlign: 'center' }}>
            {warningMessage}
          </div>
        )}

        {(isOffline || networkErrorNotice) && (
          <div style={{ position: 'fixed', top: warningMessage ? '44px' : '8px', left: '12px', right: '12px', maxWidth: '460px', margin: '0 auto', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '8px 12px', borderRadius: '14px', zIndex: 99998, fontSize: '11px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span>📡 {networkErrorNotice || 'オフラインまたは通信が不安定です。'}</span>
            <button
              type="button"
              disabled={isRetryingNetwork}
              onClick={handleRetryNetwork}
              style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '6px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
            >
              {isRetryingNetwork ? '...' : t('retryBtn')}
            </button>
          </div>
        )}

        {toastMessage && (
          <div style={{ position: 'fixed', top: '14px', left: '50%', transform: 'translateX(-50%)', background: 'rgba(15,23,42,0.94)', color: '#fff', padding: '10px 20px', borderRadius: '30px', zIndex: 99999, fontSize: '13px', fontWeight: 'bold' }}>
            {toastMessage}
          </div>
        )}

        <input type="file" ref={profileAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={onboardingAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
        <input type="file" ref={appendMoreMediaInputRef} accept="image/*,video/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />

        {/* データ引き継ぎ（機種変更・削除時のバックアップ＆復元）モーダル */}
        {isTransferModalOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100007, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '420px', width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px', boxSizing: 'border-box' }}>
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

        {/* 投稿編集モーダル */}
        {editingSpot && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100006, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '20px', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✏️ 投稿内容を編集する</h3>
                <button type="button" onClick={() => setEditingSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
              </div>
              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>スポット名</label>
              <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '10px', boxSizing: 'border-box' }} />
              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>思い出・メモ (#タグ)</label>
              <textarea rows={3} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '12px', boxSizing: 'border-box' }} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
                {ALL_MODES.map(({ cat, emoji, labelKey }) => {
                  const active = editCategory === cat;
                  return (
                    <button key={cat} type="button" onClick={() => setEditCategory(cat)} style={{ padding: '8px 4px', borderRadius: '10px', border: `2px solid ${active ? PIN_BLUE_COLOR : '#e2e8f0'}`, background: active ? '#f0f9ff' : '#ffffff', color: active ? PIN_BLUE_COLOR : '#64748b', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}>
                      {emoji} {t(labelKey)}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: '16px', marginBottom: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold' }}>
                  <input type="checkbox" checked={editHasParking} onChange={(e) => setEditHasParking(e.target.checked)} />
                  <span>🅿️ 駐車場あり</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold' }}>
                  <input type="checkbox" checked={editIsPetFriendly} onChange={(e) => setEditIsPetFriendly(e.target.checked)} />
                  <span>🐕 ペットOK</span>
                </label>
              </div>
              <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '14px' }}>
                <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a', marginBottom: '6px' }}>🌿 季節・自然現象タグ</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', maxHeight: '110px', overflowY: 'auto' }}>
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
                <button type="button" onClick={() => setEditingSpot(null)} style={{ flex: 1, padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>キャンセル</button>
                <button type="button" onClick={handleSaveEditedSpot} style={{ flex: 2, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>変更を保存する ✓</button>
              </div>
            </div>
          </div>
        )}

        {/* 通報モーダル */}
        {reportTargetInfo && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.68)', zIndex: 100005, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px' }}>
            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>🚨 通報</h3>
                <button type="button" onClick={() => setReportTargetInfo(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
              </div>
              <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#475569' }}>
                対象: <b>{reportTargetInfo.targetTitle}</b>（{reportTargetInfo.targetUserName}）
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
                {REPORT_REASONS.map((r) => {
                  const active = selectedReportReason === r.id;
                  return (
                    <button key={r.id} type="button" onClick={() => setSelectedReportReason(r.id)} style={{ padding: '9px 12px', borderRadius: '10px', border: `1.5px solid ${active ? '#dc2626' : '#e2e8f0'}`, background: active ? '#fef2f2' : '#ffffff', color: active ? '#b91c1c' : '#0f172a', fontSize: '12px', fontWeight: 'bold', textAlign: 'left', cursor: 'pointer' }}>
                      {r.label} {active ? '✓' : ''}
                    </button>
                  );
                })}
              </div>
              <input type="text" maxLength={120} placeholder="補足メモ（任意）" value={reportDetailNote} onChange={(e) => setReportDetailNote(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', marginBottom: '14px', boxSizing: 'border-box' }} />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" onClick={() => setReportTargetInfo(null)} style={{ flex: 1, padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>キャンセル</button>
                <button type="button" onClick={handleSubmitReportWithReason} style={{ flex: 2, padding: '10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>通報して非表示にする</button>
              </div>
            </div>
          </div>
        )}

        {/* ピン絞り込み画面（モード＋ベースマップの今の季節連動＋🅿️/🐕＋国×季節・自然現象） */}
        {isModeSelectScreenOpen && (
          <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100002, display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: '24px' }}>
            <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0' }}>
              <button type="button" onClick={() => setIsModeSelectScreenOpen(false)} style={{ background: '#f1f5f9', border: 'none', borderRadius: '10px', padding: '7px 12px', fontSize: '15px', fontWeight: '900', cursor: 'pointer' }}>←</button>
              <div style={{ fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('filterBtn')}</div>
              <button type="button" onClick={handleClearCategoryFilter} style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '10px', padding: '6px 12px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>{t('clearModesBtn')}</button>
            </div>
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* ベースマップの今の季節に合わせた投稿絞り込み切替 */}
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
                    <button key={cat} type="button" onClick={() => toggleCategoryFilter(cat)} style={{ padding: '14px 12px', borderRadius: '14px', border: `2px solid ${isSelected ? PIN_BLUE_COLOR : '#e2e8f0'}`, background: isSelected ? '#f0f9ff' : '#ffffff', color: isSelected ? PIN_BLUE_COLOR : '#334155', fontWeight: '900', fontSize: '13px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{emoji} {t(labelKey)}</span>
                      <span>{isSelected ? '✓' : ''}</span>
                    </button>
                  );
                })}
                <button type="button" onClick={() => setFilterPetOk((prev) => !prev)} style={{ padding: '14px 12px', borderRadius: '14px', border: `2px solid ${filterPetOk ? '#16a34a' : '#e2e8f0'}`, background: filterPetOk ? '#f0fdf4' : '#ffffff', color: filterPetOk ? '#15803d' : '#334155', fontWeight: '900', fontSize: '13px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}>
                  <span>🐕 {t('petOk')}</span>
                  <span>{filterPetOk ? '✓' : ''}</span>
                </button>
                <button type="button" onClick={() => setFilterParkingOk((prev) => !prev)} style={{ padding: '14px 12px', borderRadius: '14px', border: `2px solid ${filterParkingOk ? '#16a34a' : '#e2e8f0'}`, background: filterParkingOk ? '#f0fdf4' : '#ffffff', color: filterParkingOk ? '#15803d' : '#334155', fontWeight: '900', fontSize: '13px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}>
                  <span>🅿️ {t('parkingOk')}</span>
                  <span>{filterParkingOk ? '✓' : ''}</span>
                </button>
              </div>

              <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: '900' }}>
                    {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)} × {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].emoji} {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].label}（{currentActualMonth}月基準）
                  </div>
                  <button type="button" onClick={() => setShowOtherSeasons((prev) => !prev)} style={{ padding: '6px 10px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                    {showOtherSeasons ? '✓ 他の季節を表示中' : '🔄 他の季節も見る'}
                  </button>
                </div>
                {showOtherSeasons && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '10px' }}>
                    {ALL_SEASON_KEYS.map((sKey) => (
                      <button key={sKey} type="button" onClick={() => setActiveFilterSeason(sKey)} style={{ padding: '7px 4px', borderRadius: '10px', border: `1.5px solid ${activeFilterSeason === sKey ? PIN_BLUE_COLOR : '#cbd5e1'}`, background: activeFilterSeason === sKey ? PIN_BLUE_COLOR : '#ffffff', color: activeFilterSeason === sKey ? '#ffffff' : '#0f172a', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                        {SEASON_META[sKey].emoji} {SEASON_META[sKey].label}
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {availableFilterSeasonTags.map((tagItem) => {
                    const isPicked = selectedSeasonalTagLabels.includes(tagItem.label);
                    return (
                      <button key={`${tagItem.season}-${tagItem.id}`} type="button" onClick={() => toggleSeasonalFilterTag(tagItem.label)} style={{ padding: '7px 12px', borderRadius: '20px', border: `1.5px solid ${isPicked ? PIN_BLUE_COLOR : '#cbd5e1'}`, background: isPicked ? PIN_BLUE_COLOR : '#ffffff', color: isPicked ? '#ffffff' : '#0f172a', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                        {tagItem.emoji} {tagItem.label} {isPicked ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* オンボーディング */}
        {isOnboarding && (
          <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ background: '#ffffff', borderRadius: '24px', maxWidth: '440px', width: '100%', padding: '28px 24px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '36px' }}>🗺️</div>
              <h1 style={{ margin: '4px 0', fontSize: '24px', fontWeight: '900', color: PIN_BLUE_COLOR }}>wap</h1>
              {onboardingStep === 1 && (
                <div style={{ textAlign: 'left' }}>
                  <h3>{t('step1Title')}</h3>
                  <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '20px' }}>
                    {Object.entries(LANGUAGES).map(([code, lang]) => (
                      <div key={code} onClick={() => setUserLangCode(code)} style={{ padding: '10px 14px', borderRadius: '10px', border: `2px solid ${userLangCode === code ? PIN_BLUE_COLOR : '#e2e8f0'}`, cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}>
                        <span>{lang.flag} {lang.nativeName} ({lang.name})</span>
                        {userLangCode === code && <span>✓</span>}
                      </div>
                    ))}
                  </div>
                  <button onClick={() => setOnboardingStep(2)} style={{ width: '100%', padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>{t('next')}</button>
                </div>
              )}
              {onboardingStep === 2 && (
                <div style={{ textAlign: 'left' }}>
                  <h3>{t('step2Title')}</h3>
                  <input type="text" placeholder={t('countrySearchPlaceholder')} value={countrySearchQuery} onChange={(e) => setCountrySearchQuery(e.target.value)} style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', marginBottom: '8px', boxSizing: 'border-box' }} />
                  <div style={{ maxHeight: '180px', overflowY: 'auto', marginBottom: '20px' }}>
                    {Object.entries(filteredCountries).map(([region, countries]) => (
                      <div key={region}>
                        <div style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR }}>{region}</div>
                        {countries.map(([code, c]) => (
                          <div key={code} onClick={() => setUserCountry(code)} style={{ padding: '8px 12px', borderRadius: '8px', border: `2px solid ${userCountry === code ? PIN_BLUE_COLOR : '#e2e8f0'}`, cursor: 'pointer', marginBottom: '4px', display: 'flex', justifyContent: 'space-between' }}>
                            <span>{c.flag} {getLocalizedLabelText(c.names, userLangCode)}</span>
                            {userCountry === code && <span>✓</span>}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => setOnboardingStep(1)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>{t('back')}</button>
                    <button onClick={() => setOnboardingStep(3)} style={{ flex: 2, padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>{t('next')}</button>
                  </div>
                </div>
              )}
              {onboardingStep === 3 && (
                <div style={{ textAlign: 'left' }}>
                  <h3>{t('step3Title')}</h3>
                  <input type="text" maxLength={20} value={userName} onChange={(e) => setUserName(e.target.value)} style={{ width: '100%', padding: '10px', marginBottom: '12px', borderRadius: '10px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  <input type="text" value={userBio} onChange={(e) => setUserBio(e.target.value)} style={{ width: '100%', padding: '10px', marginBottom: '20px', borderRadius: '10px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => setOnboardingStep(2)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>{t('back')}</button>
                    <button onClick={() => setOnboardingStep(4)} style={{ flex: 2, padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>{t('next')}</button>
                  </div>
                </div>
              )}
              {onboardingStep === 4 && (
                <div style={{ textAlign: 'left' }}>
                  <h3>{t('step3TitleEula')}</h3>
                  <div onScroll={(e) => { if (e.currentTarget.scrollHeight - e.currentTarget.scrollTop <= e.currentTarget.clientHeight + 30) setHasScrolledToBottom(true); }} style={{ maxHeight: '160px', overflowY: 'auto', background: '#f8fafc', padding: '12px', borderRadius: '10px', fontSize: '11px', whiteSpace: 'pre-line', marginBottom: '10px' }}>
                    {t('eulaFullText')}
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 'bold', marginBottom: '16px' }}>
                    <input type="checkbox" disabled={!hasScrolledToBottom} checked={eulaChecked} onChange={(e) => setEulaChecked(e.target.checked)} />
                    <span>{t('eulaAgree')}</span>
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => setOnboardingStep(3)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>{t('back')}</button>
                    <button disabled={!eulaChecked || !hasScrolledToBottom} onClick={handleCompleteOnboarding} style={{ flex: 2, padding: '12px', background: (eulaChecked && hasScrolledToBottom) ? PIN_BLUE_COLOR : '#94a3b8', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>{t('startApp')}</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ヘッダー */}
        <header style={{ height: '48px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff', color: '#0f172a', borderBottom: '1px solid #e2e8f0', flexShrink: 0, zIndex: 100 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
            <button onClick={() => setIsSettingsOpen(true)} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', padding: '4px' }}>☰</button>
            <h1 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>wap</h1>
            <select value={userCountry} onChange={(e) => setUserCountry(e.target.value)} style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '3px 4px', fontSize: '11px', fontWeight: 'bold', maxWidth: '120px' }}>
              {Object.entries(COUNTRIES).map(([code, c]) => (
                <option key={code} value={code}>{c.flag} {getLocalizedLabelText(c.names, userLangCode)}</option>
              ))}
            </select>
          </div>
          <button onClick={() => setCurrentTab('profile')} style={{ width: '32px', height: '32px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : PIN_BLUE_COLOR, color: '#fff', border: 'none', fontSize: '13px', cursor: 'pointer' }}>
            {!userAvatar && '👤'}
          </button>
        </header>

        {/* メインエリア */}
        <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff' }}>
          <div style={{ display: currentTab === 'map' ? 'flex' : 'none', flexDirection: 'column', height: '100%', width: '100%', position: 'relative' }}>
            <div style={{ position: 'absolute', top: '10px', left: '12px', right: '12px', zIndex: 500, display: 'flex', flexDirection: 'column', gap: '6px', pointerEvents: 'none' }}>
              <form onSubmit={handleJumpLocationSearch} style={{ pointerEvents: 'auto', display: 'flex', gap: '8px', background: 'rgba(255,255,255,0.95)', padding: '5px 12px', borderRadius: '30px', border: '1px solid #e2e8f0' }}>
                <input type="text" placeholder={t('searchPlaceholder')} value={mapSearchKeyword} onChange={(e) => setMapSearchKeyword(e.target.value)} style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: '15px' }} />
                <button type="submit" disabled={isSearchingLocation} style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '20px', width: '28px', height: '28px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>🔍</button>
              </form>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <button type="button" onClick={() => setIsModeSelectScreenOpen(true)} style={{ pointerEvents: 'auto', padding: '6px 12px', borderRadius: '20px', border: '1px solid #e2e8f0', background: !isAllModesSelected ? PIN_BLUE_COLOR : '#ffffff', color: !isAllModesSelected ? '#ffffff' : '#0f172a', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}>
                  {filterButtonDisplayText}
                </button>
                <div style={{ pointerEvents: 'auto', background: '#ffffff', padding: '3px 8px', borderRadius: '20px', border: '1px solid #e2e8f0' }}>
                  <select value={displayScope} onChange={(e) => setDisplayScope(e.target.value as DisplayScope)} style={{ background: 'transparent', border: 'none', fontWeight: 'bold', fontSize: '11px' }}>
                    <option value="world">{t('scopeWorld')}</option>
                    <option value="friends">{t('scopeFriends')}</option>
                    <option value="my">{t('scopeMy')}</option>
                  </select>
                </div>
              </div>
            </div>

            <div ref={exportRef} style={{ flex: 1, width: '100%', height: '100%', position: 'relative' }}>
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
                    setIsMultiPostsModalOpen(true);
                  } else {
                    handleOpenSpot(spot);
                  }
                }}
                onDoubleTap={handleMapDoubleTap}
              />

              <div style={{ position: 'absolute', bottom: '95px', right: '16px', zIndex: 400, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <button onClick={() => {
                  if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        setUserGpsCoords([pos.coords.latitude, pos.coords.longitude]);
                        setTargetCenter([pos.coords.latitude, pos.coords.longitude]);
                        setTargetZoom(15);
                        showToast('🎯 現在地を取得しました');
                      },
                      () => setIsLocationGuideOpen(true)
                    );
                  }
                }} style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, fontSize: '16px', cursor: 'pointer' }}>🎯</button>
                <button onClick={handleStepZoomOut} style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, fontSize: '16px', cursor: 'pointer' }}>🪟</button>
                <button onClick={handleSaveMyMap} style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0f172a', color: '#fff', border: 'none', fontSize: '16px', cursor: 'pointer' }}>💾</button>
              </div>
            </div>

            <div style={{ position: 'absolute', bottom: '95px', left: '16px', zIndex: 450 }}>
              <label style={{ padding: '10px 18px', background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)', color: '#fff', borderRadius: '30px', fontWeight: '900', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>📷＋</span>
                <span>{t('addPhoto')}</span>
                <input type="file" accept="image/*,video/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} />
              </label>
            </div>
          </div>

          {currentTab === 'timeline' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: isAnyTimelineCommentOpen ? 'hidden' : 'auto', background: '#0f172a', display: 'flex', flexDirection: 'column', scrollSnapType: isAnyTimelineCommentOpen ? 'none' : 'y mandatory', paddingBottom: '90px' }}>
              <div style={{ position: 'sticky', top: 0, zIndex: 500, padding: '10px 16px', background: 'rgba(15,23,42,0.9)' }}>
                <input type="text" placeholder="🔍 タグやワードで検索" value={timelineSearchKeyword} onChange={(e) => setTimelineSearchKeyword(e.target.value)} style={{ width: '100%', padding: '8px 12px', borderRadius: '20px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontSize: '15px', boxSizing: 'border-box' }} />
              </div>
              {timelineSpots.map((spot) => {
                const isCommentsOpen = openCommentsForSpot[spot.id] || false;
                const visibleComments = (spot.comments || []).filter((c) => isCommentVisibleForUser(c));
                const distBadge = getSpotDistanceBadgeText(spot);
                return (
                  <div key={spot.id} onClick={() => { if (!isCommentsOpen) handleOpenSpot(spot); }} style={{ width: '100%', height: 'calc(100dvh - 48px)', scrollSnapAlign: 'start', position: 'relative', display: 'flex', flexDirection: 'column', background: '#000', flexShrink: 0 }}>
                    {spot.fileType === 'video' ? (
                      <TimelineAutoVideo src={spot.fileUrl} isMuted={isTimelineMuted} onToggleMute={() => setIsTimelineMuted((prev) => !prev)} />
                    ) : (
                      <img src={resolveMediaSrc(spot.fileUrl, spot.thumbUrl)} alt={spot.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )}
                    <div style={{ position: 'absolute', bottom: '110px', left: '16px', right: '85px', color: '#fff' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{spot.userName}</div>
                      <div style={{ fontSize: '11px', color: '#cbd5e1' }}>📍 {spot.cityName} {distBadge ? `(${distBadge})` : ''}</div>
                      <h3 style={{ margin: '4px 0', fontSize: '16px' }}>{spot.title}</h3>
                      <p style={{ margin: 0, fontSize: '12px', color: '#e2e8f0' }}>{spot.description}</p>
                    </div>
                    <div style={{ position: 'absolute', right: '16px', bottom: '140px', display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center', color: '#fff' }} onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => handleToggleLike(spot.id)} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '24px', cursor: 'pointer' }}>
                        {likedSpotIds.includes(spot.id) ? '❤️' : '🤍'}
                        <div style={{ fontSize: '11px' }}>{spot.savedCount}</div>
                      </button>
                      <button onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: !prev[spot.id] }))} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '24px', cursor: 'pointer' }}>
                        💬
                        <div style={{ fontSize: '11px' }}>{visibleComments.length}</div>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {currentTab === 'ranking' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: '90px' }}>
              <h2 style={{ fontSize: '16px', fontWeight: 'bold' }}>🏆 {t('ranking')}</h2>
              {rankingSpots.map((s, i) => (
                <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ padding: '12px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '12px', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ fontWeight: 'bold' }}>#{i + 1}</span>
                  <img src={resolveMediaSrc(s.thumbUrl, s.fileUrl)} alt={s.title} style={{ width: '50px', height: '50px', borderRadius: '8px', objectFit: 'cover' }} />
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{s.title}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {s.cityName} | ❤️ {s.savedCount} | 👀 {s.viewsCount}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {currentTab === 'profile' && (
            <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: '90px' }}>
              <div style={{ background: '#f8fafc', borderRadius: '20px', padding: '20px', border: '1px solid #e2e8f0', textAlign: 'center', marginBottom: '12px' }}>
                <h2 style={{ margin: '0 0 4px 0', fontSize: '18px' }}>{userName}</h2>
                <span style={{ fontSize: '11px', background: userRank.color, color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>{userRank.title}</span>
                <p style={{ margin: '8px 0 12px 0', fontSize: '12px', color: '#64748b' }}>{userBio}</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '12px' }}>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}><b>{mySpots.length}</b><div style={{ fontSize: '10px' }}>{t('posts')}</div></div>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}><b>{visitedCountryCount}</b><div style={{ fontSize: '10px' }}>{t('visited')}</div></div>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}><b>{totalMyViewsCount}</b><div style={{ fontSize: '10px' }}>Views</div></div>
                  <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}><b>{totalMySavedCount}</b><div style={{ fontSize: '10px' }}>Saves</div></div>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                  <button onClick={() => setIsMyQrOpen(true)} style={{ flex: 1, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>{t('myQrCode')}</button>
                  <button onClick={() => setIsScanQrOpen(true)} style={{ flex: 1, padding: '10px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}>{t('scanQrCode')}</button>
                </div>
                <button type="button" onClick={handleOpenDataTransferModal} style={{ width: '100%', padding: '9px', background: '#ffffff', color: PIN_BLUE_COLOR, border: `1px solid ${PIN_BLUE_COLOR}`, borderRadius: '10px', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}>
                  🔄 機種変更・削除時のデータ引き継ぎ（バックアップ・復元）
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '4px', marginBottom: '12px' }}>
                {(['posts', 'timeline', 'saved', 'badges', 'friends'] as const).map((tab) => (
                  <button key={tab} onClick={() => setProfileSubTab(tab)} style={{ padding: '8px 2px', borderRadius: '10px', border: '1px solid #e2e8f0', background: profileSubTab === tab ? themeAccent : '#f8fafc', color: profileSubTab === tab ? '#fff' : '#64748b', fontWeight: 'bold', fontSize: '10px', cursor: 'pointer' }}>
                    {tab === 'posts' ? t('tabPosts') : tab === 'timeline' ? t('tabTimeline') : tab === 'saved' ? t('tabSaved') : tab === 'badges' ? t('tabBadges') : t('tabFriends')}
                  </button>
                ))}
              </div>

              {profileSubTab === 'timeline' && (
                <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '12px' }}>
                    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#64748b' }}>📸 {calendarYear}年{calendarMonth}月の投稿数</div>
                      <div style={{ fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{monthlyLogSummary.postCount}件</div>
                    </div>
                    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px', textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#64748b' }}>🌍 記録した国・エリア数</div>
                      <div style={{ fontSize: '16px', fontWeight: '900', color: '#10b981' }}>{monthlyLogSummary.countryCount}カ国</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <button type="button" onClick={() => handleStepCalendarMonth(-1)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 'bold' }}>◀</button>
                    <span style={{ fontWeight: 'bold', fontSize: '13px' }}>{calendarYear}年{calendarMonth}月</span>
                    <button type="button" onClick={() => handleStepCalendarMonth(1)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 'bold' }}>▶</button>
                  </div>
                </div>
              )}

              {profileSubTab === 'friends' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '6px', background: '#f8fafc', padding: '8px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                    <input type="text" placeholder="フレンドID（ユーザー名）を入力" value={manualFriendIdInput} onChange={(e) => setManualFriendIdInput(e.target.value)} style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                    <button type="button" onClick={() => handleAddFriendById(manualFriendIdInput)} style={{ padding: '7px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>追加</button>
                  </div>
                  {friendsList.map((f) => (
                    <div key={f.id} onClick={() => setSelectedFriend(f)} style={{ padding: '10px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', cursor: 'pointer' }}>
                      <b>{f.name}</b> - {f.bio}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 設定モーダル */}
        {isSettingsOpen && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 6000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', borderRadius: '20px', maxWidth: '400px', width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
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
                style={{ width: '100%', padding: '10px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '12px', textAlign: 'left' }}
              >
                🔄 データ引き継ぎ（機種変更・削除時のバックアップ/復元）
              </button>
              <button onClick={() => setIsSettingsOpen(false)} style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' }}>
                {t('close')}
              </button>
            </div>
          </div>
        )}

        {/* 詳細モーダル */}
        {selectedSpot && (
          <div className="scrollable-content" style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 2000, overflowY: 'auto', padding: '16px', paddingBottom: '90px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <button onClick={() => setSelectedSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer' }}>← 戻る</button>
              <div style={{ display: 'flex', gap: '6px' }}>
                {isMyOwnedSpot(selectedSpot) ? (
                  <>
                    <button type="button" onClick={() => handleStartEditMySpot(selectedSpot)} style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>✏️ 編集</button>
                    <button type="button" onClick={() => handleDeleteMySpot(selectedSpot.id)} style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>🗑️ 削除</button>
                  </>
                ) : (
                  <button onClick={() => openReportModalForSpot(selectedSpot)} style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fee2e2', borderRadius: '8px', padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>{t('reportSpot')}</button>
                )}
              </div>
            </div>
            <img src={resolveMediaSrc(selectedSpot.fileUrl, selectedSpot.thumbUrl)} alt={selectedSpot.title} style={{ width: '100%', height: '240px', objectFit: 'cover', borderRadius: '14px', marginBottom: '12px' }} />
            <h2 style={{ margin: '0 0 6px 0', fontSize: '18px' }}>{selectedSpot.title}</h2>
            <p style={{ margin: '0 0 12px 0', fontSize: '13px', color: '#334155' }}>{selectedSpot.description}</p>
            <a href={`https://www.google.com/maps/search/?api=1&query=${selectedSpot.lat},${selectedSpot.lon}`} target="_blank" rel="noopener noreferrer" style={{ display: 'block', padding: '12px', background: '#10b981', color: '#fff', borderRadius: '12px', textAlign: 'center', fontWeight: 'bold', textDecoration: 'none' }}>{t('openGoogleMaps')}</a>
          </div>
        )}

        {/* 投稿作成モーダル（撮影日×国別の季節・自然現象絞り込み選択付き） */}
        {pendingUploads.length > 0 && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 4000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
            <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '20px', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '82vh', overflowY: 'auto' }}>
              <h3 style={{ margin: '0 0 10px 0' }}>📷 投稿の作成 ({currentUploadIndex + 1}/{pendingUploads.length})</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
                {ALL_MODES.map(({ cat, emoji, labelKey }) => (
                  <button key={cat} type="button" onClick={() => setPostCategory(cat)} style={{ padding: '8px 4px', borderRadius: '10px', border: `2px solid ${postCategory === cat ? themeAccent : '#e2e8f0'}`, background: postCategory === cat ? '#f0f9ff' : '#ffffff', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}>
                    {emoji} {t(labelKey)}
                  </button>
                ))}
              </div>

              {/* 写真の撮影日・国に応じた季節・自然現象絞り込み選択 */}
              <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11px', fontWeight: '900', color: '#0f172a' }}>
                    🌿 {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)}（撮影日: {pendingUploads[currentUploadIndex].dateTime || formatZeroPaddedDate(nowDateObj)}）
                  </span>
                  <button
                    type="button"
                    onClick={() => setPostShowAllSeasons((prev) => !prev)}
                    style={{ padding: '3px 8px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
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
                        }}
                      >
                        {tagItem.emoji} {tagItem.label} {selected ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input type="text" placeholder="スポット名（タイトル）" value={pendingUploads[currentUploadIndex].title} onChange={(e) => { const val = e.target.value; setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, title: val } : item)); }} style={{ width: '100%', padding: '8px 10px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
              <textarea rows={2} placeholder="思い出・メモ (#タグ)" value={pendingUploads[currentUploadIndex].description} onChange={(e) => { const val = e.target.value; setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, description: val } : item)); }} style={{ width: '100%', padding: '8px 10px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} />
              <div style={{ background: '#f0fdf4', padding: '10px', borderRadius: '10px', border: '1px solid #bbf7d0', marginBottom: '12px' }}>
                <input type="text" placeholder="住所・場所名を入力" value={addressSearchQuery} onChange={(e) => setAddressSearchQuery(e.target.value)} style={{ width: '100%', padding: '7px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '6px', boxSizing: 'border-box' }} />
                {addressSuggestions.length > 0 && (
                  <div style={{ background: '#fff', borderRadius: '8px', border: '1px solid #cbd5e1', marginBottom: '6px' }}>
                    {addressSuggestions.map((item) => (
                      <div key={item.place_id} onClick={() => handleSelectAddressSuggestion(item)} style={{ padding: '8px', fontSize: '11px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}>📍 {item.display_name}</div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input type="number" step="any" placeholder="緯度" value={manualLat} onChange={(e) => setManualLat(e.target.value)} style={{ flex: 1, padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                  <input type="number" step="any" placeholder="経度" value={manualLon} onChange={(e) => setManualLon(e.target.value)} style={{ flex: 1, padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" disabled={isSubmitting} onClick={() => setPendingUploads([])} style={{ flex: 1, padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}>キャンセル</button>
                <button type="button" disabled={isSubmitting} onClick={handleConfirmPost} style={{ flex: 2, padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}>{isSubmitting ? '保存中...' : 'マップに反映する 🚀'}</button>
              </div>
            </div>
          </div>
        )}

        {/* ボトムナビ */}
        {!isMultiPostsModalOpen && !isModeSelectScreenOpen && (
          <nav style={{ position: 'fixed', bottom: '12px', left: '16px', right: '16px', maxWidth: '420px', margin: '0 auto', height: '60px', background: 'rgba(255, 255, 255, 0.98)', border: '1px solid #cbd5e1', borderRadius: '30px', display: 'flex', justifyContent: 'space-around', alignItems: 'center', zIndex: 99999 }}>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('map'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'map' ? 'bold' : 'normal', color: currentTab === 'map' ? themeAccent : '#64748b' }}>🗺️<div>{t('map')}</div></button>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('timeline'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'timeline' ? 'bold' : 'normal', color: currentTab === 'timeline' ? themeAccent : '#64748b' }}>🗓️<div>{t('feed')}</div></button>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('ranking'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'ranking' ? 'bold' : 'normal', color: currentTab === 'ranking' ? themeAccent : '#64748b' }}>🏆<div>{t('ranking')}</div></button>
            <button onClick={() => { setSelectedSpot(null); setCurrentTab('profile'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'profile' ? 'bold' : 'normal', color: currentTab === 'profile' ? themeAccent : '#64748b' }}>👤<div>{t('profile')}</div></button>
          </nav>
        )}
      </div>
    </>
  );
}
