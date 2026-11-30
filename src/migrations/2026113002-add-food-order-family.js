const { DataTypes, QueryTypes } = require('sequelize')

const TABLE_NAME = 'food_order_list'
const INDEX_NAME = 'idx_food_order_family_create_time_id'
const FOREIGN_KEY_NAME = 'fk_food_order_family'

module.exports = {
  async up({ context: queryInterface }) {
    const sequelize = queryInterface.sequelize
    // 明细不单独存家庭：必须先保证不存在没有所属订单的孤立明细。
    const orphans = await sequelize.query('SELECT od.`id` FROM `food_order_details` od LEFT JOIN `food_order_list` o ON o.`id` = od.`foodOrderId` WHERE o.`id` IS NULL LIMIT 1', {
      type: QueryTypes.SELECT
    })
    if (orphans.length) throw new Error(`订单明细 ${orphans[0].id} 缺少所属订单，请先人工修复后再迁移`)

    // 只能从完整、同家庭的明细推导归属；不能用创建人当前加入的家庭猜测历史归属。
    // 同时检查分类快照，避免把混合家庭的历史分类信息暴露给单一家庭。
    const invalidOrders = await sequelize.query(
      'SELECT o.`id` FROM `food_order_list` o ' +
        'LEFT JOIN `food_order_details` od ON od.`foodOrderId` = o.`id` ' +
        'LEFT JOIN `dish_list` d ON d.`id` = od.`dishId` ' +
        'LEFT JOIN `family_list` f ON f.`id` = d.`familyId` ' +
        'LEFT JOIN `dish_category_list` c ON c.`id` = od.`dishCategoryId` ' +
        'GROUP BY o.`id` HAVING COUNT(od.`id`) = 0 OR COUNT(DISTINCT d.`familyId`) <> 1 ' +
        'OR SUM(CASE WHEN d.`familyId` IS NULL OR d.`familyId` < 1 OR f.`id` IS NULL ' +
        'OR c.`familyId` IS NULL OR c.`familyId` <> d.`familyId` THEN 1 ELSE 0 END) > 0 LIMIT 1',
      { type: QueryTypes.SELECT }
    )
    if (invalidOrders.length) {
      throw new Error(`订单 ${invalidOrders[0].id} 无法确定唯一且一致的家庭归属（空订单、缺失菜品/分类或混合家庭），请先人工修复后再迁移`)
    }

    await queryInterface.addColumn(TABLE_NAME, 'familyId', { type: DataTypes.INTEGER, allowNull: true, comment: '所属家庭id' })
    await sequelize.query(
      'UPDATE `food_order_list` o INNER JOIN (' +
        'SELECT od.`foodOrderId`, MIN(d.`familyId`) AS `familyId` FROM `food_order_details` od ' +
        'INNER JOIN `dish_list` d ON d.`id` = od.`dishId` GROUP BY od.`foodOrderId`' +
        ') ownership ON ownership.`foodOrderId` = o.`id` SET o.`familyId` = ownership.`familyId`'
    )
    await queryInterface.changeColumn(TABLE_NAME, 'familyId', { type: DataTypes.INTEGER, allowNull: false, comment: '所属家庭id' })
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
    await queryInterface.removeConstraint(TABLE_NAME, FOREIGN_KEY_NAME)
    await queryInterface.removeIndex(TABLE_NAME, INDEX_NAME)
    await queryInterface.removeColumn(TABLE_NAME, 'familyId')
  }
}
