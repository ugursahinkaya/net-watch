// @ts-ignore
import cap from "cap";
import { PacketEvent } from "./types";

const { decoders } = cap;
const { PROTOCOL } = decoders;

export function decodePacket(buffer: Buffer): PacketEvent | null {
  const eth = decoders.Ethernet(buffer);
  if (eth.info.type === PROTOCOL.ETHERNET.IPV4) {
    const ip = decoders.IPV4(buffer, eth.offset);
    const protocol =
      ip.info.protocol === PROTOCOL.IP.TCP ? "TCP" :
        ip.info.protocol === PROTOCOL.IP.UDP ? "UDP" :
          ip.info.protocol === PROTOCOL.IP.ICMP ? "ICMP" : null;
    if (!protocol) return null;

    let flags;
    let srcPort = 0;
    let dstPort = 0;
    if (protocol === "TCP") {
      const tcp = decoders.TCP(buffer, ip.offset);
      srcPort = tcp.info.srcport;
      dstPort = tcp.info.dstport;
      flags = {
        syn: (tcp.info.flags & 0x02) !== 0,
        rst: (tcp.info.flags & 0x04) !== 0,
        ack: (tcp.info.flags & 0x10) !== 0,
        fin: (tcp.info.flags & 0x01) !== 0
      };
    }

    return {
      srcIp: ip.info.srcaddr,
      dstIp: ip.info.dstaddr,
      srcPort,
      dstPort,
      protocol,
      flags,
      timestamp: new Date()
    };
  }
  return null;
}
