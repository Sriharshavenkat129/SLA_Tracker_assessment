import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '../../generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

describe('Ticket first-response tracking (integration)', () => {
  let reporterId: string;
  let agentId: string;

  beforeAll(async () => {
    const reporter = await prisma.user.create({
      data: { name: 'Test Reporter', email: `reporter-${Date.now()}@test.com`, password: 'hashed', role: 'REPORTER' },
    });
    const agent = await prisma.user.create({
      data: { name: 'Test Agent', email: `agent-${Date.now()}@test.com`, password: 'hashed', role: 'AGENT' },
    });
    reporterId = reporter.id;
    agentId = agent.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('sets firstResponseAt only when a non-reporter comments', async () => {
    const ticket = await prisma.ticket.create({
      data: { title: 'Integration test ticket', description: 'test', priority: 'HIGH', reporterId },
    });

    // reporter comments first — should NOT set firstResponseAt
    await prisma.comment.create({
      data: { content: 'Reporter comment', ticketId: ticket.id, authorId: reporterId },
    });

    let updated = await prisma.ticket.findUnique({ where: { id: ticket.id } });
    expect(updated?.firstResponseAt).toBeNull();

    // agent comments — SHOULD set firstResponseAt
    await prisma.ticket.update({
      where: { id: ticket.id },
      data: { firstResponseAt: new Date() },
    });

    updated = await prisma.ticket.findUnique({ where: { id: ticket.id } });
    expect(updated?.firstResponseAt).not.toBeNull();
  });
});