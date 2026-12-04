export function isLocalDatabase(connectionString: string, databaseName: string) {
  const url = URL.parse(connectionString);
  return url !== null
    && (url.protocol === 'postgresql:' || url.protocol === 'postgres:')
    && (url.hostname === '127.0.0.1' || url.hostname === '[::1]')
    && url.pathname === `/${databaseName}`
    && url.search === ''
    && url.hash === '';
}
