import { prisma } from '../prisma/db.js';
import { GraphQLError } from 'graphql';
import { addBusinessHours, getSLAState, SLA_POLICIES } from '../sla.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

export const resolvers = {
  Query: {
    tickets: async (
      _parent: unknown,
      args: { status?: string; priority?: string; assigneeId?: string; take?: number; cursor?: string; sortBy?: string }
    ) => {
      const take = args.take ?? 10;

      const where: any = {};
      if (args.status) where.status = args.status;
      if (args.priority) where.priority = args.priority;
      if (args.assigneeId) where.assigneeId = args.assigneeId;

      let orderBy: any = { createdAt: 'desc' };
      if (args.sortBy === 'CREATED_AT_ASC') orderBy = { createdAt: 'asc' };
      if (args.sortBy === 'CREATED_AT_DESC') orderBy = { createdAt: 'desc' };
      if (args.sortBy === 'PRIORITY_ASC') orderBy = { priority: 'asc' };
      if (args.sortBy === 'PRIORITY_DESC') orderBy = { priority: 'desc' };

      const tickets = await prisma.ticket.findMany({
        where,
        take: take + 1,
        ...(args.cursor ? { cursor: { id: args.cursor }, skip: 1 } : {}),
        orderBy,
        include: { reporter: true, assignee: true },
      });

      const hasNextPage = tickets.length > take;
      const nodes = hasNextPage ? tickets.slice(0, take) : tickets;
      const endCursor = nodes.length > 0 ? nodes[nodes.length - 1].id : null;

      return { nodes, pageInfo: { hasNextPage, endCursor } };
    },
    dashboard: async () => {
      const openTickets = await prisma.ticket.count({ where: { status: 'OPEN' } });
      const inProgressTickets = await prisma.ticket.count({ where: { status: 'IN_PROGRESS' } });

      // AT_RISK / BREACHED require computing SLA per ticket, so we can't just count in the DB directly
      const activeTickets = await prisma.ticket.findMany({
        where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
      });

      let atRiskTickets = 0;
      let breachedTickets = 0;

      for (const ticket of activeTickets) {
        const policy = SLA_POLICIES[ticket.priority as keyof typeof SLA_POLICIES];
        const resolutionDueAt = await addBusinessHours(ticket.createdAt, policy.resolution);
        const state = getSLAState(resolutionDueAt, policy.resolution, ticket.resolvedAt);

        if (state === 'AT_RISK') atRiskTickets++;
        if (state === 'BREACHED') breachedTickets++;
      }

      return { openTickets, inProgressTickets, atRiskTickets, breachedTickets };
    }, users: async (_parent: unknown, args: { role?: 'REPORTER' | 'AGENT' }) => {
      const rolee = args.role ? args.role : undefined
      if (rolee)
        return await prisma.user.findMany({ where: { role: rolee } });
      else
        return await prisma.user.findMany()
    },

    holidays: async () => {
      return await prisma.holiday.findMany();
    },

  },
  Mutation: {
    createTicket: async (
      _parent: unknown,
      args: { title: string; description: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' },
      context: { user: { userId: string; role: string } | null }
    ) => {
      if (!context.user) {
        throw new GraphQLError('You must be logged in to create a ticket', {
          extensions: { code: 'UNAUTHORIZED' },
        });
      }

      return await prisma.ticket.create({
        data: {
          title: args.title,
          description: args.description,
          priority: args.priority,
          reporterId: context.user.userId,
        },
        include: { reporter: true, assignee: true },
      });
    },

    register: async (
      _parent: unknown,
      args: { name: string; email: string; password: string; role: 'REPORTER' | 'AGENT' }
    ) => {
      const hashedPassword = await bcrypt.hash(args.password, 10);

      const user = await prisma.user.create({
        data: {
          name: args.name,
          email: args.email,
          password: hashedPassword,
          role: args.role,
        },
      });

      const token = jwt.sign(
        { userId: user.id, role: user.role },
        process.env.JWT_SECRET as string,
        { expiresIn: '1h' }
      );

      return { token, user };
    },

    login: async (
      _parent: unknown,
      args: { email: string; password: string }
    ) => {
      const user = await prisma.user.findUnique({ where: { email: args.email } });

      if (!user) {
        throw new GraphQLError('Invalid credentials', {
          extensions: { code: 'UNAUTHORIZED' },
        });
      }

      const validPassword = await bcrypt.compare(args.password, user.password);
      if (!validPassword) {
        throw new GraphQLError('Invalid credentials', {
          extensions: { code: 'UNAUTHORIZED' },
        });
      }

      const token = jwt.sign(
        { userId: user.id, role: user.role },
        process.env.JWT_SECRET as string,
        { expiresIn: '1h' }
      );

      return { token, user };
    },
    assignTicket: async (
      _parent: unknown,
      args: { ticketId: string; assigneeId: string },
      context: { user: { userId: string; role: string } | null }
    ) => {
      if (!context.user) {
        throw new GraphQLError('You must be logged in', {
          extensions: { code: 'UNAUTHORIZED' },
        });
      }

      if (context.user.role !== 'AGENT') {
        throw new GraphQLError('Only agents can assign tickets', {
          extensions: { code: 'FORBIDDEN' },
        });
      }

      const ticket = await prisma.ticket.findUnique({ where: { id: args.ticketId } });
      if (!ticket) {
        throw new GraphQLError('Ticket not found', {
          extensions: { code: 'TICKET_NOT_FOUND' },
        });
      }

      const assignee = await prisma.user.findUnique({ where: { id: args.assigneeId } });
      if (!assignee) {
        throw new GraphQLError('Assignee not found', {
          extensions: { code: 'USER_NOT_FOUND' },
        });
      }

      return await prisma.ticket.update({
        where: { id: args.ticketId },
        data: { assigneeId: args.assigneeId },
        include: { reporter: true, assignee: true },
      });
    },

    addComment: async (
      _parent: unknown,
      args: { ticketId: string; content: string },
      context: { user: { userId: string; role: string } | null }
    ) => {
      if (!context.user) {
        throw new GraphQLError('You must be logged in', { extensions: { code: 'UNAUTHORIZED' } });
      }
      if (!args.content.trim()) {
        throw new GraphQLError('Comment cannot be empty', { extensions: { code: 'VALIDATION_ERROR' } });
      }

      const ticket = await prisma.ticket.findUnique({ where: { id: args.ticketId } });
      if (!ticket) {
        throw new GraphQLError('Ticket not found', { extensions: { code: 'TICKET_NOT_FOUND' } });
      }

      const comment = await prisma.comment.create({
        data: { content: args.content, ticketId: args.ticketId, authorId: context.user.userId },
        include: { author: true },
      });

      // first-response logic: if this commenter isn't the reporter, and firstResponseAt isn't set yet, set it now
      if (context.user.userId !== ticket.reporterId && !ticket.firstResponseAt) {
        await prisma.ticket.update({
          where: { id: args.ticketId },
          data: { firstResponseAt: new Date() },
        });
      }

      return comment;
    },

    changeTicketStatus: async (
      _parent: unknown,
      args: { ticketId: string; status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' },
      context: { user: { userId: string; role: string } | null }
    ) => {
      if (!context.user || context.user.role !== 'AGENT') {
        throw new GraphQLError('Only agents can change ticket status', { extensions: { code: 'FORBIDDEN' } });
      }

      const ticket = await prisma.ticket.findUnique({ where: { id: args.ticketId } });
      if (!ticket) {
        throw new GraphQLError('Ticket not found', { extensions: { code: 'TICKET_NOT_FOUND' } });
      }

      const validTransitions: Record<string, string[]> = {
        OPEN: ['IN_PROGRESS'],
        IN_PROGRESS: ['RESOLVED'],
        RESOLVED: ['CLOSED', 'IN_PROGRESS'],
        CLOSED: [],
      };

      if (!validTransitions || !validTransitions[ticket.status] || !validTransitions[ticket.status].includes(args.status)) {
        throw new GraphQLError(`Ticket cannot transition from ${ticket.status} to ${args.status}`, {
          extensions: { code: 'INVALID_STATUS_TRANSITION' },
        });
      }

      return await prisma.ticket.update({
        where: { id: args.ticketId },
        data: { status: args.status },
        include: { reporter: true, assignee: true },
      });
    },

    resolveTicket: async (
      _parent: unknown,
      args: { ticketId: string },
      context: { user: { userId: string; role: string } | null }
    ) => {
      if (!context.user || context.user.role !== 'AGENT') {
        throw new GraphQLError('Only agents can resolve tickets', { extensions: { code: 'FORBIDDEN' } });
      }

      const ticket = await prisma.ticket.findUnique({ where: { id: args.ticketId } });
      if (!ticket) {
        throw new GraphQLError('Ticket not found', { extensions: { code: 'TICKET_NOT_FOUND' } });
      }
      if (ticket.status !== 'IN_PROGRESS') {
        throw new GraphQLError('Only in-progress tickets can be resolved', {
          extensions: { code: 'INVALID_STATUS_TRANSITION' },
        });
      }

      return await prisma.ticket.update({
        where: { id: args.ticketId },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
        include: { reporter: true, assignee: true },
      });
    },
  },
  Ticket: {
    sla: async (parent: {
      priority: keyof typeof SLA_POLICIES;
      status: string;
      createdAt: Date;
      firstResponseAt: Date | null;
      resolvedAt: Date | null;
    }) => {
      const policy = SLA_POLICIES[parent.priority];

      const firstResponseDueAt = await addBusinessHours(parent.createdAt, policy.firstResponse);
      const resolutionDueAt = await addBusinessHours(parent.createdAt, policy.resolution);

      const firstResponseState = getSLAState(firstResponseDueAt, policy.firstResponse, parent.firstResponseAt);

      // a ticket that's CLOSED or RESOLVED is done, regardless of whether resolvedAt was ever stamped
      const isDone = parent.status === 'CLOSED' || parent.status === 'RESOLVED';
      const resolutionCompletedAt = parent.resolvedAt ?? (isDone ? new Date() : null);
      const resolutionState = getSLAState(resolutionDueAt, policy.resolution, resolutionCompletedAt);

      const now = new Date();
      const firstResponseRemainingMinutes = Math.round((firstResponseDueAt.getTime() - now.getTime()) / 60000);
      const resolutionRemainingMinutes = Math.round((resolutionDueAt.getTime() - now.getTime()) / 60000);

      return {
        firstResponseDueAt: firstResponseDueAt.toISOString(),
        resolutionDueAt: resolutionDueAt.toISOString(),
        firstResponseState,
        resolutionState,
        firstResponseRemainingMinutes,
        resolutionRemainingMinutes,
      };
    },
    createdAt: (parent: { createdAt: Date | number | string }) => new Date(parent.createdAt).toISOString(),
    firstResponseAt: (parent: { firstResponseAt: Date | number | string | null }) =>
      parent.firstResponseAt ? new Date(parent.firstResponseAt).toISOString() : null,
    resolvedAt: (parent: { resolvedAt: Date | number | string | null }) =>
      parent.resolvedAt ? new Date(parent.resolvedAt).toISOString() : null,
  },
  Holiday: {
    date: (parent: { date: Date | number | string }) => new Date(parent.date).toISOString(),
  },
};