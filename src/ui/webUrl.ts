export function isWebUrl(value: string) {
  if (!/^https:\/\/[^/\\\s]/i.test(value) || /[\\\s]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}
