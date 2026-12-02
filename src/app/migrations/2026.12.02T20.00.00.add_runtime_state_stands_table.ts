import type { Migration } from "../database/migrate"

export const up: Migration = async ({ context: sequelize }) => {
  const queries = [
    "ALTER TABLE stands ADD COLUMN runtime_state VARCHAR(255);",
    "ALTER TABLE stands ADD COLUMN runtime_state_synced_at DATETIME;"
  ]

  for (const query of queries) {
    // eslint-disable-next-line no-await-in-loop
    await sequelize.getQueryInterface().sequelize.query(query)
  }
}

export const down: Migration = async ({ context: sequelize }) => {
  const queries = [
    "ALTER TABLE stands DROP COLUMN runtime_state_synced_at;",
    "ALTER TABLE stands DROP COLUMN runtime_state;"
  ]

  for (const query of queries) {
    // eslint-disable-next-line no-await-in-loop
    await sequelize.getQueryInterface().sequelize.query(query)
  }
}
