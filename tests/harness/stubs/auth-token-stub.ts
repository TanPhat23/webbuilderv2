/** The harness has no sign-in; services are stubbed, so the token is never sent anywhere. */
export async function getAuthToken(): Promise<{ token: string }> {
  return { token: 'harness-token' };
}
