import { createYoga } from 'graphql-yoga';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { makeExecutableSchema } from '@graphql-tools/schema';
import jwt from 'jsonwebtoken';
import { resolvers } from './resolvers/resolver.js';

const typeDefs = readFileSync('./schema.graphql', 'utf-8');

const schema = makeExecutableSchema({ typeDefs, resolvers });

const yoga = createYoga({
  schema,
  context: ({ request }) => {
    const authHeader = request.headers.get('authorization');
    let user = null;

    if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      try {
        user = jwt.verify(token, process.env.JWT_SECRET as string);
      } catch (err) {
        user = null; // invalid/expired token — treat as not logged in
      }
    }


    return { user };
  },
  cors: {
    origin: 'http://localhost:5173',
    credentials: true,
  },
});

const server = createServer(yoga);

server.listen(4000, () => {
  console.log('GraphQL server running on http://localhost:4000/graphql');
});