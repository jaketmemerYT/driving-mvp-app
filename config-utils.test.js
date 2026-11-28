const assert = require('assert');
const { resolveApiBase } = require('./config-utils');

const cases = [
  { raw: 'http://example.com:3000', platform: 'web', expected: 'http://example.com:3000' },
  { raw: 'https://api.test', platform: 'android', expected: 'https://api.test' },
  { raw: 'localhost:3000', platform: 'ios', expected: 'http://localhost:3000' },
  { raw: '', platform: 'android', expected: 'http://10.0.2.2:3000' },
  { raw: null, platform: 'android', expected: 'http://10.0.2.2:3000' },
];

cases.forEach(({ raw, platform, expected }) => {
  const actual = resolveApiBase({ raw, platform });
  assert.strictEqual(actual, expected, `raw=${raw}, platform=${platform}`);
});

console.log('config-utils tests passed');
