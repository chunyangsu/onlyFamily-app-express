const { DataTypes } = require('sequelize')
// 引入数据库连接实例
const sequelize = require('@/config/database')

const recipeList = sequelize.define(
  'recipeList',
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
      comment: '菜品名称'
    },
    mainImageId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '菜品主图(附件id)'
    },
    categoryId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: '菜品分类id'
    },
    introduction: {
      type: DataTypes.STRING(255),
      allowNull: false,
      defaultValue: '', // 默认值为空字符串
      comment: '菜品介绍'
    },
    makeProcess: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: '', // 默认值为空字符串
      comment: '制作过程'
    },
    price: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      comment: '价格'
    },
    isPublish: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      comment: '是否上下架'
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
    tableName: 'recipe_list', // 指定数据库中的真实表名
    indexes: [{ name: 'idx_recipe_family_create_time_id', fields: ['familyId', 'createTime', 'id'] }],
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

module.exports = recipeList
