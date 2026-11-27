export async function slackUserIsAdmin(token: string, userId: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetchImpl("https://slack.com/api/users.info", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ user: userId }),
    });
    const payload = (await response.json()) as { user?: { is_admin?: boolean; is_owner?: boolean } };
    return Boolean(payload.user?.is_admin || payload.user?.is_owner);
  } catch {
    return false;
  }
}
