import { PacketEvent } from "../types";

export function initSynFloodModule(config: { threshold?: number; windowSec?: number } = {}) {
  const threshold = config.threshold ?? 500;
  const windowSec = config.windowSec ?? 10;

  let synEvents: number[] = [];
  // IP -> zaman damgaları
  const ipTimes: Record<string, number[]> = {};

  function prune(now: number) {
    const cutoff = now - windowSec * 1000;
    synEvents = synEvents.filter(ts => ts > cutoff);
    for (const ip of Object.keys(ipTimes)) {
      const arr = ipTimes[ip];
      const pruned = arr.filter(ts => ts > cutoff);
      if (pruned.length) ipTimes[ip] = pruned; else delete ipTimes[ip];
    }
  }

  return {
    name: "synFlood",
    handle(pkt: PacketEvent) {
      if (pkt.protocol === "TCP" && pkt.flags?.syn) {
        const now = Date.now();
        synEvents.push(now);
        (ipTimes[pkt.srcIp] ||= []).push(now);
        prune(now);
      }
    },
    flush() {
      // flush zamanı "şimdi"ye göre aynı pencereyi uygula
      const now = Date.now();
      prune(now);

      const synCount = synEvents.length;
      const floodDetected = synCount >= threshold;

      const topSynSources = Object.entries(ipTimes)
        .map(([ip, times]) => ({ ip, count: times.length }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);

      // NOT: State'i tamamen sıfırlamıyoruz; pencere mantığıyla yaşamaya devam.
      // İstersen burayı "tam sıfırla" yapabiliriz; ama o zaman flush anına kadar olan bilgiyi kaybedersin.

      return { synCount, floodDetected, topSynSources, windowSec, threshold };
    }
  };
}
