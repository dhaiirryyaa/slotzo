// Check the catalogue before setup. Even a redundant ALTER TABLE requires an exclusive lock.
export async function installed(query, tables, columns = []) {
  const rows = await query(`
    SELECT c.relname AS name, a.attname AS field
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
    WHERE n.nspname='slotzo_private' AND c.relrowsecurity AND a.attnum>0 AND NOT a.attisdropped`)
  const present = new Set(rows.flatMap(r => [r.name, r.name+'.'+r.field]))
  return [...tables,...columns].every(name => present.has(name))
}
