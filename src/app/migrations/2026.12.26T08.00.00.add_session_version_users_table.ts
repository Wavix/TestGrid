import type { Migration } from "../database/migrate"

export const up: Migration = async ({ context: sequelize }) => {
  await sequelize
    .getQueryInterface()
    .sequelize.query("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;")
}

export const down: Migration = async ({ context: sequelize }) => {
  await sequelize.getQueryInterface().sequelize.query("ALTER TABLE users DROP COLUMN session_version;")
}
