import { PacketEvent } from "../types";

export type ResetConfig = {
  ratioThreshold?: number;        // RST/SYN oran eşiği
  minSynForRatio?: number;        // oran için min SYN
  uniqueSynIpThreshold?: number;  // dağıtık SYN eşiği
  topLimit?: number;              // top list limitleri
  servicePorts?: number[];        // RST yönü için server port listesi (varsayılan: [80,443])
};

export function initResetModule(cfg: ResetConfig = {}) {
  const ratioThreshold = cfg.ratioThreshold ?? 1.0;
  const minSynForRatio = cfg.minSynForRatio ?? 20;
  const uniqueSynIpThreshold = cfg.uniqueSynIpThreshold ?? 50;
  const topLimit = cfg.topLimit ?? 20;
  const servicePorts = (cfg.servicePorts && cfg.servicePorts.length ? cfg.servicePorts : [80, 443]).slice().sort((a, b) => a - b);

  let syn = 0;
  let rst = 0;

  const ipSyn: Record<string, number> = {};
  const ipRst: Record<string, number> = {};
  const synIpSet = new Set<string>();
  const rstIpSet = new Set<string>();

  // Yeni sayaçlar: RST yönü
  let rstFromServer = 0; // srcPort ∈ servicePorts
  let rstFromClient = 0; // dstPort ∈ servicePorts

  function isServicePort(p: number) {
    // port undefined/0 olabilir; korumacı ol
    return typeof p === "number" && servicePorts.includes(p);
  }

  return {
    name: "reset",
    handle(pkt: PacketEvent) {
      if (pkt.protocol !== "TCP") return;

      if (pkt.flags?.syn) {
        syn++;
        synIpSet.add(pkt.srcIp);
        ipSyn[pkt.srcIp] = (ipSyn[pkt.srcIp] || 0) + 1;
      }

      if (pkt.flags?.rst) {
        rst++;
        rstIpSet.add(pkt.srcIp);
        ipRst[pkt.srcIp] = (ipRst[pkt.srcIp] || 0) + 1;

        // RST yön tayini (basit, port listesine göre)
        // - server RST: srcPort bir servis portu → sunucu RST gönderiyor
        // - client RST: dstPort bir servis portu → istemci RST gönderiyor
        if (isServicePort(pkt.srcPort)) rstFromServer++;
        else if (isServicePort(pkt.dstPort)) rstFromClient++;
        // Not: Her iki koşula da girebilecek edge durumlarda (örn. 443↔443) önceliği srcPort’a verdik.
      }
    },

    flush() {
      const topSynSources = Object.entries(ipSyn)
        .sort((a, b) => b[1] - a[1]).slice(0, topLimit)
        .map(([ip, count]) => ({ ip, count }));

      const topRstSources = Object.entries(ipRst)
        .sort((a, b) => b[1] - a[1]).slice(0, topLimit)
        .map(([ip, count]) => ({ ip, count }));

      const uniqueSynIps = synIpSet.size;
      const uniqueRstIps = rstIpSet.size;

      const reasons: string[] = [];
      const ratio = syn > 0 ? rst / syn : 0;
      if (syn >= minSynForRatio && ratio >= ratioThreshold) {
        reasons.push(`high_rst_ratio(${ratio.toFixed(2)})`);
      }
      if (uniqueSynIps >= uniqueSynIpThreshold) {
        reasons.push(`high_unique_syn_ips(${uniqueSynIps})`);
      }
      const suspect = reasons.length > 0;

      // Yüzdeler
      const serverRstRatio = rst > 0 ? (rstFromServer / rst) : 0;
      const clientRstRatio = rst > 0 ? (rstFromClient / rst) : 0;

      const report = {
        syn, rst, ratio,
        uniqueSynIps, uniqueRstIps,
        topSynSources, topRstSources,
        // yeni alanlar:
        rstFromServer, rstFromClient,
        serverRstRatio, clientRstRatio,
        servicePorts, // referans olsun diye rapora da yazıyoruz
        suspect, reasons,
      };

      // state reset
      syn = 0; rst = 0;
      rstFromServer = 0; rstFromClient = 0;
      for (const k in ipSyn) delete ipSyn[k];
      for (const k in ipRst) delete ipRst[k];
      synIpSet.clear(); rstIpSet.clear();

      return report;
    }
  };
}