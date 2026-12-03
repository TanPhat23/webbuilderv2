/**
 * Clerk stand-in whose `getToken` keeps one identity across renders, as the
 * real hook does. Components that list it as an effect dependency would
 * otherwise refetch forever.
 */
const auth = { userId: 'user-1', isLoaded: true, getToken: async () => 'tok-test' };
export const useAuth = () => auth;
export const useUser = () => ({ user: null, isLoaded: true });
