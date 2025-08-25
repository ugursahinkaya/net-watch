import { startWatcher, getSettings } from "./src";

async function main() {
    // DB'den mevcut ayarları oku
    const settings = await getSettings();
    console.log("DB Settings:", settings);

    // watcher başlat
    const watcher = startWatcher({
        device: "en0",       // kendi sisteminde uygun interface seç (örn. eth0, wlan0)
        intervalSec: 15,     // global flush interval (saniye)
        filter: "tcp port 80 or 443", // pcap filter (örn. "tcp", "udp", "icmp", "tcp or udp", vb.)
        modules: {
            reset: { enabled: true },
            synFlood: { enabled: true, threshold: 10, windowSec: 5 },
            portScan: { enabled: true, threshold: 15, windowSec: 10 }

        }
    });

    // her interval sonunda raporları al
    watcher.onTick((reports) => {
        console.log("Yeni raporlar", reports);
    });

    /*
    // 1 dk sonra interval değiştir
    setTimeout(async () => {
        await watcher.setIntervalSec(10);
        console.log("Interval 10s olarak güncellendi.");
    }, 60_000);

    // 2 dk sonra modülleri güncelle
    setTimeout(async () => {
        await watcher.setModules({
            reset: { enabled: false },
            portScan: { enabled: true, threshold: 20 }
        });
        console.log("Modüller güncellendi (reset kapatıldı, portScan açıldı).");
    }, 120_000);

    // 3 dk sonra watcher’ı durdur
    setTimeout(() => {
        watcher.stop();
        console.log("Watcher durdu.");
    }, 180_000);
    */
}

main().catch(err => {
    console.error("Playground error:", err);
});
