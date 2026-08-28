import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const hashedPassword = await bcrypt.hash('password123', 10);

  const reporter = await prisma.user.create({
    data: { name: 'Reporter User', email: 'reporter@example.com', password: hashedPassword, role: 'REPORTER' },
  });

  const agent = await prisma.user.create({
    data: { name: 'Agent User', email: 'agent@example.com', password: hashedPassword, role: 'AGENT' },
  });

  await prisma.holiday.create({
    data: { date: new Date('2026-08-15'), name: 'Independence Day' },
  });

  const priorities: Array<'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW'> = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];

  for (const priority of priorities) {
    await prisma.ticket.create({
      data: {
        title: `${priority} priority sample ticket`,
        description: `A sample ${priority.toLowerCase()} priority ticket for demo purposes`,
        priority,
        reporterId: reporter.id,
      },
    });
  }

  console.log('Seed complete!');
  console.log('Reporter login: reporter@example.com / password123');
  console.log('Agent login: agent@example.com / password123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });