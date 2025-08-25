import { PacketEvent } from "../types";

/**
 * Port Scan tespiti:
 * - windowSec penceresinde bir kaynak IP'nin denediği uniq hedef port sayısı threshold'u aşarsa şüpheli sayılır.
 * - flush() dökümünde suspects: [{ ip, ports, count }] döner.
 */
export function initPortScanModule(config: { threshold?: number; windowSec?: number } = {}) {
  const threshold = config.threshold ?? 50;
  const windowSec = config.windowSec ?? 30;

  type SeenEntry = { ports: Set<number>; lastSeen: number };
  let seen: Record<string, SeenEntry> = {};

  return {
    name: "portScan",
    handle(pkt: PacketEvent) {
      // Basit yaklaşım: TCP SYN -> tarama emaresi
      if (pkt.protocol === "TCP" && pkt.flags?.syn) {
        const now = Date.now();
        const key = pkt.srcIp;
        let entry = seen[key];
        if (!entry) {
          entry = { ports: new Set<number>(), lastSeen: now };
          seen[key] = entry;
        }
        entry.ports.add(pkt.dstPort);
        entry.lastSeen = now;

        // pencere dışına düşenleri hafızadan at
        const cutoff = now - windowSec * 1000;
        for (const [ip, e] of Object.entries(seen)) {
          if (e.lastSeen < cutoff) delete seen[ip];
        }
      }
    },

    flush() {
      const now = Date.now();
      const suspects = Object.entries(seen)
        .filter(([_, e]) => now - e.lastSeen <= windowSec * 1000 && e.ports.size >= threshold)
        .map(([ip, e]) => {
          // ports listesini küçükten büyüğe sırala; çok uzunsa kırp (rapor okunabilirliği için)
          const portsArr = Array.from(e.ports).sort((a, b) => a - b);
          const MAX_PORTS_IN_REPORT = 200; // raporu şişirmemek için
          const safePortsArr = portsArr.length > MAX_PORTS_IN_REPORT
            ? portsArr.slice(0, MAX_PORTS_IN_REPORT)
            : portsArr;

          return {
            ip,
            ports: safePortsArr,
            count: e.ports.size, // uniq port sayısı
          };
        })
        // en çok port deneyenden itibaren sırala
        .sort((a, b) => b.count - a.count)
        .slice(0, 100); // rapordaki şüpheli sayısını da limitliyoruz

      // not: seen haritasını tamamen sıfırlamıyoruz; pencere mantığıyla yaşamaya devam ediyor.
      return { suspects, windowSec, threshold };
    },
  };
}
