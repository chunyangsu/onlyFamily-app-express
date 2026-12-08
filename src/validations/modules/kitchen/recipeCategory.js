const Joi = require('joi')
const common = require('@/validations/common')

const getList = {
  query: Joi.object({ name: common.optionalString(50) }).unknown(false)
}

// 家庭和创建人仅来自鉴权上下文，不接受客户端通过 body 指定。
const create = {
  body: Joi.object({ name: common.requiredString(50) }).unknown(false)
}

module.exports = { getList, create }
