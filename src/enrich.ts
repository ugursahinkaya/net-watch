import { lookupIpAsn } from "./asn";
import { isPrivateIp } from "./utils/isPrivateIp";
import { insertFloodSuspectsInternal, insertPortScanSuspectsInternal, insertResetSuspectsInternal } from "./db";

export async function enrichPortScanReport(fullReport: any) {
    const suspects = Array.isArray(fullReport.suspects) ? fullReport.suspects : [];
    const publicItems = suspects.filter((s: { ip: string; }) => !isPrivateIp(s.ip));
    const asnCounts: Record<string, number> = {};

    // ASN toplulaştırma (eşzamanlılığı makul tut)
    const BATCH = 8;
    for (let i = 0; i < publicItems.length; i += BATCH) {
        const slice = publicItems.slice(i, i + BATCH);
        const results = await Promise.allSettled(slice.map((s: { ip: string; }) => lookupIpAsn(s.ip)));
        results.forEach((r, idx) => {
            if (r.status === "fulfilled" && r.value) {
                const key = r.value.org || r.value.asn;
                asnCounts[key] = (asnCounts[key] || 0) + slice[idx].count; // uniq port sayısını katkı olarak kullan
            }
        });
    }

    const topAsnOrgs = Object.entries(asnCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([org, count]) => ({ org, count }));

    const out = { ...fullReport, topAsnOrgs };

    // şüphelileri ayrı koleksiyona da yaz (boş değilse)
    if (publicItems.length) {
        await insertPortScanSuspectsInternal({
            suspects: publicItems.map((s: { ip: any; ports: any; count: any; }) => ({ ip: s.ip, ports: s.ports, count: s.count })),
            createdAt: new Date(),
            windowSec: fullReport.windowSec,
            threshold: fullReport.threshold,
        });
    }

    return out;
}
export async function enrichResetReport(fullReport: any) {
    // 1) SYN/RST kaynaklarını birleştir
    const items: Array<{ ip: string; count: number }> = [
        ...(fullReport.topSynSources || []),
        ...(fullReport.topRstSources || []),
    ];

    // 2) public / private ayır
    const publicItems = items.filter(x => !isPrivateIp(x.ip));
    const privateItems = items.filter(x => isPrivateIp(x.ip));

    // 3) private taraf için sayım
    const privateCounts: Record<string, number> = {};
    for (const s of privateItems) {
        privateCounts[s.ip] = (privateCounts[s.ip] || 0) + s.count;
    }

    // 4) public taraf için ASN/org topla (batch)
    const asnCounts: Record<string, number> = {};
    const BATCH = 8;
    for (let i = 0; i < publicItems.length; i += BATCH) {
        const slice = publicItems.slice(i, i + BATCH);
        const results = await Promise.allSettled(slice.map(s => lookupIpAsn(s.ip)));
        results.forEach((r, idx) => {
            if (r.status === "fulfilled" && r.value) {
                const key = r.value.org || r.value.asn; // org yoksa asn ile grupla
                asnCounts[key] = (asnCounts[key] || 0) + slice[idx].count;
            }
        });
    }

    const topAsnOrgs = Object.entries(asnCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([org, count]) => ({ org, count }));

    const privateTopSources = Object.entries(privateCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([ip, count]) => ({ ip, count }));

    // 5) suspects varsa: public top kaynakları enrich edip ayrı koleksiyona yaz
    if (fullReport.suspect) {
        const publicTop = items
            .filter(x => !isPrivateIp(x.ip))
            .sort((a, b) => b.count - a.count)
            .slice(0, 50);

        const enriched: Array<{ ip: string; count: number; asn?: string; org?: string }> = [];
        for (let i = 0; i < publicTop.length; i += BATCH) {
            const slice = publicTop.slice(i, i + BATCH);
            const results = await Promise.allSettled(slice.map(s => lookupIpAsn(s.ip)));
            results.forEach((r, idx) => {
                const base = slice[idx];
                if (r.status === "fulfilled" && r.value) {
                    enriched.push({ ip: base.ip, count: base.count, asn: r.value.asn, org: r.value.org });
                } else {
                    enriched.push({ ip: base.ip, count: base.count });
                }
            });
        }

        await insertResetSuspectsInternal({
            suspects: enriched,
            createdAt: new Date(),
            ratio: fullReport.ratio,
            reasons: fullReport.reasons,
        });
    }

    // 6) DAİMA alanları ekleyerek dön (boş dizi olsa bile)
    return {
        ...fullReport,
        topAsnOrgs,
        privateTopSources,
    };
}
export async function enrichSynFloodReport(fullReport: any) {
    const top = Array.isArray(fullReport.topSynSources) ? fullReport.topSynSources : [];
    const publicItems = top.filter((x: { ip: string; }) => !isPrivateIp(x.ip));
    const asnCounts: Record<string, number> = {};

    const BATCH = 8;
    for (let i = 0; i < publicItems.length; i += BATCH) {
        const slice = publicItems.slice(i, i + BATCH);
        const results = await Promise.allSettled(slice.map((s: { ip: string; }) => lookupIpAsn(s.ip)));
        results.forEach((r, idx) => {
            if (r.status === "fulfilled" && r.value) {
                const key = r.value.org || r.value.asn;
                asnCounts[key] = (asnCounts[key] || 0) + slice[idx].count;
            }
        });
    }

    const topAsnOrgs = Object.entries(asnCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([org, count]) => ({ org, count }));

    const out = { ...fullReport, topAsnOrgs };

    // floodDetected true ise suspects DB’ye yaz
    if (fullReport.floodDetected) {
        const suspects = publicItems
            .sort((a: { count: number; }, b: { count: number; }) => b.count - a.count)
            .slice(0, 50);
        if (suspects.length) {
            await insertFloodSuspectsInternal({
                suspects,
                createdAt: new Date(),
                windowSec: fullReport.windowSec,
                threshold: fullReport.threshold
            });
        }
    }

    return out;
}
