// src/asn.ts
import fs from "fs";
import { Resolver } from "dns/promises";
import maxmind, { Reader } from "maxmind";
import { isPrivateIp } from "./utils/isPrivateIp";
import { fetchJsonWithRetry } from "./utils/http";
import { getCachedAsn, upsertAsnInternal } from "./db";
import { dbConfig } from "./config";

export type AsnInfo = { asn: string; org: string };

// ---- MaxMind (opsiyonel) ----
let reader: Reader<any> | null = null;
let triedOpen = false;

async function ensureReader() {
    if (triedOpen) return;
    triedOpen = true;
    const p = (dbConfig as any)?.asnDbPath as string | undefined;
    if (p && fs.existsSync(p)) {
        try {
            reader = await maxmind.open(p);
        } catch {
            reader = null;
        }
    }
}

async function ipToAsnViaMaxMind(ip: string): Promise<{ asn?: string; org?: string }> {
    await ensureReader();
    if (!reader) return {};
    try {
        const res: any = reader.get(ip);
        if (!res || !res.autonomous_system_number) return {};
        const asn = `AS${res.autonomous_system_number}`;
        const org = res.autonomous_system_organization || undefined;
        return { asn, org };
    } catch {
        return {};
    }
}

// ---- RIPE Stat HTTP API ----
// IP -> ASN (network-info)
async function ipToAsnViaRipe(ip: string): Promise<string | undefined> {
    const u = `https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(ip)}&sourceapp=net-watch`;
    const j = await fetchJsonWithRetry<any>(u);
    const arr = j?.data?.asns;
    if (!Array.isArray(arr) || !arr.length) return;
    const first = arr[0];
    const asnNum =
        typeof first === "string" || typeof first === "number"
            ? String(first)
            : (first && typeof first === "object" && "asn" in first ? String((first as any).asn) : undefined);
    if (!asnNum || !/^\d+$/.test(asnNum)) return;
    console.log(`ipToAsnViaRipe AS${asnNum}`)
    return `AS${asnNum}`;
}

// ASN -> Holder (as-overview)
async function asnToHolderViaRipe(asn: string): Promise<string | undefined> {
    const n = asn.replace(/^AS/i, "");
    const u = `https://stat.ripe.net/data/as-overview/data.json?resource=${encodeURIComponent(n)}&sourceapp=net-watch`;
    const j = await fetchJsonWithRetry<any>(u);
    const holder: string | undefined = j?.data?.holder;
    console.log("RIPE AS Overview", { holder });
    return holder || undefined;
}

// ---- Team Cymru DNS Fallback ----
// IP -> ASN (origin.asn.cymru.com)  (yalnızca IPv4 basit destek; IPv6 istenirse ayrıca eklenebilir)
async function ipToAsnViaTeamCymru(ip: string): Promise<string | undefined> {
    try {
        const parts = ip.split(".");
        if (parts.length !== 4) return; // (IPv6 desteğini istersek ayrı işlenir)
        const q = `${parts.reverse().join(".")}.origin.asn.cymru.com`;
        const r = new Resolver();
        const txt = await r.resolveTxt(q);
        // Format: "AS | BGP Prefix | CC | Registry | Allocated | AS Name"
        // Ör:  "36459 | 140.82.112.0/20 | US | arin | 2006-02-03 | GITHUB - GitHub, Inc., US"
        const line = txt?.[0]?.[0];
        if (!line) return;
        const asnField = line.split("|")[0]?.trim(); // "36459"
        if (!asnField || !/^\d+$/.test(asnField)) return;
        console.log("Team Cymru DNS", { asn: `AS${asnField}` });
        return `AS${asnField}`;
    } catch {
        return;
    }
}

// ASN -> Holder (AS{n}.asn.cymru.com)
async function asnToHolderViaTeamCymru(asn: string): Promise<string | undefined> {
    try {
        const n = asn.replace(/^AS/i, "");
        const q = `AS${n}.asn.cymru.com`;
        const r = new Resolver();
        const txt = await r.resolveTxt(q);
        // Format: "AS | CC | Registry | Allocated | AS Name"
        // Ör: "36459 | US | arin | 2006-02-03 | GITHUB - GitHub, Inc., US"
        const line = txt?.[0]?.[0];
        if (!line) return;
        const name = line.split("|")[4]?.trim();
        console.log(111, name)
        return name || undefined;
    } catch {
        return;
    }
}

// ---- Dışa açık çözümleyici ----
/**
 * IP -> { asn, org }
 * Sıralama: MaxMind (varsa) → RIPE → Team Cymru
 * Org yoksa: RIPE holder → Team Cymru holder
 * Sonuç Mongo'da cache'lenir (asn_mappings asn->org).
 */
export async function lookupIpAsn(ip: string): Promise<AsnInfo> {
    if (isPrivateIp(ip)) return { asn: "Unknown", org: "Unknown" };

    const normAsn = (v: string) => v.toUpperCase().startsWith("AS") ? v.toUpperCase() : `AS${v}`;
    const clean = (s?: string) => (s ?? "Unknown").trim() || "Unknown";

    // 1) MaxMind (opsiyonel)
    const mm = await ipToAsnViaMaxMind(ip);
    let asn = mm.asn;
    let org = mm.org;

    // 2) RIPE → Cymru fallback
    if (!asn) asn = await ipToAsnViaRipe(ip);
    if (!asn) asn = await ipToAsnViaTeamCymru(ip);
    if (!asn) return { asn: "Unknown", org: "Unknown" };
    asn = normAsn(asn);

    // 3) Cache kontrolü
    const cached = await getCachedAsn(asn);
    if (cached?.org && cached.org !== "Unknown") {
        return { asn, org: cached.org };
    }

    // 4) Org yoksa holder al
    if (!org || org === "Unknown") {
        org = clean((await asnToHolderViaRipe(asn)) || (await asnToHolderViaTeamCymru(asn)));
    } else {
        org = clean(org);
    }

    // 5) Cache’e yaz ve dön
    await upsertAsnInternal(asn, org);
    return { asn, org };
}

