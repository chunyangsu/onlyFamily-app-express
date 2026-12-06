const Joi = require('joi')
const common = require('@/validations/common')

// 获取列表
const getList = {
  query: Joi.object({
    createId: Joi.number().integer().max(2147483647).empty(['', null]).default(0)
  }).unknown(false)
}
// 获取详情
const getDetail = {
  params: Joi.object({ id: common.requiredNumber.max(2147483647) }).unknown(false),
  query: Joi.object({}).unknown(false)
}
// 创建食物订单
const create = {
  body: Joi.object({
    dishArr: Joi.array()
      .items(
        Joi.object({
          id: common.requiredNumber.max(2147483647),
          num: common.requiredNumber.max(2147483647)
        }).unknown(true)
      )
      .min(1)
      .unique('id')
      .required(),
    remark: common.optionalString(255).default('')
  }).unknown(false)
}

// 兼容客户端携带的菜品快照字段，但 service 只读取 id/num，其余信息以数据库为准。
module.exports = { getList, getDetail, create }
