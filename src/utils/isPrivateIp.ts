/**
 * RFC1918, loopback ve link-local IPv4/IPv6 adreslerini tespit eder.
 */
export function isPrivateIp(ip: string): boolean {
    if (!ip) return false;
    // IPv4
    if (ip.startsWith("10.")) return true;
    if (ip.startsWith("192.168.")) return true;
    if (ip.startsWith("127.")) return true;           // loopback
    if (ip.startsWith("169.254.")) return true;       // link-local
    if (ip.startsWith("172.")) {
        const parts = ip.split(".");
        const second = Number(parts[1] || 0);
        if (second >= 16 && second <= 31) return true;  // 172.16/12
    }
    // IPv6 (basit kontroller)
    if (ip.includes(":")) {
        const low = ip.toLowerCase();
        if (low.startsWith("fc") || low.startsWith("fd")) return true; // ULA
        if (low === "::1") return true;                                 // loopback
        if (low.startsWith("fe80:")) return true;                       // link-local
    }
    return false;
}