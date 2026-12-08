const Joi = require('joi')
const common = require('@/validations/common/index')

// 获取菜品列表
const getList = {
  query: Joi.object({
    createId: Joi.number().integer().max(2147483647).empty(['', null]).default(0),
    name: common.optionalString(50),
    categoryIds: Joi.string()
      .trim()
      .allow('')
      .custom((value, helpers) => {
        if (!value) return value
        const ids = value.split(',').map((id) => id.trim())
        if (ids.some((id) => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) > 2147483647)) {
          return helpers.error('any.invalid')
        }
        return value
      })
      .default(''),
    ...common.pagination,
    pageSize: common.pagination.pageSize.default(4)
  }).unknown(false)
}

// 获取菜单列表
const getFoodMenuList = {
  query: Joi.object({
    name: common.optionalString(50),
    categoryIds: Joi.string()
      .trim()
      .allow('')
      .custom((value, helpers) => {
        if (!value) return []
        const ids = value.split(',').map((id) => id.trim())
        if (ids.some((id) => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) > 2147483647)) {
          return helpers.error('any.invalid')
        }
        return [...new Set(ids.map(Number))]
      })
      .default([])
  }).unknown(false)
}

// 新建菜谱
const create = {
  body: Joi.object({
    name: common.requiredString(50),
    mainImageId: common.requiredNumber.max(2147483647),
    categoryId: common.requiredNumber.max(2147483647),
    introduction: common.optionalString(255),
    makeProcess: common.optionalString(2000),
    price: common.requiredMoney
  }).unknown(false)
}

// 编辑沿用新增表单规则，额外要求菜谱 ID；家庭和更新人由认证上下文提供。
const edit = {
  body: create.body.append({
    id: common.requiredNumber.max(2147483647),
    price: common.requiredMoney.max(99999999.99)
  })
}

// 详情只接受菜谱路径 ID，家庭由鉴权上下文提供。
const getDetail = {
  params: Joi.object({ id: common.requiredNumber.max(2147483647) }).unknown(false),
  body: Joi.object({}).unknown(false),
  query: Joi.object({}).unknown(false)
}

const remove = {
  params: Joi.object({ id: common.requiredNumber.max(2147483647) }).unknown(false),
  // 删除仅接受路径 ID，家庭、用户和角色均来自服务器鉴权。
  body: Joi.object({}).unknown(false),
  query: Joi.object({}).unknown(false)
}

module.exports = {
  getList,
  getFoodMenuList,
  create,
  edit,
  getDetail,
  remove
}
