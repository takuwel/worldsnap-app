'use client';

import React, { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export type MapSpot = {
  id: string | number;
  lat: number;
  lon: number;
  lng?: number;
  title?: string;
  color?: string;
};

export type MapLibreMapProps<T extends MapSpot = MapSpot> = {
  spots?: T[];
  center?: [number, number] | { lat: number; lng?: number; lon?: number };
  zoom?: number;
  targetCenter?: [number, number] | { lat: number; lng?: number; lon?: number } | null;
  targetZoom?: number | null;
  pitch?: number;
  globe?: boolean;
  theme?: string;
  userLang?: string;
  baseCountryCode?: string;
  currentSeason?: string;
  isViewModeActive?: boolean;
  focusedSpotId?: string | null;
  onFocusSpot?: (id: string | null) => void;
  isVisibleTab?: boolean;
  onMapReady?: () => void;
  onMoveEnd?: (center: [number, number], zoom: number) => void;
  onSelectSpot?: (spot: T) => void;
  onSelectCluster?: (spots: T[]) => void;
  onDoubleTap?: (lat: number, lon: number) => void;
  styleUrl?: string;
  className?: string;
};

const DEFAULT_STYLE =
  process.env.NEXT_PUBLIC_MAPLIBRE_STYLE_URL ||
  'https://tiles.openfreemap.org/styles/liberty';

function toLngLat(
  c?: [number, number] | { lat: number; lng?: number; lon?: number } | null
): [number, number] {
  if (!c) return [135.5023, 34.6937];
  if (Array.isArray(c)) return [c[0], c[1]];
  const lng = typeof c.lng === 'number' ? c.lng : typeof c.lon === 'number' ? c.lon : 135.5023;
  return [lng, c.lat];
}

export default function MapLibreMap<T extends MapSpot = MapSpot>({
  spots = [],
  center,
  zoom = 2.2,
  targetCenter = null,
  targetZoom = null,
  pitch = 0,
  globe = true,
  focusedSpotId = null,
  isVisibleTab = true,
  onMapReady,
  onMoveEnd,
  onSelectSpot,
  onDoubleTap,
  styleUrl = DEFAULT_STYLE,
  className = '',
}: MapLibreMapProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Record<string, maplibregl.Marker>>({});
  const readyFiredRef = useRef<boolean>(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const ml = maplibregl as unknown as { workerUrl?: string; setWorkerUrl?: (url: string) => void };
    if (typeof ml.setWorkerUrl === "function") {
      ml.setWorkerUrl("/maplibre-gl-worker.mjs");
    } else {
      ml.workerUrl = "/maplibre-gl-worker.mjs";
    }
    const map = new maplibregl.Map({
      container,
      style: styleUrl,
      center: toLngLat(center),
      zoom,
      pitch,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

    const applyProjection = () => {
      try {
        const m = map as unknown as { setProjection?: (p: { type: string }) => void };
        if (typeof m.setProjection === 'function') {
          m.setProjection({ type: globe ? 'globe' : 'mercator' });
        }
      } catch {
        // ignore
      }
    };

    map.on('load', () => {
      applyProjection();
      map.resize();
      if (!readyFiredRef.current) {
        readyFiredRef.current = true;
        onMapReady?.();
      }
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      onMoveEnd?.([c.lat, c.lng], map.getZoom());
    });

    map.on('dblclick', (e: maplibregl.MapMouseEvent) => {
      onDoubleTap?.(e.lngLat.lat, e.lngLat.lng);
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            try {
              map.resize();
            } catch {
              // ignore
            }
          })
        : null;

    resizeObserver?.observe(container);
    mapRef.current = map;

    return () => {
      resizeObserver?.disconnect();
      Object.values(markersRef.current).forEach((marker) => marker.remove());
      markersRef.current = {};
      map.remove();
      mapRef.current = null;
      readyFiredRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

  useEffect(() => {
    if (!isVisibleTab || !mapRef.current) return;
    const t = setTimeout(() => {
      try {
        mapRef.current?.resize();
      } catch {
        // ignore
      }
    }, 60);
    return () => clearTimeout(t);
  }, [isVisibleTab]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !targetCenter) return;
    const [lng, lat] = toLngLat(targetCenter);
    map.easeTo({
      center: [lng, lat],
      zoom: typeof targetZoom === 'number' ? targetZoom : map.getZoom(),
      duration: 600,
    });
  }, [targetCenter, targetZoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentMarkers = markersRef.current;
    const nextIds = new Set(spots.map((s) => String(s.id)));

    Object.keys(currentMarkers).forEach((id) => {
      if (!nextIds.has(id)) {
        currentMarkers[id].remove();
        delete currentMarkers[id];
      }
    });

    spots.forEach((spot) => {
      const id = String(spot.id);
      const lng = typeof spot.lng === 'number' ? spot.lng : spot.lon;
      const lat = spot.lat;
      const isFocused = focusedSpotId !== null && focusedSpotId === id;

      let marker = currentMarkers[id];
      const el = marker?.getElement() ?? document.createElement('button');
      if (el instanceof HTMLButtonElement) {
        el.type = 'button';
      }
      el.title = spot.title ?? '';
      el.style.width = isFocused ? '20px' : '14px';
      el.style.height = isFocused ? '20px' : '14px';
      el.style.borderRadius = '9999px';
      el.style.border = '2px solid #ffffff';
      el.style.background = spot.color ?? (isFocused ? '#ef4444' : '#0ea5e9');
      el.style.boxShadow = '0 2px 8px rgba(0,0,0,0.35)';
      el.style.cursor = 'pointer';
      el.onclick = (ev: MouseEvent) => {
        ev.stopPropagation();
        onSelectSpot?.(spot);
      };

      if (!marker) {
        marker = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
        currentMarkers[id] = marker;
      } else {
        marker.setLngLat([lng, lat]);
      }
    });
  }, [spots, focusedSpotId, onSelectSpot]);

  return (
    <div
      ref={containerRef}
      className={`w-full h-full min-h-[calc(100dvh-120px)] ${className}`}
    />
  );
}
