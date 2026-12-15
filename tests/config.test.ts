import { describe, expect, test } from 'vitest';

import { buildClientMetadata, OAUTH_SCOPE, POPFEED } from '../src/lib/atproto/config';

describe('OAuth client configuration', () => {
  test('derives client id, redirect, and scope from a single origin', () => {
    const metadata = buildClientMetadata('https://import.example/');
    expect(metadata.client_id).toBe('https://import.example/oauth-client-metadata.json');
    expect(metadata.client_uri).toBe('https://import.example');
    expect(metadata.redirect_uris).toEqual(['https://import.example/oauth/callback']);
    expect(metadata.scope).toBe(OAUTH_SCOPE);
    expect(metadata.token_endpoint_auth_method).toBe('none');
    expect(metadata.dpop_bound_access_tokens).toBe(true);
  });

  test('requests least-privilege Popfeed scopes and no broad transition scope', () => {
    expect(OAUTH_SCOPE).toContain('atproto');
    expect(OAUTH_SCOPE).not.toContain('transition:');
    expect(OAUTH_SCOPE).not.toContain('blob:');
    expect(OAUTH_SCOPE).toContain(`repo:${POPFEED.list}?action=create`);
    expect(OAUTH_SCOPE).toContain(`repo:${POPFEED.listItem}?action=create&action=update`);
    expect(OAUTH_SCOPE).toContain(`repo:${POPFEED.log}?action=create`);
    expect(OAUTH_SCOPE).toContain(`repo:${POPFEED.review}?action=create`);
    expect(OAUTH_SCOPE).toContain(`repo:${POPFEED.note}?action=create`);
    expect(OAUTH_SCOPE).not.toContain('action=delete');
  });
});
