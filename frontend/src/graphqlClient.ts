import { GraphQLClient } from 'graphql-request';

const endpoint = 'http://localhost:4000/graphql';

export function getClient(token?: string) {
  return new GraphQLClient(endpoint, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}