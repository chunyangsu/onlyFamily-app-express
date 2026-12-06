const OLD_TABLE = 'dish_list'
const NEW_TABLE = 'recipe_list'
const OLD_INDEX = 'idx_dish_family_create_time_id'
const NEW_INDEX = 'idx_recipe_family_create_time_id'
const INDEX_FIELDS = ['familyId', 'createTime', 'id']

const rename = async (queryInterface, fromTable, toTable, fromIndex, toIndex) => {
  const tables = await queryInterface.showAllTables()
  const hasSource = tables.includes(fromTable)
  const hasTarget = tables.includes(toTable)
  if (hasSource && hasTarget) {
    throw new Error(`${fromTable} 和 ${toTable} 同时存在，请先核对数据，迁移不会覆盖或合并表`)
  }
  if (!hasSource && !hasTarget) {
    throw new Error(`${fromTable} 和 ${toTable} 均不存在，无法重命名`)
  }

  const currentTable = hasSource ? fromTable : toTable
  const indexes = await queryInterface.showIndex(currentTable)
  const sourceIndex = indexes.find((index) => index.name === fromIndex)
  const targetIndex = indexes.find((index) => index.name === toIndex)
  if (sourceIndex && targetIndex) {
    throw new Error(`${currentTable} 同时存在 ${fromIndex} 和 ${toIndex}，请先核对索引`)
  }
  const index = sourceIndex || targetIndex
  if (!index) throw new Error(`${currentTable} 缺少 ${fromIndex} 或 ${toIndex}，请先核对索引`)
  if (index.unique !== false || index.fields?.length !== INDEX_FIELDS.length || !INDEX_FIELDS.every((field, position) => index.fields[position].attribute === field)) {
    throw new Error(`${currentTable}.${index.name} 应为非唯一索引 (familyId, createTime, id)，请先核对索引定义`)
  }

  // MySQL DDL 会隐式提交，不依赖事务回滚；各步骤检查当前状态，支持中断后重跑。
  // 仅重命名，保留行数据、主键、自增值及原有外键，不删除或重建索引。
  if (hasSource) await queryInterface.renameTable(fromTable, toTable)
  if (sourceIndex) {
    // 标识符均来自本文件常量。RENAME INDEX 需要 MySQL 5.7+。
    await queryInterface.sequelize.query(`ALTER TABLE \`${toTable}\` RENAME INDEX \`${fromIndex}\` TO \`${toIndex}\``)
  }
}

module.exports = {
  async up({ context: queryInterface }) {
    await rename(queryInterface, OLD_TABLE, NEW_TABLE, OLD_INDEX, NEW_INDEX)
  },

  async down({ context: queryInterface }) {
    await rename(queryInterface, NEW_TABLE, OLD_TABLE, NEW_INDEX, OLD_INDEX)
  }
}
