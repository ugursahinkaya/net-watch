//@ts-ignore
import cap from "cap";
import { decodePacket } from "./decoder";
import { ensureIndexes, insertStat, setSettings } from "./db";
import { initResetModule } from "./modules/reset";
import { initSynFloodModule } from "./modules/synFlood";
import { initPortScanModule } from "./modules/portScan";
import { StartWatcherOptions, ModuleConfigs, WatcherHandle } from "./types";
import { envRoot, envModules, mergeRoot, mergeModules } from "./config";
import { enrichResetReport, enrichSynFloodReport, enrichPortScanReport } from "./enrich";


const { Cap, deviceList } = cap;

// ... enrich* fonksiyonları (değiştirmene gerek yok) ...

export function startWatcher(rawOpts: StartWatcherOptions = {}): WatcherHandle {
  ensureIndexes().catch(console.error);
  // 1) Root effective
  const rootEnv = envRoot();
  const root = mergeRoot(rootEnv, rawOpts);  // rawOpts > env > default

  // 2) Modules effective
  const modEnv = envModules();
  let modulesEffective = mergeModules(modEnv, rawOpts.modules as Partial<typeof import("./config").defaultModules>);

  const c = new Cap();
  const device = root.device || (deviceList()[0] && deviceList()[0].name);
  if (!device) throw new Error("Dinlenecek ağ arayüzü bulunamadı. 'device' verin veya NETWATCH_DEVICE tanımlayın.");
  const filter = root.filter || "tcp or icmp";
  const bufSize = 10 * 1024 * 1024;
  const buffer = Buffer.allocUnsafe(bufSize);

  c.open(device, filter, bufSize, buffer);

  let modules = initModules(modulesEffective);
  let tickCallbacks: ((reports: any[]) => void)[] = [];
  let intervalSec = root.intervalSec ?? 60;
  let timer: NodeJS.Timeout;

  function initModules(cfg: ReturnType<typeof mergeModules>) {
    const mods: any[] = [];
    if (cfg.reset?.enabled) mods.push(initResetModule(cfg.reset));
    if (cfg.synFlood?.enabled) mods.push(initSynFloodModule(cfg.synFlood));
    if (cfg.portScan?.enabled) mods.push(initPortScanModule(cfg.portScan));
    return mods;
  }

  c.on("packet", () => {
    const pkt = decodePacket(buffer);
    if (!pkt) return;
    for (const m of modules) m.handle(pkt);
  });

  function startTimer() {
    timer = setInterval(async () => {
      const reports: any[] = [];
      for (const m of modules) {
        const report = m.flush();
        if (!report) continue;

        let fullReport: any = { module: m.name, ...report, createdAt: new Date() };

        if (fullReport.module === "reset") {
          fullReport = await enrichResetReport(fullReport);
        } else if (fullReport.module === "synFlood" && fullReport.topSynSources) {
          fullReport = await enrichSynFloodReport(fullReport);
        } else if (fullReport.module === "portScan" && fullReport.suspects) {
          fullReport = await enrichPortScanReport(fullReport);
        }

        reports.push(fullReport);
        await insertStat(fullReport);
      }
      tickCallbacks.forEach(cb => cb(reports));
    }, intervalSec * 1000);
  }
  function stopTimer() { if (timer) clearInterval(timer); }
  startTimer();

  // Settings’i DB’ye yansıt (opsiyonel)
  setSettings({ intervalSec, modules: modulesEffective }).catch(() => { });

  return {
    stop: () => { stopTimer(); c.close(); },
    onTick: (cb) => tickCallbacks.push(cb),
    setIntervalSec: async (sec: number) => {
      stopTimer();
      intervalSec = sec;
      startTimer();
      await setSettings({ intervalSec: sec });
    },
    setModules: async (cfg: ModuleConfigs) => {
      // merge: yeni cfg > mevcut effective
      modulesEffective = mergeModules(modulesEffective, cfg as Partial<typeof import("./config").defaultModules>);
      modules = initModules(modulesEffective);
      await setSettings({ modules: modulesEffective });
    }
  };
}
