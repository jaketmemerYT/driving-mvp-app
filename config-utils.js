export function resolveApiBase({ raw, platform }) {
  const value = String(raw || '').trim();
  if (!value) {
    const fallbackHost = platform === 'android' ? '10.0.2.2' : 'localhost';
    const fallback = `http://${fallbackHost}:3000`;
    console.info(`[config-utils] using fallback API_BASE=${fallback}`);
    return fallback;
  }

  if (/^https?:\/\//i.test(value)) {
    console.info(`[config-utils] using configured API_BASE=${value}`);
    return value;
  }

  const normalized = `http://${value}`;
  console.info(`[config-utils] normalized API_BASE=${normalized}`);
  return normalized;
}
