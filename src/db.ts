import { MongoClient } from "mongodb";
import { dbConfig } from "./config";



// asn.ts içinde
const p = dbConfig.asnDbPath;

let client: MongoClient;

async function connectDb() {
  if (!client) {
    client = new MongoClient(dbConfig.mongoUri);
    await client.connect();
  }
  return client.db(dbConfig.mongoDbName);
}

// === Internal ===
export async function insertStat(report: any) {
  const db = await connectDb();
  await db.collection("stats").insertOne(report);
}
export async function setSettings(newSettings: any) {
  const db = await connectDb();
  await db.collection("settings").updateOne(
    { tag: "main" },
    { $set: newSettings },
    { upsert: true }
  );
}
export async function getSettings() {
  const db = await connectDb();
  return (await db.collection("settings").findOne({ tag: "main" })) || { intervalSec: 60 };
}

// --- INTERNAL: ASN cache ---
export async function getCachedAsn(asn: string) {
  const db = await connectDb();
  return db.collection("asn_mappings").findOne({ asn });
}
export async function upsertAsnInternal(asn: string, org: string) {
  const db = await connectDb();
  await db.collection("asn_mappings").updateOne(
    { asn }, { $set: { org } }, { upsert: true }
  );
}

// --- INTERNAL: Private IP totals (opsiyonel birikimli) ---
export async function incPrivateIpTotalsInternal(items: Array<{ ip: string; count: number }>) {
  if (!items?.length) return;
  const db = await connectDb();
  const col = db.collection("private_ip_totals");
  const bulk = col.initializeUnorderedBulkOp();
  const now = new Date();
  for (const { ip, count } of items) {
    bulk.find({ ip }).upsert().updateOne({
      $inc: { total: count },
      $setOnInsert: { createdAt: now },
      $set: { updatedAt: now }
    });
  }
  await bulk.execute();
}
// --- INTERNAL: Flood şüphelileri kaydı ---
export async function insertFloodSuspectsInternal(doc: {
  suspects: Array<{ ip: string; count: number }>;
  createdAt: Date;
  windowSec: number;
  threshold: number;
}) {
  const db = await connectDb();
  await db.collection("flood_suspects").insertOne(doc);
}

// --- INTERNAL: Port scan şüphelileri kaydı ---
export async function insertPortScanSuspectsInternal(doc: {
  suspects: Array<{ ip: string; ports: number[]; count: number }>;
  createdAt: Date;
  windowSec: number;
  threshold: number;
}) {
  const db = await connectDb();
  await db.collection("portscan_suspects").insertOne(doc);
}

// --- INTERNAL: Reset suspects kaydı ---
export async function insertResetSuspectsInternal(doc: {
  suspects: Array<{ ip: string; count: number; asn?: string; org?: string }>;
  createdAt: Date;
  ratio: number;
  reasons: string[];
}) {
  const db = await connectDb();
  await db.collection("reset_suspects").insertOne(doc);
}

export async function ensureIndexes() {
  const db = await connectDb();

  await db.collection("stats").createIndex({ module: 1, createdAt: 1 });

  await db.collection("asn_mappings").createIndex({ asn: 1 }, { unique: true });

  await db.collection("settings").createIndex({ _id: 1 }, { unique: true });

  await db.collection("stats").createIndex({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });
  await db.collection("reset_suspects").createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
  await db.collection("flood_suspects").createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
  await db.collection("portscan_suspects").createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
}