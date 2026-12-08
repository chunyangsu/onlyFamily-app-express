const { DataTypes } = require('sequelize')
// 引入数据库连接实例
const sequelize = require('@/config/database')

const recipeCategoryList = sequelize.define(
  'recipeCategoryList',
  {
    id: {
      type: DataTypes.INTEGER, // 数据类型
      primaryKey: true, // 是否为主键
      autoIncrement: true, // 是否自增
      allowNull: false, // 是否允许为空
      comment: '主键 id' // 字段注释
    },
    familyId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: { isInt: true, min: 1, max: 2147483647 },
      references: { model: 'family_list', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
      comment: '所属家庭id'
    },
    name: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: '', // 默认值为空字符串
      comment: '分类名称'
    },
    status: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'normal',
      comment: '状态'
    },
    createId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '创建人id'
    },
    // 创建时间 (映射为 createTime，使用 BIGINT 时间戳)
    createTime: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
      comment: '创建时间'
    },
    updateId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '更新人id'
    },
    // 更新时间 (映射为 updateTime，使用 BIGINT 时间戳)
    updateTime: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
      comment: '更新时间'
    }
  },
  {
    // 核心配置项
    tableName: 'recipe_category_list', // 指定数据库中的真实表名
    // 同一家庭内分类名称唯一，不同家庭可以同名；停用或软删除后仍保留名称。
    indexes: [{ name: 'uk_recipe_category_family_name', unique: true, fields: ['familyId', 'name'] }],
    timestamps: false, // 关闭自动时间戳管理
    // 生命周期钩子
    hooks: {
      // 在创建数据之前，自动填入当前时间戳
      beforeCreate: (instance) => {
        const now = Date.now()
        instance.createTime = now
      },
      // 在更新数据之前，自动更新 updateTime
      beforeUpdate: (instance) => {
        instance.updateTime = Date.now()
      }
    },
    // 重要：因为时间戳被改为了 BIGINT，Sequelize 默认的 Date 转换会报错
    // 防止 Sequelize 自动将 BIGINT 转换为 Date 对象
    getterMethods: {
      createTime() {
        return this.getDataValue('createTime')
      },
      updateTime() {
        return this.getDataValue('updateTime')
      }
    }
  }
)

module.exports = recipeCategoryList
