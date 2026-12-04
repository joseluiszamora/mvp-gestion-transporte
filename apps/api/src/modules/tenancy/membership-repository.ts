import type { PrismaClient } from '../../generated/prisma/client.js';

export type TenantContext = Readonly<{
  companyId: string;
  userId: string;
}>;

export interface MembershipRepository {
  findActive(context: TenantContext): Promise<TenantContext | null>;
}

export function createMembershipRepository(
  database: Pick<PrismaClient, 'companyUser'>,
): MembershipRepository {
  return {
    findActive({ companyId, userId }) {
      return database.companyUser.findUnique({
        where: {
          companyId_userId: { companyId, userId },
          active: true,
          company: { active: true },
          user: { active: true },
        },
        select: { companyId: true, userId: true },
      });
    },
  };
}
