/**
 * Popfeed collections and OAuth client metadata shared by the app bundle and
 * the Vite build (which generates the public metadata document).
 *
 * Keep this module free of `location` and `import.meta.env`. The runtime origin
 * is always the page's own origin, so nothing here depends on where the
 * importer is deployed.
 */

export const POPFEED = {
  list: 'social.popfeed.feed.list',
  listItem: 'social.popfeed.feed.listItem',
  log: 'social.popfeed.feed.log',
  review: 'social.popfeed.feed.review',
  note: 'social.popfeed.feed.note',
} as const;

export type PopfeedCollection = (typeof POPFEED)[keyof typeof POPFEED];

/** Every Popfeed collection the importer reads while building a dry run. */
export const READ_COLLECTIONS: readonly PopfeedCollection[] = [
  POPFEED.list,
  POPFEED.listItem,
  POPFEED.log,
  POPFEED.review,
  POPFEED.note,
];

/**
 * Least-privilege write scope. Popfeed records are plain repositories records;
 * no blobs, Bluesky posts, or deletes are needed. Existing list items are
 * updated in place to merge newly watched episodes, and backfilled show logs
 * make watched shows count as experienced in Popfeed.
 */
export const OAUTH_SCOPE = [
  'atproto',
  `repo:${POPFEED.list}?action=create`,
  `repo:${POPFEED.listItem}?action=create&action=update`,
  `repo:${POPFEED.log}?action=create`,
  `repo:${POPFEED.review}?action=create`,
  `repo:${POPFEED.note}?action=create`,
].join(' ');

export const CALLBACK_PATH = '/oauth/callback';
export const CLIENT_METADATA_PATH = '/oauth-client-metadata.json';

export interface OAuthClientMetadata {
  client_id: string;
  client_name: string;
  client_uri: string;
  redirect_uris: string[];
  scope: string;
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: 'none';
  application_type: 'web';
  dpop_bound_access_tokens: true;
}

export function buildClientMetadata(origin: string): OAuthClientMetadata {
  const base = origin.replace(/\/+$/, '');
  return {
    client_id: `${base}${CLIENT_METADATA_PATH}`,
    client_name: 'Trakt to Popfeed Importer',
    client_uri: base,
    redirect_uris: [`${base}${CALLBACK_PATH}`],
    scope: OAUTH_SCOPE,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
    dpop_bound_access_tokens: true,
  };
}
