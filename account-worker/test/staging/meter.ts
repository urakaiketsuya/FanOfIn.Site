// D1 first() discards metadata. These trade lookups all select a single row
// by primary key. Use all() on the same SQL and return its first row.
export function meter(db: D1Database) {
  let read = 0, written = 0, duration = 0, incomplete = false;
  const originals = new WeakMap<D1PreparedStatement,D1PreparedStatement>();
  function count<T>(result: D1Result<T>) {
    read += result.meta.rows_read;
    written += result.meta.rows_written;
    duration += result.meta.duration;
    return result;
  }
  function wrap(stmt: D1PreparedStatement) {
    const measured = {
      bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
      async first(column?: string) {
        const row = count(await stmt.all()).results[0];
        return column ? row?.[column] ?? null : row ?? null;
      },
    } as D1PreparedStatement;
    originals.set(measured,stmt);
    return measured;
  }
  const database = {
    prepare: (sql:string) => wrap(db.prepare(sql)),
    async batch<T>(statements:D1PreparedStatement[]) {
      try {
        return (await db.batch<T>(statements.map(s => originals.get(s)!))).map(count);
      } catch (error) {
        // D1 returns no billing counters for an aborted batch.
        incomplete = true;
        throw error;
      }
    },
  } as D1Database;
  function headers() {
    return {
      "Cache-Control":"private, no-store",
      "X-Staging-Rows-Read":String(read),
      "X-Staging-Rows-Written":String(written),
      "X-Staging-SQL-Ms":String(duration),
      "X-Staging-Partial":String(incomplete),
    };
  }
  return { database, headers };
}
