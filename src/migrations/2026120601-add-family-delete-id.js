const { DataTypes } = require('sequelize')

const TABLE_NAME = 'family_list'
const COLUMN_NAME = 'deleteId'

module.exports = {
  async up({ context: queryInterface }) {
    const columns = await queryInterface.describeTable(TABLE_NAME)
    const existing = columns[COLUMN_NAME]
    if (existing) {
      // 兼容已手动添加字段的环境，以及 DDL 成功但迁移记录尚未写入时的重跑。
      // 不重置已有删除人，也不静默接受与模型不一致的字段定义。
      const isInteger = /^(?:INT|INTEGER)(?:\(\d+\))?$/i.test(existing.type)
      if (!isInteger || existing.allowNull !== false || existing.defaultValue === null || existing.defaultValue === undefined || Number(existing.defaultValue) !== 0) {
        throw new Error('family_list.deleteId 已存在，但定义应为 INT NOT NULL DEFAULT 0，请核对后重新迁移')
      }
      return
    }

    // 现有记录以 0 表示未记录删除人，不从创建人或更新人推测历史删除人。
    await queryInterface.addColumn(TABLE_NAME, COLUMN_NAME, {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '删除人id'
    })
  },

  async down({ context: queryInterface }) {
    // 回退会丢失该字段的删除人记录；正常部署仅执行 up。
    const columns = await queryInterface.describeTable(TABLE_NAME)
    if (columns[COLUMN_NAME]) await queryInterface.removeColumn(TABLE_NAME, COLUMN_NAME)
  }
}
