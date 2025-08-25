export interface PacketEvent {
  srcIp: string;
  dstIp: string;
  srcPort: number;
  dstPort: number;
  protocol: "TCP" | "UDP" | "ICMP";
  flags?: { syn?: boolean; rst?: boolean; ack?: boolean; fin?: boolean };
  timestamp: Date;
}

export interface ResetConfig { enabled: boolean; }
export interface SynFloodConfig { enabled: boolean; threshold?: number; windowSec?: number; }
export interface PortScanConfig { enabled: boolean; threshold?: number; windowSec?: number; }



export type ModuleConfigs = {
  reset?: { enabled?: boolean; ratioThreshold?: number; minSynForRatio?: number; uniqueSynIpThreshold?: number; topLimit?: number; servicePorts?: number[] };
  synFlood?: { enabled?: boolean; threshold?: number; windowSec?: number };
  portScan?: { enabled?: boolean; threshold?: number; windowSec?: number };
};

export type StartWatcherOptions = {
  device?: string;
  filter?: string;
  intervalSec?: number;
  modules?: ModuleConfigs;
};

export type WatcherHandle = {
  stop: () => void;
  onTick: (cb: (reports: any[]) => void) => void;
  setIntervalSec: (sec: number) => Promise<void>;
  setModules: (cfg: ModuleConfigs) => Promise<void>;
};