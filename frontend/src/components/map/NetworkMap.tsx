'use client';

import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Site, Device } from '../../types/topology';
import Badge from '../common/Badge';
import topologyService from '../../services/topologyService';
import { HardDrive, ChevronRight } from 'lucide-react';

interface NetworkMapProps {
  sites: Site[];
  selectedSite: Site | null;
  onSelectSite: (site: Site) => void;
  onInspectNode: (deviceId: string) => void;
}

function MapController({ center }: { center: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.flyTo(center, 7, { duration: 1.2 });
    }
  }, [center, map]);
  return null;
}

export const NetworkMap: React.FC<NetworkMapProps> = ({
  sites,
  selectedSite,
  onSelectSite,
  onInspectNode,
}) => {
  const [siteDevicesMap, setSiteDevicesMap] = useState<Record<string, Device[]>>({});
  const [loadingDevices, setLoadingDevices] = useState<Record<string, boolean>>({});

  const createMarkerIcon = (severity: string, activeCount: number) => {
    const sev = String(severity).toUpperCase();
    let color = '#10b981';
    let glow = 'rgba(16, 185, 129, 0.45)';

    if (sev === 'CRITICAL') {
      color = '#ef4444';
      glow = 'rgba(239, 68, 68, 0.7)';
    } else if (sev === 'MAJOR') {
      color = '#f97316';
      glow = 'rgba(249, 115, 22, 0.6)';
    } else if (sev === 'MINOR') {
      color = '#eab308';
      glow = 'rgba(234, 179, 8, 0.5)';
    } else if (sev === 'WARNING') {
      color = '#f59e0b';
      glow = 'rgba(245, 158, 11, 0.5)';
    }

    const html = `
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px;">
        ${
          sev === 'CRITICAL'
            ? `<div style="position: absolute; width: 36px; height: 36px; border-radius: 50%; background: ${glow}; animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>`
            : ''
        }
        <div style="width: 24px; height: 24px; border-radius: 50%; background: #0f172a; border: 2.5px solid ${color}; box-shadow: 0 0 10px ${glow}; display: flex; align-items: center; justify-content: center;">
          <div style="width: 8px; height: 8px; border-radius: 50%; background: ${color};"></div>
        </div>
        ${
          activeCount > 0
            ? `<div style="position: absolute; top: -2px; right: -2px; background: ${color}; color: #ffffff; font-size: 9px; font-weight: 700; border-radius: 9999px; min-width: 14px; height: 14px; padding: 0 3px; display: flex; align-items: center; justify-content: center; border: 1.5px solid #0f172a;">${activeCount}</div>`
            : ''
        }
      </div>
    `;

    return L.divIcon({
      html,
      className: 'custom-topology-marker',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -18],
    });
  };

  const handlePopupOpen = async (siteId: string) => {
    if (siteDevicesMap[siteId]) return;
    setLoadingDevices((prev) => ({ ...prev, [siteId]: true }));
    try {
      const data = await topologyService.getSiteById(siteId);
      setSiteDevicesMap((prev) => ({ ...prev, [siteId]: data.devices }));
    } catch (e) {
      console.error('Failed to load site devices for popup:', e);
    } finally {
      setLoadingDevices((prev) => ({ ...prev, [siteId]: false }));
    }
  };

  const activeCenter: [number, number] | null = selectedSite
    ? [selectedSite.coordinates.latitude, selectedSite.coordinates.longitude]
    : null;

  return (
    <div className="relative isolate z-0 w-full h-[540px] sm:h-[650px] rounded-xl overflow-hidden border border-[var(--border-default)] shadow-[var(--shadow-card)] bg-[var(--bg-subtle)]">
      <MapContainer
        center={[20.5937, 78.9629]}
        zoom={5}
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%', background: 'transparent' }}
      >
        <MapController center={activeCenter} />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        {sites.map((site) => {
          const devices = siteDevicesMap[site.siteId] || [];
          const isLoadingDevs = loadingDevices[site.siteId];

          return (
            <Marker
              key={site.siteId}
              position={[site.coordinates.latitude, site.coordinates.longitude]}
              icon={createMarkerIcon(site.currentSeverity, site.activeAlarmCount)}
              eventHandlers={{
                click: () => onSelectSite(site),
                popupopen: () => handlePopupOpen(site.siteId),
              }}
            >
              <Popup className="app360-leaflet-popup" closeButton={false}>
                <div className="p-3.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl text-[var(--text-primary)] shadow-[var(--shadow-dropdown)] min-w-[250px]">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-default)] mb-2.5">
                    <div className="min-w-0">
                      <h4 className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-1.5 truncate">
                        <span className="truncate">{site.name}</span>
                        <span className="font-mono text-[var(--accent-primary)] shrink-0">({site.siteId})</span>
                      </h4>
                      <p className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                        {site.region} Region • {site.address || 'Telecom Facility'}
                      </p>
                    </div>
                    <Badge variant="severity" severity={site.currentSeverity} />
                  </div>

                  <div>
                    <p className="text-[10px] uppercase font-semibold tracking-wider text-[var(--text-muted)] mb-1.5 flex items-center justify-between">
                      <span>Constituent Nodes ({devices.length})</span>
                      <span>Click to Inspect</span>
                    </p>

                    {isLoadingDevs ? (
                      <div className="py-2 text-center text-[var(--text-muted)] text-[11px]">
                        Loading nodes...
                      </div>
                    ) : devices.length === 0 ? (
                      <div className="py-1 text-[var(--text-muted)] text-[11px]">
                        No hardware nodes registered
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {devices.map((d) => (
                          <button
                            key={d.deviceId}
                            type="button"
                            onClick={() => onInspectNode(d.deviceId)}
                            className="w-full text-left p-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] border border-[var(--border-default)] hover:border-[var(--accent-soft-border)] flex items-center justify-between text-xs transition-colors group"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <HardDrive className="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] shrink-0" />
                              <span className="font-mono font-semibold text-[var(--text-primary)] truncate text-[11px]">
                                {d.deviceId}
                              </span>
                              <span className="text-[10px] text-[var(--text-muted)] truncate">{d.type}</span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <Badge
                                variant="severity"
                                severity={d.currentSeverity}
                                className="text-[9px] py-0 px-1.5"
                              />
                              <ChevronRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
};

export default NetworkMap;
