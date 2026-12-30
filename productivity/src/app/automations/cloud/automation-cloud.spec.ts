import { parsePublicConfig } from './automation-cloud.service';

describe('Amplify public configuration', () => {
  it('reads an HTTPS backend origin', () => {
    expect(parsePublicConfig({
      backendUrl: 'https://preview.example.test',
      publishableKey: 'hpk_v1.example',
    }, 'flow.pockly.uk')).toEqual({
      backendUrl: 'https://preview.example.test',
      publishableKey: 'hpk_v1.example',
    });
  });

  it('only allows HTTP between loopback origins', () => {
    const local = { backendUrl: 'http://127.0.0.1:3001', publishableKey: 'hpk_v1.local' };
    expect(parsePublicConfig(local, 'localhost')).toEqual(local);
    expect(parsePublicConfig(local, 'flow.pockly.uk')).toBeNull();
    expect(parsePublicConfig({ ...local, backendUrl: 'http://example.test' }, 'localhost')).toBeNull();
  });

  it('rejects missing keys and URLs containing credentials or a request path', () => {
    expect(parsePublicConfig({ backendUrl: 'https://example.test' }, 'localhost')).toBeNull();
    expect(parsePublicConfig({
      backendUrl: 'https://user:password@example.test',
      publishableKey: 'hpk_v1.example',
    }, 'localhost')).toBeNull();
    expect(parsePublicConfig({
      backendUrl: 'https://example.test/auth?request=1',
      publishableKey: 'hpk_v1.example',
    }, 'localhost')).toBeNull();
  });
});
