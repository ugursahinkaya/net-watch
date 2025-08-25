import dotenv from "dotenv";
dotenv.config();

const num = (v: any, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const bool = (v: any, d: boolean) => {
  if (v === "true") return true;
  if (v === "false") return false;
  return d;
};
const listNum = (v: any, d: number[]) =>
  typeof v === "string" && v.trim()
    ? v.split(",").map(s => Number(s.trim())).filter(n => Number.isFinite(n))
    : d;

// ---- Root defaults ----
export const defaultRoot = {
  device: undefined as string | undefined,
  filter: "tcp or icmp",
  intervalSec: 60,
};

// ---- Module defaults ----
export const defaultModules = {
  reset: {
    enabled: true,
    ratioThreshold: 1.0,
    minSynForRatio: 20,
    uniqueSynIpThreshold: 50,
    topLimit: 20,
    servicePorts: [80, 443],
  },
  synFlood: {
    enabled: true,
    threshold: 500,
    windowSec: 10,
  },
  portScan: {
    enabled: true,
    threshold: 50,
    windowSec: 30,
  },
};

// ---- Load from ENV ----
export function envRoot() {
  return {
    device: process.env.NETWATCH_DEVICE || undefined,
    filter: process.env.NETWATCH_FILTER || undefined,
    intervalSec: num(process.env.NETWATCH_INTERVAL_SEC, defaultRoot.intervalSec),
  };
}

export function envModules() {
  return {
    reset: {
      enabled: bool(process.env.RESET_ENABLED, defaultModules.reset.enabled),
      ratioThreshold: num(process.env.RESET_RATIO_THRESHOLD, defaultModules.reset.ratioThreshold),
      minSynForRatio: num(process.env.RESET_MIN_SYN_FOR_RATIO, defaultModules.reset.minSynForRatio),
      uniqueSynIpThreshold: num(process.env.RESET_UNIQUE_SYN_IP_THRESHOLD, defaultModules.reset.uniqueSynIpThreshold),
      topLimit: num(process.env.RESET_TOP_LIMIT, defaultModules.reset.topLimit),
      servicePorts: listNum(process.env.RESET_SERVICE_PORTS, defaultModules.reset.servicePorts),
    },
    synFlood: {
      enabled: bool(process.env.SYNFLOOD_ENABLED, defaultModules.synFlood.enabled),
      threshold: num(process.env.SYNFLOOD_THRESHOLD, defaultModules.synFlood.threshold),
      windowSec: num(process.env.SYNFLOOD_WINDOW_SEC, defaultModules.synFlood.windowSec),
    },
    portScan: {
      enabled: bool(process.env.PORTSCAN_ENABLED, defaultModules.portScan.enabled),
      threshold: num(process.env.PORTSCAN_THRESHOLD, defaultModules.portScan.threshold),
      windowSec: num(process.env.PORTSCAN_WINDOW_SEC, defaultModules.portScan.windowSec),
    },
  };
}

// ---- Deep merge helper (shallow yeterli bizim yapı için) ----
export function mergeRoot(a?: Partial<typeof defaultRoot>, b?: Partial<typeof defaultRoot>) {
  return { ...defaultRoot, ...(a || {}), ...(b || {}) };
}
export function mergeModules(a?: Partial<typeof defaultModules>, b?: Partial<typeof defaultModules>) {
  return {
    reset: { ...defaultModules.reset, ...(a?.reset || {}), ...(b?.reset || {}) },
    synFlood: { ...defaultModules.synFlood, ...(a?.synFlood || {}), ...(b?.synFlood || {}) },
    portScan: { ...defaultModules.portScan, ...(a?.portScan || {}), ...(b?.portScan || {}) },
  };
}

export const dbConfig = {
  mongoUri: process.env.MONGO_URI || "mongodb://localhost:27017",
  mongoDbName: process.env.MONGO_DB_NAME || "netwatch",
  asnDbPath: process.env.ASN_DB_PATH || "./data/GeoLite2-ASN.mmdb",
};