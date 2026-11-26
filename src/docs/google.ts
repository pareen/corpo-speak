import { GoogleAuth, OAuth2Client } from "google-auth-library";
import { loadConfig } from "../config.js";
import { CorpoError } from "../util.js";
import { stripTags } from "./text.js";

const SCOPES = [
  "https://www.googleapis.com/auth/documents.readonly",
  "https://www.googleapis.com/auth/drive.readonly",
];

export interface GooglePerson {
  name: string;
  id: string;
}

export interface GoogleComment {
  id: string;
  authorName: string;
  authorId: string;
  text: string;
}

export interface GoogleDocContent {
  id: string;
  title: string;
  paragraphs: string[];
  owner?: GooglePerson;
  comments: GoogleComment[];
  contributors: string[];
}

interface StructuralElement {
  paragraph?: { elements?: Array<{ textRun?: { content?: string } }> };
  table?: { tableRows?: Array<{ tableCells?: Array<{ content?: StructuralElement[] }> }> };
}

export function parseGoogleDocId(input: string): string | null {
  const trimmed = input.trim();
  const url = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (url?.[1]) return url[1];
  const prefixed = trimmed.match(/^gdoc:([a-zA-Z0-9_-]+)$/);
  if (prefixed?.[1]) return prefixed[1];
  return null;
}

export function paragraphsFromDocument(doc: { body?: { content?: StructuralElement[] } }): string[] {
  const paragraphs: string[] = [];
  walk(doc.body?.content ?? [], paragraphs);
  return paragraphs;
}

function walk(content: StructuralElement[], out: string[]): void {
  for (const element of content) {
    if (element.paragraph) {
      const text = (element.paragraph.elements ?? [])
        .map((item) => item.textRun?.content ?? "")
        .join("")
        .replace(/\n$/, "")
        .trim();
      if (text) out.push(text);
    }
    for (const row of element.table?.tableRows ?? []) {
      for (const cell of row.tableCells ?? []) walk(cell.content ?? [], out);
    }
  }
}

export function commentsFromDrive(payload: unknown): GoogleComment[] {
  const comments = (payload as { comments?: Array<Record<string, unknown>> }).comments ?? [];
  return comments.flatMap((comment) => {
    const author = comment.author as { displayName?: string; emailAddress?: string; permissionId?: string } | undefined;
    const text = stripTags(String(comment.content ?? ""));
    if (!text) return [];
    return [
      {
        id: String(comment.id ?? text.slice(0, 12)),
        authorName: author?.displayName || author?.emailAddress || "Commenter",
        authorId: author?.permissionId || author?.emailAddress || "commenter",
        text,
      },
    ];
  });
}

export function ownerFromFile(payload: unknown): GooglePerson | undefined {
  const owners = (payload as { owners?: Array<Record<string, string>> }).owners ?? [];
  const owner = owners[0];
  if (!owner) return undefined;
  return {
    name: owner.displayName || owner.emailAddress || "Owner",
    id: owner.permissionId || owner.emailAddress || "owner",
  };
}

export function contributorsFromRevisions(payload: unknown): string[] {
  const revisions = (payload as { revisions?: Array<Record<string, unknown>> }).revisions ?? [];
  const names = new Set<string>();
  for (const revision of revisions) {
    const user = revision.lastModifyingUser as { displayName?: string; emailAddress?: string } | undefined;
    const name = user?.displayName || user?.emailAddress;
    if (name) names.add(name);
  }
  return [...names];
}

export async function getGoogleAccessToken(): Promise<string> {
  const config = loadConfig();
  try {
    if (config.googleCredentials) {
      const auth = new GoogleAuth({ keyFile: config.googleCredentials, scopes: SCOPES });
      const client = await auth.getClient();
      const token = await client.getAccessToken();
      if (!token.token) throw new CorpoError("The service account did not return an access token.");
      return token.token;
    }
    if (config.googleClientId && config.googleClientSecret && config.googleRefreshToken) {
      const oauth = new OAuth2Client(config.googleClientId, config.googleClientSecret);
      oauth.setCredentials({ refresh_token: config.googleRefreshToken });
      const token = await oauth.getAccessToken();
      if (!token.token) throw new CorpoError("The OAuth refresh token did not return an access token.");
      return token.token;
    }
  } catch (error) {
    if (error instanceof CorpoError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new CorpoError(`Google authentication failed: ${message}`);
  }
  throw new CorpoError(
    "Google Docs needs credentials. Set GOOGLE_APPLICATION_CREDENTIALS to a service-account JSON file, or set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN. Share the doc with the service account.",
  );
}

export async function fetchGoogleDoc(
  id: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleDocContent> {
  const headers = { Authorization: `Bearer ${token}` };
  const get = async (url: string): Promise<unknown> => {
    const response = await fetchImpl(url, { headers });
    const body = await response.text();
    if (!response.ok) {
      throw new CorpoError(`Google API ${response.status} (${url.split("?")[0]}): ${body.slice(0, 280)}`);
    }
    return JSON.parse(body) as unknown;
  };
  const doc = (await get(`https://docs.googleapis.com/v1/documents/${id}`)) as {
    title?: string;
    body?: { content?: StructuralElement[] };
  };
  let owner: GooglePerson | undefined;
  let comments: GoogleComment[] = [];
  let contributors: string[] = [];
  try {
    const file = await get(
      `https://www.googleapis.com/drive/v3/files/${id}?fields=name,owners(displayName,emailAddress,permissionId)`,
    );
    owner = ownerFromFile(file);
  } catch {
    owner = undefined;
  }
  try {
    const listed = await get(
      `https://www.googleapis.com/drive/v3/files/${id}/comments?fields=comments(id,content,author(displayName,emailAddress,permissionId))&pageSize=100`,
    );
    comments = commentsFromDrive(listed);
  } catch {
    comments = [];
  }
  try {
    const revisions = await get(
      `https://www.googleapis.com/drive/v3/files/${id}/revisions?fields=revisions(id,lastModifyingUser(displayName,emailAddress))&pageSize=100`,
    );
    contributors = contributorsFromRevisions(revisions);
  } catch {
    contributors = [];
  }
  return {
    id,
    title: doc.title || id,
    paragraphs: paragraphsFromDocument(doc),
    owner,
    comments,
    contributors,
  };
}
