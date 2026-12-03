import { ApolloClient, InMemoryCache, HttpLink, ApolloLink } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { CombinedGraphQLErrors } from '@apollo/client/errors';

const httpLink = new HttpLink({
  uri: process.env.NEXT_PUBLIC_GRAPHQL_URL || 'http://localhost:4000/graphql',
  credentials: 'include',
});

const errorLink = new ErrorLink(({ error }) => {
  if (CombinedGraphQLErrors.is(error)) {
    for (const err of error.errors) {
      const isUnauthorized =
        err.extensions?.code === 'UNAUTHENTICATED' ||
        err.message?.toLowerCase().includes('unauthorized') ||
        err.message?.toLowerCase().includes('logged in');

      if (isUnauthorized) {
        if (typeof window !== 'undefined') {
          // Clear Apollo store cache
          client.clearStore().catch(() => {});

          // Redirect to login if not already on public auth pages
          const pathname = window.location.pathname;
          if (
            !pathname.startsWith('/login') &&
            !pathname.startsWith('/register') &&
            !pathname.startsWith('/forgot-password')
          ) {
            window.location.replace('/login?reason=expired');
          }
        }
        break;
      }
    }
  } else {
    console.error(`[Network error]: ${error}`);
  }
});

const client = new ApolloClient({
  link: ApolloLink.from([errorLink, httpLink]),
  cache: new InMemoryCache(),
});

export default client;