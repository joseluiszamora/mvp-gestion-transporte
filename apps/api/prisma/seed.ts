import { seedCatalogs } from './seed-catalogs.js';
import { seedVehicleRoles } from './seed-vehicle-roles.js';
import { createDatabase } from '../src/infrastructure/database.js';
import { isLocalDatabase } from '../src/infrastructure/local-database.js';

const databaseUrl = process.env.DATABASE_URL;
const allowedDatabase = process.env.NODE_ENV === 'development'
  ? 'transporte_dev'
  : process.env.NODE_ENV === 'test' ? 'transporte_test' : undefined;

if (!databaseUrl || !allowedDatabase || !isLocalDatabase(databaseUrl, allowedDatabase)) {
  throw new Error('El seed requiere la base local correspondiente a NODE_ENV=development o test.');
}

const database = createDatabase(databaseUrl);
try {
  await database.$transaction(async (tx) => {
    const id = '9c6d4eec-0693-4d3a-af5a-9163bc611eaf';
    await tx.company.createMany({
      data: [{ id, name: 'Transportes Zamora SRL', legalName: 'Transportes Zamora SRL' }],
      skipDuplicates: true,
    });
    await seedCatalogs(tx, id);
    await seedVehicleRoles(tx, id);
  });
} finally {
  await database.$disconnect();
}
