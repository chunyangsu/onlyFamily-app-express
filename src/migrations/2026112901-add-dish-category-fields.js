const { DataTypes, QueryTypes } = require('sequelize')

const TABLE_NAME = 'dish_category_list'
const UNIQUE_INDEX_NAME = 'uk_dish_category_family_name'
const LEGACY_FAMILY_ID_ENV = 'DISH_CATEGORY_LEGACY_FAMILY_ID'

const parseLegacyFamilyId = (value) => {
  if (!/^\d+$/.test(value || '')) return null

  const familyId = Number(value)
  if (!Number.isSafeInteger(familyId) || familyId < 1 || familyId > 2147483647) return null

  return familyId
}

module.exports = {
  /**
   * Add family ownership and audit fields to dish categories.
   *
   * Existing categories have no ownership information, so their family must
   * be supplied explicitly instead of being assigned to an arbitrary family.
   */
  async up({ context: queryInterface }) {
    const sequelize = queryInterface.sequelize
    const [{ count: legacyRowCount }] = await sequelize.query(`SELECT COUNT(*) AS count FROM \`${TABLE_NAME}\``, {
      type: QueryTypes.SELECT
    })

    let legacyFamilyId = null
    if (Number(legacyRowCount) > 0) {
      legacyFamilyId = parseLegacyFamilyId(process.env[LEGACY_FAMILY_ID_ENV])
      if (!legacyFamilyId) {
        throw new Error(`Migration requires ${LEGACY_FAMILY_ID_ENV} because ${TABLE_NAME} contains existing rows`)
      }

      const family = await sequelize.query('SELECT `id` FROM `family_list` WHERE `id` = :familyId LIMIT 1', {
        replacements: { familyId: legacyFamilyId },
        type: QueryTypes.SELECT
      })
      if (!family.length) {
        throw new Error(`${LEGACY_FAMILY_ID_ENV}=${legacyFamilyId} does not reference an existing family`)
      }

      const duplicateNames = await sequelize.query(`SELECT \`name\` FROM \`${TABLE_NAME}\` GROUP BY \`name\` HAVING COUNT(*) > 1 LIMIT 1`, { type: QueryTypes.SELECT })
      if (duplicateNames.length) {
        throw new Error(`Duplicate category names must be resolved before adding ${UNIQUE_INDEX_NAME}`)
      }
    }

    await queryInterface.addColumn(TABLE_NAME, 'familyId', {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: '所属家庭id'
    })
    await queryInterface.addColumn(TABLE_NAME, 'createId', {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '创建人id'
    })
    await queryInterface.addColumn(TABLE_NAME, 'updateId', {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '更新人id'
    })

    if (legacyFamilyId) {
      await queryInterface.bulkUpdate(TABLE_NAME, { familyId: legacyFamilyId }, { familyId: null })
    }

    await queryInterface.changeColumn(TABLE_NAME, 'familyId', {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: '所属家庭id'
    })
    await queryInterface.addIndex(TABLE_NAME, ['familyId', 'name'], {
      name: UNIQUE_INDEX_NAME,
      unique: true
    })
  },

  /**
   * Remove the index first, then remove the fields added by this migration.
   */
  async down({ context: queryInterface }) {
    await queryInterface.removeIndex(TABLE_NAME, UNIQUE_INDEX_NAME)
    await queryInterface.removeColumn(TABLE_NAME, 'updateId')
    await queryInterface.removeColumn(TABLE_NAME, 'createId')
    await queryInterface.removeColumn(TABLE_NAME, 'familyId')
  }
}
