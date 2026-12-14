import { createSignal } from 'solid-js';
import {
  configureOAuth,
  createAuthorizationUrl,
  finalizeAuthorization,
  getSession,
  listStoredSessions,
  deleteStoredSession,
  OAuthUserAgent,
} from '@atcute/oauth-browser-client';
import { Client, simpleFetchHandler } from '@atcute/client';
import {
  CompositeDidDocumentResolver,
  LocalActorResolver,
  PlcDidDocumentResolver,
  WebDidDocumentResolver,
  XrpcHandleResolver,
} from '@atcute/identity-resolver';
import type { ActorIdentifier, Did } from '@atcute/lexicons';

import type {} from '@atcute/atproto';
import type {} from '@atcute/bluesky';

import { CALLBACK_PATH, CLIENT_METADATA_PATH, OAUTH_SCOPE } from './config';

/**
 * Dev OAuth uses the atproto loopback client. Authorization servers only accept
 * `http://127.0.0.1:<port>` as the origin for it, so the dev server must be
 * opened at http://127.0.0.1:3000 (Vite also listens on all interfaces).
 */
const DEV_ORIGIN = 'http://127.0.0.1:3000';
const DEV_REDIRECT_URI = `${DEV_ORIGIN}${CALLBACK_PATH}`;

// Production has no configured origin: the app runs on whatever origin serves
// it, and the matching metadata document is generated at build time for that
// same origin. Nothing is ever linked back to the importer itself.
export const CLIENT_ID = import.meta.env.DEV
  ? `http://localhost?redirect_uri=${encodeURIComponent(DEV_REDIRECT_URI)}&scope=${encodeURIComponent(OAUTH_SCOPE)}`
  : `${location.origin}${CLIENT_METADATA_PATH}`;
export const REDIRECT_URI = import.meta.env.DEV ? DEV_REDIRECT_URI : `${location.origin}${CALLBACK_PATH}`;

export const identityResolver = new LocalActorResolver({
  handleResolver: new XrpcHandleResolver({ serviceUrl: 'https://public.api.bsky.app' }),
  didDocumentResolver: new CompositeDidDocumentResolver({
    methods: {
      plc: new PlcDidDocumentResolver(),
      web: new WebDidDocumentResolver(),
    },
  }),
});

configureOAuth({
  metadata: { client_id: CLIENT_ID, redirect_uri: REDIRECT_URI },
  identityResolver,
  storageName: 'popfeed-importer-oauth',
});

export const appview = new Client({
  handler: simpleFetchHandler({ service: 'https://public.api.bsky.app' }),
});

export interface SessionProfile {
  did: Did;
  handle: string;
  displayName: string | null;
  avatar: string | null;
}

export const [authReady, setAuthReady] = createSignal(false);
export const [profile, setProfile] = createSignal<SessionProfile | null>(null);
export const [agent, setAgent] = createSignal<OAuthUserAgent | null>(null);

export async function fetchProfile(did: Did): Promise<SessionProfile> {
  try {
    const res = await appview.get('app.bsky.actor.getProfile', { params: { actor: did } });
    if (res.ok) {
      return {
        did,
        handle: res.data.handle,
        displayName: res.data.displayName ?? null,
        avatar: res.data.avatar ?? null,
      };
    }
  } catch (err) {
    console.warn('failed to fetch profile:', err);
  }
  return { did, handle: did, displayName: null, avatar: null };
}

export async function searchActors(
  q: string,
  limit = 8,
): Promise<{ handle: string; displayName: string | null; avatar: string | null }[]> {
  try {
    const res = await appview.get('app.bsky.actor.searchActorsTypeahead', { params: { q, limit } });
    if (!res.ok) return [];
    return res.data.actors.map((actor) => ({
      handle: actor.handle,
      displayName: actor.displayName ?? null,
      avatar: actor.avatar ?? null,
    }));
  } catch {
    return [];
  }
}

export async function initAuth(): Promise<void> {
  try {
    const dids = listStoredSessions();
    if (dids.length > 0 && dids[0]) {
      const session = await getSession(dids[0]);
      setAgent(new OAuthUserAgent(session));
      setProfile(await fetchProfile(session.info.sub));
    }
  } catch (err) {
    console.warn('failed to restore session:', err);
  } finally {
    setAuthReady(true);
  }
}

export async function signIn(identifier: string): Promise<void> {
  const url = await createAuthorizationUrl({
    target: { type: 'account', identifier: identifier as ActorIdentifier },
    scope: OAUTH_SCOPE,
  });
  // Give the browser a beat to commit the pending OAuth state before leaving.
  await new Promise((resolve) => setTimeout(resolve, 200));
  window.location.assign(url.toString());
}

export async function finalizeOAuthCallback(): Promise<SessionProfile> {
  const params = new URLSearchParams(
    (location.hash && location.hash.slice(1)) || (location.search && location.search.slice(1)),
  );
  history.replaceState(null, '', location.pathname + location.search);

  const { session } = await finalizeAuthorization(params);
  const userAgent = new OAuthUserAgent(session);
  setAgent(userAgent);
  const profileResult = await fetchProfile(session.info.sub);
  setProfile(profileResult);
  return profileResult;
}

export async function signOut(): Promise<void> {
  const current = agent();
  if (current) {
    const sub = current.sub;
    try {
      await current.signOut();
    } catch {
      // Session may already be revoked or expired.
    }
    deleteStoredSession(sub);
  }
  setAgent(null);
  setProfile(null);
}
