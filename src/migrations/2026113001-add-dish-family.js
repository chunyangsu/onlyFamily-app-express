const { DataTypes, QueryTypes } = require('sequelize')

const TABLE_NAME = 'dish_list'
const INDEX_NAME = 'idx_dish_family_create_time_id'
const FOREIGN_KEY_NAME = 'fk_dish_family'

module.exports = {
  async up({ context: queryInterface }) {
    const sequelize = queryInterface.sequelize

    // 必须先完成分类家庭迁移。无有效分类归属的菜品不能静默分配给任意家庭。
    const invalidDishes = await sequelize.query(
      'SELECT d.`id` FROM `dish_list` d ' +
        'LEFT JOIN `dish_category_list` c ON c.`id` = d.`categoryId` ' +
        'LEFT JOIN `family_list` f ON f.`id` = c.`familyId` ' +
        'WHERE c.`familyId` IS NULL OR c.`familyId` < 1 OR f.`id` IS NULL LIMIT 1',
      { type: QueryTypes.SELECT }
    )
    if (invalidDishes.length) {
      throw new Error(`菜品 ${invalidDishes[0].id} 无法通过分类确定家庭归属，请先修复历史分类及家庭映射，再执行菜品迁移`)
    }

    await queryInterface.addColumn(TABLE_NAME, 'familyId', {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: '所属家庭id'
    })
    await sequelize.query('UPDATE `dish_list` d INNER JOIN `dish_category_list` c ON c.`id` = d.`categoryId` SET d.`familyId` = c.`familyId`')
    await queryInterface.changeColumn(TABLE_NAME, 'familyId', {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: '所属家庭id'
    })
    // 先创建复合索引，供 InnoDB 家庭外键复用，避免额外生成单列索引。
    await queryInterface.addIndex(TABLE_NAME, ['familyId', 'createTime', 'id'], { name: INDEX_NAME })
    await queryInterface.addConstraint(TABLE_NAME, {
      fields: ['familyId'],
      type: 'foreign key',
      name: FOREIGN_KEY_NAME,
      references: { table: 'family_list', field: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT'
    })
  },

  async down({ context: queryInterface }) {
    // InnoDB 可能复用该复合索引支撑家庭外键，必须先删除约束。
    await queryInterface.removeConstraint(TABLE_NAME, FOREIGN_KEY_NAME)
    await queryInterface.removeIndex(TABLE_NAME, INDEX_NAME)
    await queryInterface.removeColumn(TABLE_NAME, 'familyId')
  }
}
