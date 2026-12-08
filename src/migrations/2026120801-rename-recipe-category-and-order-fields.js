const OLD_TABLE = 'dish_category_list'
const NEW_TABLE = 'recipe_category_list'
const OLD_INDEX = 'uk_dish_category_family_name'
const NEW_INDEX = 'uk_recipe_category_family_name'
const ORDER_TABLE = 'food_order_details'
const INDEX_FIELDS = ['familyId', 'name']
const COLUMNS = [
  { old: 'dishId', name: 'recipeId', type: 'INT', defaultValue: 0, comment: '菜谱id', oldComment: '菜品id' },
  { old: 'dishName', name: 'recipeName', type: 'VARCHAR(50)', defaultValue: '', comment: '菜谱名称', oldComment: '菜品名称' },
  { old: 'dishMainImageId', name: 'recipeMainImageId', type: 'INT', defaultValue: 0, comment: '菜谱主图(附件id)', oldComment: '菜品主图(附件id)' },
  { old: 'dishCategoryId', name: 'recipeCategoryId', type: 'INT', defaultValue: 0, comment: '菜谱分类id', oldComment: '菜品分类id' },
  { old: 'dishCategoryName', name: 'recipeCategoryName', type: 'VARCHAR(50)', defaultValue: '', comment: '菜谱分类名称', oldComment: '菜品分类名称' }
]

const rename = async (queryInterface, reverse = false) => {
  const [fromTable, toTable] = reverse ? [NEW_TABLE, OLD_TABLE] : [OLD_TABLE, NEW_TABLE]
  const [fromIndex, toIndex] = reverse ? [NEW_INDEX, OLD_INDEX] : [OLD_INDEX, NEW_INDEX]
  const tables = await queryInterface.showAllTables()
  const hasSource = tables.includes(fromTable)
  const hasTarget = tables.includes(toTable)
  if (hasSource === hasTarget) {
    throw new Error(`${fromTable} 和 ${toTable} 必须恰好存在一张表，请先核对；迁移不会覆盖或合并数据`)
  }
  if (!tables.includes(ORDER_TABLE)) throw new Error(`${ORDER_TABLE} 不存在，无法迁移订单明细字段`)

  // 在任何写入前检查所有对象，发现冲突时不进行部分迁移。
  const currentTable = hasSource ? fromTable : toTable
  const indexes = await queryInterface.showIndex(currentTable)
  const sourceIndex = indexes.find((index) => index.name === fromIndex)
  const targetIndex = indexes.find((index) => index.name === toIndex)
  if (Boolean(sourceIndex) === Boolean(targetIndex)) {
    throw new Error(`${currentTable} 必须恰好存在 ${fromIndex} 或 ${toIndex}，请先核对索引`)
  }
  const index = sourceIndex || targetIndex
  if (index.unique !== true || index.fields?.length !== INDEX_FIELDS.length || !INDEX_FIELDS.every((field, position) => index.fields[position].attribute === field)) {
    throw new Error(`${currentTable}.${index.name} 应为唯一索引 (familyId, name)，请先核对索引定义`)
  }

  const description = await queryInterface.describeTable(ORDER_TABLE)
  const changes = []
  for (const column of COLUMNS) {
    const [from, to] = reverse ? [column.name, column.old] : [column.old, column.name]
    const hasFrom = Object.hasOwn(description, from)
    const hasTo = Object.hasOwn(description, to)
    if (hasFrom === hasTo) throw new Error(`${ORDER_TABLE} 必须恰好存在 ${from} 或 ${to}，请先核对字段；迁移不会覆盖或合并字段`)
    const current = description[hasFrom ? from : to]
    const type = String(current.type).toUpperCase()
    const validType = column.type === 'INT' ? /^(INT|INTEGER)(\(\d+\))?$/.test(type) : type === column.type
    if (!validType || current.allowNull !== false || current.defaultValue === null || String(current.defaultValue) !== String(column.defaultValue)) {
      throw new Error(`${ORDER_TABLE}.${hasFrom ? from : to} 的类型、非空约束或默认值与模型不一致，请先核对`)
    }
    if (hasFrom) {
      // 固定标识符和定义均来自本文件常量，不拼接外部输入。
      // 显式保留类型、NOT NULL 和默认值，同时同步模型中的字段注释；兼容 MySQL 5.7+。
      const defaultSql = column.defaultValue === '' ? "''" : '0'
      const comment = reverse ? column.oldComment : column.comment
      changes.push(`CHANGE COLUMN \`${from}\` \`${to}\` ${column.type} NOT NULL DEFAULT ${defaultSql} COMMENT '${comment}'`)
    }
  }

  // MySQL DDL 隐式提交，不能依靠事务回滚。每次按实际状态执行，支持部分完成后重跑。
  // 仅重命名，不重建表、不删除数据，保留主键、自增值及现有外键。
  if (hasSource) await queryInterface.renameTable(fromTable, toTable)
  if (sourceIndex) {
    await queryInterface.sequelize.query(`ALTER TABLE \`${toTable}\` RENAME INDEX \`${fromIndex}\` TO \`${toIndex}\``)
  }
  if (changes.length) await queryInterface.sequelize.query(`ALTER TABLE \`${ORDER_TABLE}\` ${changes.join(', ')}`)
}

module.exports = {
  async up({ context: queryInterface }) {
    await rename(queryInterface)
  },

  async down({ context: queryInterface }) {
    await rename(queryInterface, true)
  }
}
