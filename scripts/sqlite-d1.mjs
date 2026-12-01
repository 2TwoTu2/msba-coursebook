export function createD1(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      function bind(...values) {
        return {
          async first() { return statement.get(...values) ?? null; },
          async all() { return { results: statement.all(...values), success: true }; },
          async run() { return { meta: statement.run(...values), success: true }; },
          execute() {
            if (statement.columns().length) {
              return { results: statement.all(...values), success: true };
            }
            return { results: [], meta: statement.run(...values), success: true };
          },
        };
      }
      return { ...bind(), bind };
    },
    async batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(statement => statement.execute());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
