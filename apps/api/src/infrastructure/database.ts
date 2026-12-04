import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export function createDatabase(connectionString: string) {
  const channelBinding = URL.parse(connectionString)?.searchParams.get('channel_binding');
  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 10_000,
    enableChannelBinding: channelBinding === 'require' || channelBinding === 'prefer',
  });
  return new PrismaClient({ adapter });
}
