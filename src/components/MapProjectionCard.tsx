import { useEffect, useState } from "react";
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from "@vis.gl/react-google-maps";
import { ExternalLink, Layers, Loader2, MapPin, X } from "lucide-react";
import type { MapCardData, ThemePalette } from "../types/assistant";

interface MapProjectionCardProps {
  card: MapCardData;
  palette: ThemePalette;
  mapsApiReady: boolean;
  onDismiss: (id: string) => void;
}

function CameraController({
  center,
  zoom,
}: {
  center: { lat: number; lng: number };
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    map.setZoom(zoom);
  }, [map, center, zoom]);
  return null;
}

export function MapProjectionCard({
  card,
  palette,
  mapsApiReady,
  onDismiss,
}: MapProjectionCardProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mapType, setMapType] = useState<"roadmap" | "satellite" | "hybrid" | "terrain">(
    card.mapType || "roadmap"
  );

  const activePlace = card.places[selectedIndex] ?? card.places[0];

  return (
    <div>
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
          <h3 className="font-display text-sm font-semibold text-white truncate">
            {card.title || activePlace?.name || card.query}
          </h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              setMapType((prev) => (prev === "hybrid" ? "roadmap" : "hybrid"))
            }
            title="Toggle Satellite / Vector Map"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDismiss(card.id)}
            aria-label="Dismiss map card"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {card.loading ? (
        <div className="h-52 w-full rounded-lg border border-white/10 bg-black/50 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2
            className="w-5 h-5 animate-spin"
            style={{ color: palette.accentHex }}
          />
          <span>Resolving verified Google Maps coordinates...</span>
        </div>
      ) : card.error || !activePlace ? (
        <div className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-3 text-xs text-rose-200">
          {card.error ?? `No coordinates found for "${card.query}".`}
        </div>
      ) : (
        <>
          <div className="h-52 w-full rounded-lg overflow-hidden border border-white/15 bg-black/60">
            {mapsApiReady ? (
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: activePlace.lat, lng: activePlace.lng }}
                defaultZoom={card.zoom || 13}
                mapTypeId={mapType}
                colorScheme="DARK"
                gestureHandling="greedy"
                disableDefaultUI={true}
                internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                className="w-full h-full"
              >
                <CameraController
                  center={{ lat: activePlace.lat, lng: activePlace.lng }}
                  zoom={card.zoom || 13}
                />
                {card.places.map((place, idx) => (
                  <AdvancedMarker
                    key={place.id}
                    position={{ lat: place.lat, lng: place.lng }}
                    title={place.name}
                    onClick={() => setSelectedIndex(idx)}
                  >
                    <Pin
                      background={idx === selectedIndex ? palette.accentHex : "#1e293b"}
                      borderColor="#ffffff"
                      glyphColor={idx === selectedIndex ? "#020617" : "#f8fafc"}
                    />
                  </AdvancedMarker>
                ))}
              </GoogleMap>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-xs text-slate-300 gap-1.5">
                <MapPin className="w-5 h-5" style={{ color: palette.accentHex }} />
                <p className="font-medium text-white">{activePlace.name}</p>
                <p className="text-[11px] font-mono-hud text-slate-400">
                  {activePlace.lat.toFixed(4)}, {activePlace.lng.toFixed(4)}
                </p>
              </div>
            )}
          </div>

          {card.places.length > 1 && (
            <div className="mt-2 flex gap-1.5 overflow-x-auto hud-scrollbar pb-1">
              {card.places.map((place, idx) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`px-2 py-1 rounded-md text-[10px] font-mono-hud whitespace-nowrap border transition-colors cursor-pointer ${
                    idx === selectedIndex
                      ? `${palette.bgSoftClass} ${palette.textClass} ${palette.borderClass}`
                      : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
                  }`}
                >
                  {place.name}
                </button>
              ))}
            </div>
          )}

          <div className="mt-2 flex items-start justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-medium text-slate-100 truncate">{activePlace.name}</p>
              {activePlace.address && (
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {activePlace.address}
                </p>
              )}
            </div>
            {activePlace.googleMapsUri && (
              <a
                href={activePlace.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/15 text-[10px] font-mono-hud text-slate-200 transition-colors"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </>
      )}
    </div>
  );
}
