const base = import.meta.env.BASE_URL.replace(/\/+$/, '');

export function withBase(path = ''): string {
  const cleanPath = path.replace(/^\/+/, '');
  return cleanPath ? `${base}/${cleanPath}` : `${base}/`;
}
