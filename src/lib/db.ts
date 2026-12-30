import { PrismaClient } from "@prisma/client";

/**
 * Prisma istemcisi tek örnek.
 *
 * Geliştirmede Next her sıcak yüklemede modülleri yeniden değerlendiriyor;
 * global'e tutunmazsak her düzenlemede yeni bir bağlantı havuzu açılır ve
 * Postgres kısa sürede "too many connections" der.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Bağlantı havuzunu küçük tut.
 *
 * Prisma varsayılan olarak `CPU sayısı × 2 + 1` bağlantı açıyor; Railway
 * makineleri onlarca çekirdek bildirdiği için bu onlarca Postgres bağlantısı
 * demek. Postgres'te her bağlantı ayrı bir süreç ve RAM'i (dolayısıyla
 * faturayı) o yiyor. İki kişilik site için 3 bağlantı fazlasıyla yeter.
 * Adres zaten `connection_limit` içeriyorsa ona dokunulmaz.
 */
function databaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw || raw.includes("connection_limit=")) return raw;
  return `${raw}${raw.includes("?") ? "&" : "?"}connection_limit=3`;
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasourceUrl: databaseUrl(),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
